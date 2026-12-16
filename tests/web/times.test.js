process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/lib/directions.js";
import { decodeTripUpdates } from "../../worker/gtfsrt.js";

// Imported after TZ is set: the module makes its clock format on load.
const { NOT_SERVED, ageLabel, clockTime, hasVehicle, nextTimes, scheduledLabel, stopLabel, timeKind, timeLabel } = await import("../../web/lib/times.js");

const feed = decodeTripUpdates(new Uint8Array(readFileSync(new URL("../fixtures/trip-updates/20261212T213011Z.pb", import.meta.url))));
const NOW = feed.header.timestamp;
const R47_TRIPS = feed.trips.filter((t) => t.route_id === "47");
const R47 = routeDirections(
  JSON.parse(readFileSync(new URL("../fixtures/detours-route-bus-47/20261214T041848Z.json", import.meta.url), "utf8")),
);

/** Each stop of a direction as [stop_id, seconds from the feed's time, or NOT_SERVED, or null], with "scheduled" after a scheduled time. */
const ahead = (direction, next) =>
  direction.stops.map(({ stop_id }) => {
    const time = next.get(stop_id);
    if (time === undefined || time === NOT_SERVED) return [stop_id, time ?? null];
    return time.scheduled ? [stop_id, time.at - NOW, "scheduled"] : [stop_id, time.at - NOW];
  });

/** nextTimes()'s Map as entries, a time as its seconds from the feed's time, with "scheduled" after a scheduled one. */
const entries = (next) =>
  [...next].map(([id, time]) => (time === NOT_SERVED ? [id, time] : time.scheduled ? [id, time.at - NOW, "scheduled"] : [id, time.at - NOW]));

test("route 47 southbound: the detour's stops and its rejoin corner aren't served, and the rare branch's stop has no time", () => {
  const [southbound] = R47;
  const stops = ahead(southbound, nextTimes(R47_TRIPS, 0, NOW));
  assert.deepEqual(stops.slice(0, 5), [["722", -1], ["16236", 57], ["16237", 89], ["16238", 129], ["16239", 155]]);
  assert.deepEqual(stops.slice(-2), [["24347", 665], ["99", 719]]);
  assert.deepEqual(
    stops.filter(([, at]) => at === NOT_SERVED || at === null),
    [["721", null], ["16260", NOT_SERVED], ["16261", NOT_SERVED], ["26045", NOT_SERVED], ["16262", NOT_SERVED]],
  );
  assert.equal(stops.length, 102);
});

test("route 47 northbound: every stop has a time, from northbound trips only", () => {
  const northbound = R47[1];
  const stops = ahead(northbound, nextTimes(R47_TRIPS, 1, NOW));
  assert.deepEqual(stops.slice(0, 5), [["24973", 250], ["16496", 438], ["30864", 502], ["18491", 524], ["18492", 586]]);
  assert.equal(stops.filter(([, at]) => typeof at !== "number").length, 0);
  assert.equal(stops.length, 99);
});

const trip = (direction_id, stops, schedule_relationship = "SCHEDULED") => ({
  route_id: "47",
  trip_id: "1",
  direction_id,
  schedule_relationship,
  vehicle_id: "3237",
  timestamp: NOW,
  stops,
});
const visit = (stop_id, arrival, departure = null, schedule_relationship = "SCHEDULED") => ({
  stop_sequence: 1,
  stop_id,
  arrival,
  departure,
  schedule_relationship,
});

test("a stop's time is its earliest visit's, by arrival, else departure", () => {
  const next = nextTimes(
    [
      trip(0, [visit("16236", NOW + 600), visit("16237", null, NOW + 660)]),
      trip(0, [visit("16236", NOW + 240), visit("16237", NOW + 900, NOW + 300)]),
      trip(1, [visit("16236", NOW + 30)]),
    ],
    0,
    NOW,
  );
  assert.deepEqual(entries(next), [["16236", 240], ["16237", 660]]);
});

test("a stop is not served only when every visit skips it", () => {
  const next = nextTimes(
    [
      trip(0, [visit("16260", null, null, "SKIPPED"), visit("16261", null, null, "SKIPPED"), visit("16236", NOW + 60)]),
      trip(0, [visit("16260", null, null, "SKIPPED"), visit("16261", NOW + 1200)]),
    ],
    0,
    NOW,
  );
  assert.deepEqual(entries(next).sort(), [["16236", 60], ["16260", NOT_SERVED], ["16261", 1200]]);
});

test("a skipped visit's time, and an untimed or unreadable visit, give no time", () => {
  const next = nextTimes(
    [
      trip(0, [
        visit("16260", NOW + 60, null, "SKIPPED"),
        visit("16236", null, null),
        visit("16237", NOW + 120, null, "NO_DATA"),
        visit("16238", NOW + 180, null, null),
        visit("16239", Number.NaN, "soon"),
        visit(16240, NOW + 200),
        null,
        visit("16241", NOW + 240, null, "UNSCHEDULED"),
      ]),
    ],
    0,
    NOW,
  );
  assert.deepEqual(entries(next), [["16241", 240], ["16260", NOT_SERVED]]);
});

