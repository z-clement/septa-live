process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { buildBody } from "../../worker/api.js";
import { decodeTripUpdates } from "../../worker/gtfsrt.js";

// Imported after TZ is set: times.js makes its clock format on load.
const { LOOKAHEAD, ROW_TIMES, feedReach, joinsFeed, readTimetable, serviceStart, timesPastFeed, timetableDates } = await import(
  "../../web/lib/timetable.js"
);
const { clockTime } = await import("../../web/lib/times.js");

const fixture = (path) => new URL(`../fixtures/${path}`, import.meta.url);
const json = (path) => JSON.parse(readFileSync(fixture(path), "utf8"));
const RUN = "20261216T221628Z";
const STATUS = json(`detours-status/${RUN}.json`);
const TT53 = json(`detours-timetable-bus-53/${RUN}.json`);
const TTL1 = json(`detours-timetable-bus-L1/${RUN}.json`);
const tripFeed = decodeTripUpdates(new Uint8Array(readFileSync(fixture(`trip-updates/${RUN}.pb`))));
const NOW = tripFeed.header.timestamp;
const DATE = "2026-12-16";
const VERSION = "v202611220";
const FILE53 = readTimetable(TT53, DATE, VERSION);
const FILEL1 = readTimetable(TTL1, DATE, VERSION);

const arrivalsAt = (stopId) => buildBody({ kind: "arrivals", stopIds: [stopId] }, tripFeed).body.arrivals;
/** Erie Av & Broad St: eastbound 53 and 56 visits. */
const ERIE = arrivalsAt("21260");
const visits53 = ERIE.filter((a) => a.route_id === "53");
const iso = (seconds) => new Date(seconds * 1000).toISOString();

test("a service date's times count from noon in Philadelphia minus 12 hours", () => {
  assert.equal(iso(serviceStart("2026-12-16")), "2026-12-16T05:00:00.000Z");
  // Clock changes: the day starts at 11 pm EST before spring forward, and 1 am EDT before fall back.
  assert.equal(iso(serviceStart("2027-03-14")), "2027-03-14T04:00:00.000Z");
  assert.equal(iso(serviceStart("2026-11-01")), "2026-11-01T05:00:00.000Z");
  assert.equal(serviceStart("2026-02-30"), null);
  assert.equal(serviceStart("12/16/2026"), null);
  assert.equal(serviceStart(null), null);
});

test("the file's times agree with the service date's start: the 53's first trip leaves at 4:49 am", () => {
  const first = Math.min(...TT53.flatMap((t) => t.stop_times.map((r) => r[3])));
  assert.equal(first - serviceStart(DATE), 4 * 3600 + 49 * 60);
  assert.equal(clockTime(first), "4:49");
});

test("the dates read are those that can hold a time in the next 8 hours", () => {
  const at = (text) => Date.parse(text) / 1000;
  // 5:15 pm: yesterday's file is past noon today; tomorrow's starts within 8 hours.
  assert.deepEqual(timetableDates(STATUS.timetables, NOW), [
    { date: "2026-12-16", version: VERSION },
    { date: "2026-12-17", version: VERSION },
  ]);
  // 10 am: yesterday's late trips still count; tomorrow's is 14 hours off.
  assert.deepEqual(timetableDates(STATUS.timetables, at("2026-12-16T10:00:00-05:00")), [
    { date: "2026-12-15", version: VERSION },
    { date: "2026-12-16", version: VERSION },
  ]);
  // A date with no release, or one that can't be read, has no file.
  assert.deepEqual(
    timetableDates({ "2026-12-17": VERSION, "2026-12-16": null, "2026-13-01": VERSION, "tomorrow": VERSION }, NOW),
    [{ date: "2026-12-17", version: VERSION }],
  );
  // Data from before timetables were published has none.
  assert.deepEqual(timetableDates(undefined, NOW), []);
  assert.deepEqual(timetableDates([], NOW), []);
});

test("a timetable file is read by trip, and refused when it is from another date or release", () => {
  assert.equal(FILE53.size, 91);
  const trip = FILE53.get("974643");
  assert.equal(trip.direction_id, 1);
  assert.deepEqual(trip.stop_times[0], TT53.find((t) => t.trip_id === "974643").stop_times[0]);
  assert.throws(() => readTimetable(TT53, DATE, "v202612010"), /holds a trip of 2026-12-16 from v202611220, not v202612010/);
  assert.throws(() => readTimetable(TT53, "2026-12-17", VERSION), /timetable for 2026-12-17 holds a trip of 2026-12-16/);
  assert.throws(() => readTimetable({ trips: [] }, DATE, VERSION), /not a list/);
});

test("a trip listed twice or that can't be read is left out of a file", () => {
  const trip = (trip_id, extra = {}) => ({ trip_id, direction_id: 0, trip_headsign: "Carpenter Station", service_date: DATE, feed_version: VERSION, stop_times: [], ...extra });
  const file = readTimetable([trip("1"), trip("2"), trip("2"), trip(""), trip("3", { stop_times: null }), trip(4), trip("5", { direction_id: 7 })], DATE, VERSION);
  assert.deepEqual([...file], [
    ["1", { direction_id: 0, stop_times: [] }],
    ["5", { direction_id: null, stop_times: [] }],
  ]);
});

