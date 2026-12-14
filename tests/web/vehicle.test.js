process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/directions.js";
import { stopEntries } from "../../web/stop.js";
import { buildBody } from "../../worker/api.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";

// Imported after TZ is set: times.js makes its clock format on load.
const { currentTrip, positionLabel, tripStopLabel, tripStops, vehicleParam, vehicleSign, withVehicle } = await import(
  "../../web/vehicle.js"
);

const fixture = (path) => new URL(`../fixtures/${path}`, import.meta.url);
const json = (path) => JSON.parse(readFileSync(fixture(path), "utf8"));
const RUN = "20261214T143904Z";

const tripFeed = decodeTripUpdates(new Uint8Array(readFileSync(fixture("trip-updates/20261212T213011Z.pb"))));
const vehicleFeed = decodeVehiclePositions(new Uint8Array(readFileSync(fixture("vehicle-positions/20261212T213011Z.pb"))));
const NOW = vehicleFeed.header.timestamp;
const ROUTES = json(`detours-routes/${RUN}.json`);
const ENTRIES = stopEntries(json(`detours-stops/${RUN}.geojson`));
const DIRECTIONS = new Map([
  ["bus-16", routeDirections(json("detours-route-bus-16/20261214T151158Z.json"))],
  ["bus-47", routeDirections(json("detours-route-bus-47/20261214T041848Z.json"))],
  ["bus-53", routeDirections(json(`detours-route-bus-53/${RUN}.json`))],
  ["bus-G1", routeDirections(json("detours-route-bus-G1/20261214T041848Z.json"))],
]);

const vehicle = (id) => vehicleFeed.vehicles.find((v) => v.vehicle_id === id);
const tripsOf = (id) => buildBody({ kind: "vehicle-trips", feed: "trips", vehicleId: id }, tripFeed).body.trips;

test("the address names the vehicle beside what else it holds", () => {
  assert.equal(vehicleParam("?route=bus-53&stop=21261&vehicle=3336"), "3336");
  assert.equal(vehicleParam("?stop=21261"), null);
  assert.equal(vehicleParam("?vehicle="), null);
  assert.equal(withVehicle("?route=bus-53&stop=21261", "3336"), "?route=bus-53&stop=21261&vehicle=3336");
  assert.equal(withVehicle("?stop=21261&vehicle=3336", null), "?stop=21261");
  assert.equal(withVehicle("?vehicle=3336", null), "");
});

test("a vehicle's sign: its route's badge, the direction its position names, its mode and fleet number", () => {
  assert.deepEqual(vehicleSign(vehicle("3812"), ROUTES, DIRECTIONS.get("bus-16")), {
    key: "bus-16",
    badge: { key: "bus-16", label: "16", color: "#1A1818", text_color: "#FFFFFF", faded: false },
    direction: { direction_id: 0, name: "Southbound", destination: "City Hall", compass: "south" },
    fleet: "Bus 3812",
  });
  // The G1 is a trolley route, though in the bus feed.
  const g1 = vehicleSign(vehicle("2326"), ROUTES, DIRECTIONS.get("bus-G1"));
  assert.equal(g1.fleet, "Trolley 2326");
  assert.equal(g1.direction.direction_id, 0);
});

test("a sign leaves out what can't be read, rather than guessing", () => {
  const v = vehicle("3812");
  // The route's file can't be read: no direction, the rest stays.
  const noFile = vehicleSign(v, ROUTES, null);
  assert.equal(noFile.direction, null);
  assert.equal(noFile.key, "bus-16");
  // A direction the file doesn't list.
  assert.equal(vehicleSign({ ...v, direction_id: 7 }, ROUTES, DIRECTIONS.get("bus-16")).direction, null);
  // A vehicle with no trip has no route, whatever its route_id says, and no mode.
  const none = { key: null, badge: null, direction: null, fleet: "Vehicle 3812" };
  assert.deepEqual(vehicleSign({ ...v, trip_id: null }, ROUTES, DIRECTIONS.get("bus-16")), none);
  // A route the bus feed doesn't list, or lists twice.
  assert.deepEqual(vehicleSign({ ...v, route_id: "no-such-route" }, ROUTES, null), none);
  const twice = [...ROUTES, { ...ROUTES.find((r) => r.key === "bus-16"), key: "bus-16-again" }];
  assert.deepEqual(vehicleSign(v, twice, DIRECTIONS.get("bus-16")), none);
});