test("cancelled and deleted trips, and trips whose status or direction can't be read, are left out", () => {
  const stops = [visit("16236", NOW + 60), visit("16237", null, null, "SKIPPED")];
  for (const status of ["CANCELED", "DELETED", null]) assert.deepEqual(nextTimes([trip(0, stops, status)], 0, NOW).size, 0);
  assert.equal(nextTimes([trip(null, stops)], 0, NOW).size, 0);
  assert.equal(nextTimes([trip("0", stops)], 0, NOW).size, 0);
  for (const status of ["ADDED", "UNSCHEDULED", "REPLACEMENT", "DUPLICATED", "NEW"]) {
    assert.deepEqual(entries(nextTimes([trip(0, stops, status)], 0, NOW)), [["16236", 60], ["16237", NOT_SERVED]]);
  }
});

test("a trip has a vehicle when its vehicle_id is a real one, not a placeholder", () => {
  const withId = (vehicle_id) => ({ ...trip(0, []), vehicle_id });
  assert.deepEqual(
    ["3237", "L1 OWL", "block_3345_schedBasedVehicle", "", null, undefined, 3237].map((id) => hasVehicle(withId(id))),
    [true, true, false, false, false, false, false],
  );
  // Only the exact form seen in the feed is a placeholder.
  assert.deepEqual(
    ["schedBasedVehicle", "block_3345_schedBasedVehicle_2"].map((id) => hasVehicle(withId(id))),
    [true, true],
  );
  assert.equal(hasVehicle(null), false);
  const [placeholder] = feed.trips.filter((t) => t.route_id === "47" && t.vehicle_id?.startsWith("block_"));
  assert.equal(hasVehicle(placeholder), false);
});

test("a placeholder trip's times are scheduled, the sooner time winning; a trip with no vehicle id gives none; both trips' skips count", () => {
  const withId = (vehicle_id, stops) => ({ ...trip(0, stops), vehicle_id });
  const next = nextTimes(
    [
      withId("block_3345_schedBasedVehicle", [visit("16236", NOW + 60), visit("16237", NOW + 900), visit("16260", null, null, "SKIPPED")]),
      withId(null, [visit("16238", NOW + 120), visit("16261", null, null, "SKIPPED")]),
      trip(0, [visit("16236", NOW + 300), visit("16237", NOW + 600)]),
    ],
    0,
    NOW,
  );
  assert.deepEqual(entries(next), [["16236", 60, "scheduled"], ["16237", 600], ["16260", NOT_SERVED], ["16261", NOT_SERVED]]);
});

test("a live time wins a tie with a scheduled one, in either order", () => {
  const placeholder = { ...trip(0, [visit("16236", NOW + 300)]), vehicle_id: "block_3345_schedBasedVehicle" };
  const live = trip(0, [visit("16236", NOW + 300)]);
  assert.deepEqual(entries(nextTimes([placeholder, live], 0, NOW)), [["16236", 300]]);
  assert.deepEqual(entries(nextTimes([live, placeholder], 0, NOW)), [["16236", 300]]);
});

test("a stop another trip visits, with no time, or only a passed scheduled one, has no time rather than not served", () => {
  const skips = trip(0, ["16236", "16237", "16238", "16239", "16240"].map((id) => visit(id, null, null, "SKIPPED")));
  const next = nextTimes(
    [
      skips,
      { ...trip(0, [visit("16236", NOW - 1)]), vehicle_id: "block_3345_schedBasedVehicle" },
      trip(0, [visit("16237", null, null), visit("16238", NOW + 120, null, "NO_DATA"), visit("16239", NOW + 180, null, null)]),
    ],
    0,
    NOW,
  );
  assert.deepEqual(entries(next), [["16240", NOT_SERVED]]);
});

test("a live time stays once passed, since the feed lags; a scheduled one is shown until its time, then dropped", () => {
  const live = trip(0, []);
  const placeholder = { ...live, vehicle_id: "block_3345_schedBasedVehicle" };
  const noVehicle = { ...live, vehicle_id: "" };
  assert.deepEqual(
    [
      timeKind(live, NOW - 30, NOW), timeKind(live, null, NOW),
      timeKind(placeholder, NOW + 30, NOW), timeKind(placeholder, NOW, NOW), timeKind(placeholder, NOW - 1, NOW), timeKind(placeholder, null, NOW),
      timeKind(noVehicle, NOW + 30, NOW), timeKind(null, NOW + 30, NOW),
    ],
    ["live", null, "scheduled", "scheduled", null, null, null, null],
  );
});

test("trips or stops that aren't lists give nothing", () => {
  assert.equal(nextTimes(null, 0, NOW).size, 0);
  assert.equal(nextTimes({}, 0, NOW).size, 0);
  assert.equal(nextTimes([null, trip(0, null)], 0, NOW).size, 0);
});

