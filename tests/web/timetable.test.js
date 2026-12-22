process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { buildBody } from "../../worker/api.js";
import { decodeTripUpdates } from "../../worker/gtfsrt.js";

// Imported after TZ is set: times.js makes its clock format on load.
const { FEED_LEAD, LOOKAHEAD, joinsFeed, lastTimedStops, readTimetable, serviceStart, stopsBefore, timetableDates, timetableTimes } = await import(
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
/** A route's trips as `/bus/arrivals` gives them. */
const tripsOf = (routeId) => buildBody({ kind: "arrivals", stopIds: ["21260"], routeIds: [routeId] }, tripFeed).body.trips;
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

/** The 53's trips in the feed, cancelled ones too. */
const TRIPS53 = tripsOf("53");
const LAST53 = lastTimedStops(TRIPS53);

test("the feed times each of the 53's trips as far as a stop, and a cancelled one nowhere", () => {
  assert.deepEqual([...LAST53].map(([id, last]) => [id, last?.sequence ?? null]), [
    ["974638", 74],
    ["974497", 75],
    ["974639", 74],
    ["974498", 75],
    ["974640", 74],
    ["974499", null],
    ["974641", 74],
    ["974500", 51],
    ["974642", 58],
    ["974501", 23],
    ["974643", 25],
    ["974502", 2],
    ["974644", 74],
  ]);
  const { stops } = tripFeed.trips.find((t) => t.trip_id === "974643");
  assert.equal(LAST53.get("974643").time, stops.find((s) => s.stop_sequence === 25).arrival);
});

test("on route 47, detoured, the feed lists the day's later trips by their skipped stops alone, which say nothing of when they run", () => {
  const listed = tripFeed.trips.filter((t) => t.route_id === "47");
  const last = lastTimedStops(tripsOf("47"));
  const skipsOnly = listed.filter((t) => t.schedule_relationship === "SCHEDULED" && t.stops.every((s) => s.schedule_relationship === "SKIPPED"));
  assert.ok(skipsOnly.length > 0);
  assert.deepEqual(skipsOnly.filter((t) => last.has(t.trip_id)), []);
  assert.equal(last.size, listed.length - skipsOnly.length);
});

test("a trip that doesn't run, or whose times can't be placed along it, is unknown; a running one with no times isn't there", () => {
  const trip = (trip_id, last_time, last_stop_sequence, schedule_relationship = "SCHEDULED") => ({ trip_id, last_time, last_stop_sequence, schedule_relationship });
  const last = lastTimedStops([
    trip("1", NOW, 7),
    trip("2", NOW, null),
    trip("3", null, null),
    trip("4", NOW, 5, "CANCELED"),
    trip("5", null, null, "CANCELED"),
    trip("6", null, null, null),
  ]);
  assert.deepEqual([...last], [["1", { sequence: 7, time: NOW }], ["2", null], ["4", null], ["5", null], ["6", null]]);
});

/** timetableTimes() at Erie & Broad eastbound on the 53, as "trip clock". */
const added = (args) =>
  timetableTimes({
    files: [FILE53],
    stopId: "21260",
    directionId: 1,
    now: NOW,
    atStop: new Set(ERIE.map((a) => a.trip_id)),
    feed: { time: NOW, last: LAST53 },
    ...args,
  }).map((t) => `${t.trip_id} ${clockTime(t.at)}`);
/** From the first trip the feed doesn't list, which starts at 6:24. */
const EVENING = ["974645 6:45", "974647 7:15", "974648 7:45", "974649 8:15", "974651 8:45", "974652 9:45", "974653 10:46", "974654 11:45", "974655 12:45"];

test("the timetable gives the 6:05 of a running trip the feed times only as far as an earlier stop, and the trips after the feed's", () => {
  assert.deepEqual(added(), ["974643 6:05", ...EVENING]);
});

test("a trip the feed times past the stop, but not at it, gets no scheduled time", () => {
  // Erie Av & Broad St is its stop 36.
  const at = (sequence) => added({ feed: { time: NOW, last: new Map([...LAST53, ["974643", { sequence, time: NOW }]]) } });
  assert.deepEqual(at(35), ["974643 6:05", ...EVENING]);
  assert.deepEqual(at(36), EVENING);
  assert.deepEqual(at(74), EVENING);
  assert.deepEqual(added({ feed: { time: NOW, last: new Map([...LAST53, ["974643", null]]) } }), EVENING);
});

test("a trip due at an earlier stop after its scheduled time here gets no scheduled time: it can't keep it", () => {
  const scheduled = TT53.find((t) => t.trip_id === "974643").stop_times.find((row) => row[0] === "21260")[2];
  assert.equal(clockTime(scheduled), "6:05");
  const due = (time) => added({ feed: { time: NOW, last: new Map([...LAST53, ["974643", { sequence: 25, time }]]) } });
  assert.deepEqual(due(scheduled), ["974643 6:05", ...EVENING]);
  assert.deepEqual(due(scheduled + 1), EVENING);
});

test("a trip the feed gives no times counts only when it starts 45 minutes or more after the feed was made", () => {
  assert.equal(FEED_LEAD, 45 * 60);
  const start = TT53.find((t) => t.trip_id === "974645").stop_times[0][3];
  assert.equal(clockTime(start), "6:24");
  const made = (time) => added({ feed: { time, last: LAST53 } });
  assert.deepEqual(made(start - FEED_LEAD), ["974643 6:05", ...EVENING]);
  assert.deepEqual(made(start - FEED_LEAD + 1), ["974643 6:05", ...EVENING.slice(1)]);
  // The 6:05 starts in 28 minutes: were it not in the feed, it might not run.
  assert.deepEqual(added({ feed: { time: NOW, last: new Map([...LAST53].filter(([id]) => id !== "974643")) } }), EVENING);
});

test("an unlisted trip's start is its lowest stop_sequence's time, and one that can't be read leaves it out", () => {
  const start = NOW + FEED_LEAD;
  const at = NOW + 2 * FEED_LEAD;
  const row = (id, sequence, arrival, departure = arrival) => [id, sequence, arrival, departure, 0, 0, 1];
  const times = (...rows) => {
    const file = new Map([["1", { direction_id: 1, stop_times: rows }]]);
    return timetableTimes({ files: [file], stopId: "21260", directionId: 1, now: NOW, atStop: new Set(), feed: { time: NOW, last: new Map() } }).map((t) => t.at);
  };
  assert.deepEqual(times(row("21260", 36, at), row("1", 1, start)), [at]);
  assert.deepEqual(times(row("21260", 36, at), row("1", 1, start - 60)), []);
  // A departure is the start, though the vehicle arrives sooner; an arrival stands in for a missing one.
  assert.deepEqual(times(row("1", 1, start - 60, start), row("21260", 36, at)), [at]);
  assert.deepEqual(times(row("1", 1, start, null), row("21260", 36, at)), [at]);
  assert.deepEqual(times(row("1", 1, null), row("21260", 36, at)), []);
  assert.deepEqual(times(null, row("21260", 36, at)), []);
  assert.deepEqual(times(row("1", null, start), row("21260", 36, at)), []);
});

test("a route the feed doesn't carry has every trip from now", () => {
  assert.deepEqual(added({ feed: null, atStop: new Set() }), ["974641 5:25", "974642 5:45", "974643 6:05", "974644 6:25", ...EVENING]);
});

test("the other direction, another stop, or a time past 8 hours gives none", () => {
  assert.deepEqual(added({ directionId: 0 }), []);
  assert.deepEqual(added({ stopId: "140" }), []);
  // The day's last eastbound trip passes Erie & Broad at 1:45 am, the next day by the clock.
  const late = Date.parse("2026-12-17T01:30:00-05:00") / 1000;
  assert.deepEqual(added({ now: late }), ["974656 1:45"]);
  assert.deepEqual(added({ now: late + 900 }), []);
  // At 4 pm, eight hours reach 11:45 pm's trip, the last before midnight, but not 12:46 am's.
  const four = Date.parse("2026-12-16T16:00:00-05:00") / 1000;
  assert.equal(added({ now: four }).at(-1), "974654 11:45");
  assert.equal(LOOKAHEAD, 8 * 3600);
});

test("a trip the feed has at the stop keeps the feed's word, even when skipped there", () => {
  const skipping = new Set([...ERIE.map((a) => a.trip_id), "974643", "974645"]);
  assert.deepEqual(added({ atStop: skipping }), EVENING.slice(1));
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
  const got = timetableTimes({ files: [file], stopId: "21260", directionId: 1, now: NOW, atStop: new Set(), feed: null });
  assert.deepEqual(got, [
    { at: at + 180, trip_id: "4" },
    { at: at + 240, trip_id: "5" },
  ]);
});

const tripOf = (tripId) => buildBody({ kind: "trip", tripId }, tripFeed).body.trip;
/** The timetable's stop_ids for a trip up to (not including) a stop_sequence, straight from the file. */
const listedBefore = (tripId, sequence) =>
  TT53.find((t) => t.trip_id === tripId)
    .stop_times.filter((row) => row[1] < sequence)
    .map((row) => row[0]);
/** FILE53 with one trip's rows changed by `edit`. */
const editedFile = (tripId, edit) => {
  const file = new Map(FILE53);
  const trip = FILE53.get(tripId);
  file.set(tripId, { ...trip, stop_times: edit(trip.stop_times.map((row) => [...row])) });
  return file;
};
// Vehicle 8615 runs westbound 974641; its position names 16476, the trip's first listed stop (sequence 21).
const T974641 = tripOf("974641");
// Vehicle 3790 runs eastbound 974498; its position names 16148 (sequence 33), which the feed has already dropped.
const T974498 = tripOf("974498");

test("the stops before a vehicle come from its trip in the timetable", () => {
  assert.equal(T974641.stops[0].stop_sequence, 21);
  assert.equal(T974641.stops[0].stop_id, "16476");
  const got = stopsBefore({ files: [FILE53], trip: T974641, before: 21, stopId: "16476" });
  assert.equal(got.length, 20);
  assert.deepEqual(got, listedBefore("974641", 21));
  // The same with no stop named.
  assert.deepEqual(stopsBefore({ files: [FILE53], trip: T974641, before: 21, stopId: null }), got);
});

test("a stop the position names but the feed has dropped isn't counted behind the vehicle", () => {
  assert.equal(T974498.stops[0].stop_sequence, 34);
  const got = stopsBefore({ files: [FILE53], trip: T974498, before: 34, stopId: "16148" });
  assert.equal(got.length, 32);
  assert.deepEqual(got, listedBefore("974498", 33));
  assert.equal(got.includes("16148"), false);
});

test("a trip in two dates' files is read when they agree, and not when they don't", () => {
  const args = { trip: T974641, before: 21, stopId: "16476" };
  const one = stopsBefore({ files: [FILE53], ...args });
  assert.deepEqual(stopsBefore({ files: [FILE53, FILE53], ...args }), one);
  const other = editedFile("974641", (rows) => rows.map((row) => (row[1] === 5 ? ["99999", ...row.slice(1)] : row)));
  assert.equal(stopsBefore({ files: [FILE53, other], ...args }), null);
  // A file without the trip changes nothing.
  assert.deepEqual(stopsBefore({ files: [FILEL1, FILE53], ...args }), one);
});

test("a stop with neither pickup nor drop-off is left out; one with either is kept", () => {
  const codes = { 5: [1, 1], 6: [1, 0], 7: [0, 1] };
  const file = editedFile("974641", (rows) => rows.map((row) => (row[1] in codes ? [...row.slice(0, 4), ...codes[row[1]], row[6]] : row)));
  const got = stopsBefore({ files: [file], trip: T974641, before: 21, stopId: "16476" });
  const fifth = TT53.find((t) => t.trip_id === "974641").stop_times.find((row) => row[1] === 5)[0];
  assert.deepEqual(got, listedBefore("974641", 21).filter((id, i, all) => !(id === fifth && all.indexOf(id) === i)));
  assert.equal(got.length, 19);
});

test("no earlier stops when the timetable can't be trusted for the trip", () => {
  const args = { files: [FILE53], trip: T974641, before: 21, stopId: "16476" };
  // Not in any file, or not a scheduled trip.
  assert.equal(stopsBefore({ ...args, files: [FILEL1] }), null);
  assert.equal(stopsBefore({ ...args, files: [] }), null);
  assert.equal(stopsBefore({ ...args, trip: { ...T974641, schedule_relationship: "ADDED" } }), null);
  // Another direction, or a visit at another stop than the timetable's.
  assert.equal(stopsBefore({ ...args, trip: { ...T974641, direction_id: 0 } }), null);
  const moved = T974641.stops.map((s, i) => (i === 3 ? { ...s, stop_id: "16148" } : s));
  assert.equal(stopsBefore({ ...args, trip: { ...T974641, stops: moved } }), null);
  // A visit with no sequence, or `before` no visit's.
  const unnumbered = T974641.stops.map((s, i) => (i === 3 ? { ...s, stop_sequence: null } : s));
  assert.equal(stopsBefore({ ...args, trip: { ...T974641, stops: unnumbered } }), null);
  assert.equal(stopsBefore({ ...args, before: 20 }), null);
  // A named stop the trip doesn't have, or has twice.
  assert.equal(stopsBefore({ ...args, stopId: "99999" }), null);
  const twice = editedFile("974641", (rows) => rows.map((row) => (row[1] === 2 ? ["16476", ...row.slice(1)] : row)));
  assert.equal(stopsBefore({ ...args, files: [twice] }), null);
  // An earlier row that can't be read.
  const broken = editedFile("974641", (rows) => rows.map((row) => (row[1] === 4 ? null : row)));
  assert.equal(stopsBefore({ ...args, files: [broken] }), null);
});