test("a position's age reads in seconds, then minutes, then as the last position once old", () => {
  assert.deepEqual(positionLabel(NOW - 2, NOW), { text: "Position 2 s old", old: false });
  assert.deepEqual(positionLabel(NOW - 59, NOW), { text: "Position 59 s old", old: false });
  assert.deepEqual(positionLabel(NOW - 119, NOW), { text: "Position 1 min old", old: false });
  assert.deepEqual(positionLabel(NOW - 120, NOW), { text: "Last position 2 min ago", old: true });
  assert.deepEqual(positionLabel(NOW - 6 * 60 - 59, NOW), { text: "Last position 6 min ago", old: true });
  // The positions feed runs a few seconds ahead of the device's clock at times.
  assert.deepEqual(positionLabel(NOW + 4, NOW), { text: "Position 0 s old", old: false });
  assert.deepEqual(positionLabel(null, NOW), { text: "Position time not known", old: true });
});

test("the current trip is the one the position names, though the vehicle's next trip is listed too", () => {
  // 3380 finishes a route 63 trip, then runs a route 64 one.
  assert.equal(tripsOf("3380").length, 2);
  assert.equal(currentTrip(tripsOf("3380"), vehicle("3380")).trip_id, "889168");
  // The feed lists 3202's other trip first, and it starts earlier; the position still decides.
  assert.deepEqual(tripsOf("3202").map((t) => t.trip_id), ["842222", "842208"]);
  assert.equal(currentTrip(tripsOf("3202"), vehicle("3202")).trip_id, "842208");
  // 3713's position names a trip the trips feed has no update for.
  assert.equal(currentTrip(tripsOf("3713"), vehicle("3713")), null);
  assert.equal(currentTrip(tripsOf("3812"), { ...vehicle("3812"), trip_id: null }), null);
  const cancelled = tripsOf("3812").map((t) => ({ ...t, schedule_relationship: "CANCELED" }));
  assert.equal(currentTrip(cancelled, vehicle("3812")), null);
});

test("Broad St southbound: a trip's stops ahead, named by its direction, with this vehicle's times", () => {
  const trip = currentTrip(tripsOf("3812"), vehicle("3812"));
  const stop = (stop_id, name, at) => ({ stop_id, name, at, skipped: false, rider: false, after: false });
  assert.deepEqual(tripStops({ trip, directions: DIRECTIONS.get("bus-16"), stops: null, riderStop: null }), [
    stop("17166", "Broad St & Wallace St", 1797111040),
    stop("17167", "Broad St & Green St", 1797111099),
    stop("17168", "Broad St & Spring Garden St", 1797111108),
    stop("17169", "Broad St & Callowhill St", 1797111178),
    stop("31123", "Broad St & Vine St", 1797111233),
    stop("17170", "Broad St & Race St", 1797111281),
    stop("5131", "Broad St & Arch St", 1797111356),
    stop("515", "15th St & Market St", 1797111504),
  ]);
});

test("a stop the direction doesn't name takes stops.geojson's name, else none", () => {
  const trip = currentTrip(tripsOf("3812"), vehicle("3812"));
  const fromStops = tripStops({ trip, directions: null, stops: ENTRIES, riderStop: null });
  assert.deepEqual(fromStops.map((s) => s.name), fromStops.map((s) => ENTRIES.get(s.stop_id).name));
  assert.equal(fromStops[0].name, "Broad St & Wallace St");
  const unnamed = tripStops({ trip, directions: null, stops: null, riderStop: null });
  assert.deepEqual(unnamed.map((s) => s.name), Array(8).fill(null));
});

