process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/directions.js";
import { decodeTripUpdates } from "../../worker/gtfsrt.js";

// Imported after TZ is set: the module makes its clock format on load.
const { NOT_SERVED, ageLabel, clockTime, hasVehicle, nextTimes, stopLabel, timeLabel } = await import("../../web/times.js");

const feed = decodeTripUpdates(new Uint8Array(readFileSync(new URL("../fixtures/trip-updates/20261212T213011Z.pb", import.meta.url))));
const NOW = feed.header.timestamp;
const R47_TRIPS = feed.trips.filter((t) => t.route_id === "47");
const R47 = routeDirections(
  JSON.parse(readFileSync(new URL("../fixtures/detours-route-bus-47/20261214T041848Z.json", import.meta.url), "utf8")),
);

/** Each stop of a direction as [stop_id, seconds from the feed's time, or NOT_SERVED, or null]. */
const ahead = (direction, next) =>
  direction.stops.map(({ stop_id }) => {
    const at = next.get(stop_id);
    return [stop_id, at === undefined ? null : at === NOT_SERVED ? NOT_SERVED : at - NOW];
  });

test("route 47 southbound: the detour's stops and its rejoin corner aren't served, and the rare branch's stop has no time", () => {
  const [southbound] = R47;
  const stops = ahead(southbound, nextTimes(R47_TRIPS, 0));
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
  const stops = ahead(northbound, nextTimes(R47_TRIPS, 1));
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
  );
  assert.deepEqual([...next], [["16236", NOW + 240], ["16237", NOW + 660]]);
});

test("a stop is not served only when every visit skips it", () => {
  const next = nextTimes(
    [
      trip(0, [visit("16260", null, null, "SKIPPED"), visit("16261", null, null, "SKIPPED"), visit("16236", NOW + 60)]),
      trip(0, [visit("16260", null, null, "SKIPPED"), visit("16261", NOW + 1200)]),
    ],
    0,
  );
  assert.deepEqual([...next].sort(), [["16236", NOW + 60], ["16260", NOT_SERVED], ["16261", NOW + 1200]]);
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
  );
  assert.deepEqual([...next], [["16241", NOW + 240], ["16260", NOT_SERVED]]);
});

test("cancelled and deleted trips, and trips whose status or direction can't be read, are left out", () => {
  const stops = [visit("16236", NOW + 60), visit("16237", null, null, "SKIPPED")];
  for (const status of ["CANCELED", "DELETED", null]) assert.deepEqual(nextTimes([trip(0, stops, status)], 0).size, 0);
  assert.equal(nextTimes([trip(null, stops)], 0).size, 0);
  assert.equal(nextTimes([trip("0", stops)], 0).size, 0);
  for (const status of ["ADDED", "UNSCHEDULED", "REPLACEMENT", "DUPLICATED", "NEW"]) {
    assert.deepEqual([...nextTimes([trip(0, stops, status)], 0)], [["16236", NOW + 60], ["16237", NOT_SERVED]]);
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

test("a trip with a placeholder or no vehicle gives no times, but its skips count", () => {
  const scheduled = (vehicle_id, stops) => ({ ...trip(0, stops), vehicle_id });
  const next = nextTimes(
    [
      scheduled("block_3345_schedBasedVehicle", [visit("16236", NOW + 60), visit("16237", NOW + 90), visit("16260", null, null, "SKIPPED")]),
      scheduled(null, [visit("16238", NOW + 120), visit("16261", null, null, "SKIPPED")]),
      trip(0, [visit("16236", NOW + 300)]),
    ],
    0,
  );
  assert.deepEqual([...next], [["16236", NOW + 300], ["16260", NOT_SERVED], ["16261", NOT_SERVED]]);
});

test("a stop another trip visits, with no live time, has no time rather than not served", () => {
  const skips = trip(0, ["16236", "16237", "16238", "16239", "16240"].map((id) => visit(id, null, null, "SKIPPED")));
  const next = nextTimes(
    [
      skips,
      { ...trip(0, [visit("16236", NOW + 60)]), vehicle_id: "block_3345_schedBasedVehicle" },
      trip(0, [visit("16237", null, null), visit("16238", NOW + 120, null, "NO_DATA"), visit("16239", NOW + 180, null, null)]),
    ],
    0,
  );
  assert.deepEqual([...next], [["16240", NOT_SERVED]]);
});

test("trips or stops that aren't lists give nothing", () => {
  assert.equal(nextTimes(null, 0).size, 0);
  assert.equal(nextTimes({}, 0).size, 0);
  assert.equal(nextTimes([null, trip(0, null)], 0).size, 0);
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
  const next = nextTimes(R47_TRIPS, 0);
  assert.deepEqual(
    ["16236", "16239", "16260", "721", "99"].map((id) => stopLabel(next, id, NOW)),
    [
      { value: "Due", unit: null, quiet: false },
      { value: "2", unit: "min", quiet: false },
      { value: "Not served", unit: null, quiet: true },
      { value: "No live time", unit: null, quiet: true },
      { value: "11", unit: "min", quiet: false },
    ],
  );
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