test("a time reads in whole minutes rounded down, and Due under a minute or once past", () => {
  const at = (seconds) => timeLabel(NOW + seconds, NOW);
  assert.deepEqual(at(-30), { value: "Due", unit: null });
  assert.deepEqual(at(0), { value: "Due", unit: null });
  assert.deepEqual(at(59), { value: "Due", unit: null });
  assert.deepEqual(at(60), { value: "1", unit: "min" });
  assert.deepEqual(at(290), { value: "4", unit: "min" });
  assert.deepEqual(at(3599), { value: "59", unit: "min" });
});

test("a time an hour or more away is Philadelphia's clock time, in winter and summer", () => {
  // The fixture's time is 4:29:50 pm in Philadelphia, standard time.
  assert.deepEqual(timeLabel(NOW + 3600, NOW), { value: "5:29", unit: null });
  const utc = (...parts) => Date.UTC(...parts) / 1000;
  assert.deepEqual(timeLabel(utc(2026, 11, 13, 5, 5), utc(2026, 11, 13, 3, 0)), { value: "12:05", unit: null });
  assert.deepEqual(timeLabel(utc(2026, 11, 13, 17, 0), utc(2026, 11, 13, 15, 0)), { value: "12:00", unit: null });
  assert.deepEqual(timeLabel(utc(2027, 6, 1, 16, 42), utc(2027, 6, 1, 15, 0)), { value: "12:42", unit: null });
});

test("a clock time is Philadelphia's, however near", () => {
  assert.equal(clockTime(NOW), "4:29");
  assert.equal(clockTime(NOW + 574), "4:39");
  const utc = (...parts) => Date.UTC(...parts) / 1000;
  assert.equal(clockTime(utc(2027, 6, 1, 16, 42)), "12:42");
});

test("route 47 southbound's rows say a time, Not served or No live time", () => {
  const next = nextTimes(R47_TRIPS, 0, NOW);
  assert.deepEqual(
    ["16236", "16239", "16260", "721", "99"].map((id) => stopLabel(next, id, NOW)),
    [
      { value: "Due", unit: null, quiet: false, scheduled: false },
      { value: "2", unit: "min", quiet: false, scheduled: false },
      { value: "Not served", unit: null, quiet: true, scheduled: false },
      { value: "No live time", unit: null, quiet: true, scheduled: false },
      { value: "11", unit: "min", quiet: false, scheduled: false },
    ],
  );
});

test("a stop with a vehicle at it says Now, whatever its next time", () => {
  const next = nextTimes(R47_TRIPS, 0, NOW);
  const now = { value: "Now", unit: null, quiet: false, scheduled: false };
  assert.deepEqual(stopLabel(next, "16239", NOW, true), now);
  assert.deepEqual(stopLabel(next, "721", NOW, true), now);
  assert.deepEqual(stopLabel(next, "16239", NOW, false), { value: "2", unit: "min", quiet: false, scheduled: false });
});

test("a scheduled time is always Philadelphia's clock time, marked, however near", () => {
  // The fixture's time is 4:29:50 pm in Philadelphia.
  assert.deepEqual(scheduledLabel(NOW + 15), { value: "4:30", unit: "sched." });
  assert.deepEqual(scheduledLabel(NOW + 2580), { value: "5:12", unit: "sched." });
  const next = new Map([["24019", { at: NOW + 1200, scheduled: true }]]);
  assert.deepEqual(stopLabel(next, "24019", NOW), { value: "4:49", unit: "sched.", quiet: false, scheduled: true });
});

test("route 25 southbound: Aramingo Av's stops show a trip not yet started, ahead of the next live time", () => {
  const trips = feed.trips.filter((t) => t.route_id === "25");
  const next = nextTimes(trips, 1, NOW);
  // Aramingo Av & Clearfield St, & Tioga St, & Venango St.
  assert.deepEqual(
    ["17775", "17768", "24019"].map((id) => [id, next.get(id).at - NOW, next.get(id).scheduled]),
    [["17775", 1548, true], ["17768", 1260, true], ["24019", 1212, true]],
  );
  const liveAtVenango = trips
    .filter((t) => t.direction_id === 1 && hasVehicle(t))
    .flatMap((t) => t.stops.filter((s) => s.stop_id === "24019").map((s) => s.arrival - NOW));
  assert.deepEqual(liveAtVenango, [2120]);
});

test("the data's age reads in seconds, then whole minutes", () => {
  assert.equal(ageLabel(NOW, NOW), "Updated 0 s ago");
  assert.equal(ageLabel(NOW - 8.9, NOW), "Updated 8 s ago");
  assert.equal(ageLabel(NOW - 59, NOW), "Updated 59 s ago");
  assert.equal(ageLabel(NOW - 60, NOW), "Updated 1 min ago");
  assert.equal(ageLabel(NOW - 185, NOW), "Updated 3 min ago");
  assert.equal(ageLabel(NOW + 5, NOW), "Updated 0 s ago");
  assert.equal(ageLabel(null, NOW), null);
  assert.equal(ageLabel(Number.NaN, NOW), null);
});