test("opened from Erie Av & 22nd St: the rider's stop is marked and the stops past it follow", () => {
  // 3336's route 53 trip reaches 21261 first, a little late.
  const trip = currentTrip(tripsOf("3336"), vehicle("3336"));
  const rows = tripStops({ trip, directions: DIRECTIONS.get("bus-53"), stops: null, riderStop: "21261" });
  assert.equal(rows.length, 35);
  assert.deepEqual(rows.slice(0, 3).map((r) => [r.stop_id, r.rider, r.after]), [
    ["21261", true, false],
    ["18208", false, true],
    ["18211", false, true],
  ]);
  assert.ok(rows.slice(1).every((r) => r.after && !r.rider));
  // A stop further along.
  const later = tripStops({ trip, directions: DIRECTIONS.get("bus-53"), stops: null, riderStop: "18211" });
  assert.deepEqual(later.slice(0, 4).map((r) => [r.rider, r.after]), [[false, false], [false, false], [true, false], [false, true]]);
  // A stop the trip doesn't reach marks nothing.
  const elsewhere = tripStops({ trip, directions: DIRECTIONS.get("bus-53"), stops: null, riderStop: "17166" });
  assert.ok(elsewhere.every((r) => !r.rider && !r.after));
});

test("a trip that loops back marks only its first visit to the rider's stop", () => {
  const trip = {
    trip_id: "t",
    direction_id: 0,
    stops: ["A", "B", "A", "C"].map((stop_id, i) => ({ stop_sequence: i + 1, stop_id, arrival: NOW + 60 * i, departure: null, schedule_relationship: "SCHEDULED" })),
  };
  assert.deepEqual(tripStops({ trip, directions: null, stops: null, riderStop: "A" }).map((r) => [r.stop_id, r.rider, r.after]), [
    ["A", true, false],
    ["B", false, true],
    ["A", false, true],
    ["C", false, true],
  ]);
});

test("6th St on route 47's detour: skipped stops say Not served, the rest count down", () => {
  const trip = currentTrip(tripsOf("3247"), vehicle("3247"));
  const rows = tripStops({ trip, directions: DIRECTIONS.get("bus-47"), stops: null, riderStop: null });
  assert.deepEqual(rows.slice(0, 6).map((r) => [r.stop_id, r.skipped, r.at]), [
    ["16260", true, null],
    ["16261", true, null],
    ["26045", true, null],
    ["16262", true, null],
    ["16263", false, 1797111137],
    ["26046", false, 1797111205],
  ]);
  assert.deepEqual(rows.slice(3, 6).map((r) => tripStopLabel(r, NOW)), [
    { value: "Not served", unit: null, quiet: true },
    { value: "2", unit: "min", quiet: false },
    { value: "3", unit: "min", quiet: false },
  ]);
});

test("a stop's label: Due for a time passed or under a minute away, none for a visit with no time", () => {
  const row = (at) => ({ stop_id: "A", name: null, at, skipped: false, rider: false, after: false });
  assert.deepEqual(tripStopLabel(row(NOW - 90), NOW), { value: "Due", unit: null, quiet: false });
  assert.deepEqual(tripStopLabel(row(NOW + 59), NOW), { value: "Due", unit: null, quiet: false });
  assert.deepEqual(tripStopLabel(row(null), NOW), { value: "No live time", unit: null, quiet: true });
  // 4:30 pm in Philadelphia, plus an hour and a minute.
  assert.deepEqual(tripStopLabel(row(NOW + 3660), NOW), { value: "5:31", unit: null, quiet: false });
  // A visit with no time (NO_DATA) isn't a skip.
  const trip = { trip_id: "t", direction_id: 0, stops: [{ stop_sequence: 1, stop_id: "A", arrival: null, departure: null, schedule_relationship: "NO_DATA" }] };
  assert.deepEqual(tripStops({ trip, directions: null, stops: null, riderStop: null }).map((r) => [r.at, r.skipped]), [[null, false]]);
});