test("the 53's timetable joins the feed's visits at Erie & Broad, and another route's doesn't", () => {
  assert.equal(visits53.length, 3);
  assert.equal(joinsFeed([FILE53], visits53), true);
  assert.equal(joinsFeed([FILEL1], visits53), false);
  // Read with the next day's file too, the visits still find their trips.
  assert.equal(joinsFeed([new Map(), FILE53], visits53), true);
});

test("a timetable that disagrees with one visit in three is refused", () => {
  const moved = visits53.map((v, i) => (i === 1 ? { ...v, stop_sequence: v.stop_sequence + 1 } : v));
  assert.equal(joinsFeed([FILE53], moved), false);
  // Only trips the feed calls SCHEDULED are checked: an added trip isn't in a timetable.
  const added = visits53.map((v, i) => (i === 1 ? { ...v, trip_id: "9999999", trip_status: "ADDED" } : v));
  assert.equal(joinsFeed([FILE53], added), true);
  assert.equal(joinsFeed([FILE53], []), true);
});

test("the feed reaches 6:26 pm at Erie & Broad, its 53 placeholder's time", () => {
  const reach = feedReach(ERIE);
  assert.equal(clockTime(reach), "6:26");
  assert.equal(reach, Math.max(...ERIE.map((a) => a.arrival ?? a.departure)));
  assert.equal(feedReach([]), null);
  assert.equal(feedReach([{ status: "SKIPPED", arrival: null, departure: null }]), null);
});

/** timesPastFeed() at Erie & Broad eastbound on the 53, as "trip clock". */
const pastFeed = (args) =>
  timesPastFeed({
    files: [FILE53],
    stopId: "21260",
    directionId: 1,
    after: feedReach(ERIE),
    now: NOW,
    have: 0,
    tripIds: new Set(ERIE.map((a) => a.trip_id)),
    ...args,
  }).map((t) => `${t.trip_id} ${clockTime(t.at)}`);

test("past the feed's reach the row gets the 53's scheduled trips, leaving out the 6:05 the feed doesn't mention", () => {
  assert.deepEqual(pastFeed(), ["974645 6:45", "974647 7:15", "974648 7:45"]);
  // From now, not the feed's reach, the 6:05 the feed leaves out would show: it may not run.
  assert.deepEqual(pastFeed({ after: NOW }), ["974643 6:05", "974645 6:45", "974647 7:15"]);
});

test("scheduled times only fill a row up to its share", () => {
  assert.equal(ROW_TIMES, 3);
  assert.deepEqual(pastFeed({ have: 2 }), ["974645 6:45"]);
  assert.deepEqual(pastFeed({ have: 3 }), []);
  assert.deepEqual(pastFeed({ have: 5 }), []);
});

test("the other direction, another stop, or a time past 8 hours gives none", () => {
  assert.deepEqual(pastFeed({ directionId: 0 }), []);
  assert.deepEqual(pastFeed({ stopId: "140" }), []);
  // The day's last eastbound trip passes Erie & Broad at 1:45 am, the next day by the clock.
  const late = Date.parse("2026-12-17T01:30:00-05:00") / 1000;
  assert.deepEqual(pastFeed({ now: late, after: late }), ["974656 1:45"]);
  assert.deepEqual(pastFeed({ now: late + 900, after: late + 900 }), []);
  // At 4 pm, eight hours reach 11:45 pm's trip, the last before midnight, but not 12:46 am's.
  const four = Date.parse("2026-12-16T16:00:00-05:00") / 1000;
  const evening = timesPastFeed({ files: [FILE53], stopId: "21260", directionId: 1, after: Date.parse("2026-12-16T23:00:00-05:00") / 1000, now: four, have: 0, tripIds: new Set() });
  assert.deepEqual(evening.map((t) => clockTime(t.at)), ["11:45"]);
  assert.equal(LOOKAHEAD, 8 * 3600);
});

test("a trip the feed has at the stop keeps the feed's word, even when skipped there", () => {
  const skipping = new Set([...ERIE.map((a) => a.trip_id), "974643", "974645"]);
  assert.deepEqual(pastFeed({ after: NOW, tripIds: skipping }), ["974647 7:15", "974648 7:45", "974649 8:15"]);
});

test("a visit with no pickup, an unknown one, or no time is left out; a departure stands in for a missing arrival", () => {
  const at = NOW + 600;
  const file = new Map([
    ["1", { direction_id: 1, stop_times: [["21260", 36, at, at, 1, 0, 1]] }],
    ["2", { direction_id: 1, stop_times: [["21260", 36, at + 60, at + 60, null, 0, 1]] }],
    ["3", { direction_id: 1, stop_times: [["21260", 36, null, null, 0, 0, 1]] }],
    ["4", { direction_id: 1, stop_times: [["21260", 36, null, at + 180, 0, 0, 0]] }],
    ["5", { direction_id: 1, stop_times: [["21260", 36, at + 240, at + 240, 3, 1, 1]] }],
    ["6", { direction_id: 1, stop_times: [["21260", 36, at + 300], null] }],
  ]);
  const got = timesPastFeed({ files: [file], stopId: "21260", directionId: 1, after: NOW, now: NOW, have: 0, tripIds: new Set() });
  assert.deepEqual(got, [
    { at: at + 180, trip_id: "4" },
    { at: at + 240, trip_id: "5" },
  ]);
});
