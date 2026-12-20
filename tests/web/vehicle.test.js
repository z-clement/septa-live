process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/lib/directions.js";
import { stopEntries } from "../../web/lib/stop.js";
import { buildBody } from "../../worker/api.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";

// Imported after TZ is set: times.js makes its clock format on load.
const {
  choosableRows,
  currentTrip,
  goesOn,
  nextTrip,
  keptVehicle,
  positionLabel,
  riderPin,
  tripKey,
  tripStopLabel,
  tripStops,
  turnOf,
  vehicleDiagram,
  vehicleNotices,
  vehicleParam,
  vehicleSign,
  withVehicle,
} = await import("../../web/lib/vehicle.js");
const { readTimetable } = await import("../../web/lib/timetable.js");
const { detourNotices } = await import("../../web/lib/detours.js");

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

test("keptVehicle keeps the open vehicle's last entry once the feed drops it", () => {
  const all = vehicleFeed.vehicles;
  const without = all.filter((v) => v.vehicle_id !== "3812");
  assert.ok(without.length === all.length - 1);
  const seen = keptVehicle(all, "3812", null);
  assert.equal(seen, vehicle("3812"));
  const gone = keptVehicle(without, "3812", seen);
  assert.deepEqual(gone, { ...vehicle("3812"), gone: true });
  // Still gone on the next poll, and back once the feed lists it again.
  assert.deepEqual(keptVehicle(without, "3812", gone), gone);
  assert.equal(keptVehicle(all, "3812", gone), vehicle("3812"));
  // Never seen since it was opened, or last seen as another vehicle.
  assert.equal(keptVehicle(without, "3812", null), null);
  assert.equal(keptVehicle(without, "3812", vehicle("2326")), null);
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

test("the current trip starts at the stop the position names, leaving off the stops behind the vehicle", () => {
  // 3251 is stopped at 17120; the feed still lists four stops before it, the first due 5 min before the feed's time.
  const v = vehicle("3251");
  assert.deepEqual([v.current_status, v.stop_id], ["STOPPED_AT", "17120"]);
  const listed = tripsOf("3251").find((t) => t.trip_id === v.trip_id).stops.map((s) => s.stop_id);
  assert.deepEqual(listed.slice(0, 6), ["15986", "29964", "17117", "17118", "17120", listed[5]]);
  const trip = currentTrip(tripsOf("3251"), v);
  assert.deepEqual(trip.stops.map((s) => s.stop_id), listed.slice(4));
  // A stop the trip doesn't list, lists twice, or no stop at all: every stop stays, nothing guessed.
  assert.deepEqual(currentTrip(tripsOf("3251"), { ...v, stop_id: "99999" }).stops.map((s) => s.stop_id), listed);
  assert.deepEqual(currentTrip(tripsOf("3251"), { ...v, stop_id: null }).stops.map((s) => s.stop_id), listed);
  const loop = tripsOf("3251").map((t) => (t.trip_id === v.trip_id ? { ...t, stops: [...t.stops, t.stops[4]] } : t));
  assert.equal(currentTrip(loop, v).stops.length, listed.length + 1);
  // At its first stop, the trip is the feed's own.
  const first = tripsOf("3812");
  assert.equal(currentTrip(first, vehicle("3812")), first.find((t) => t.trip_id === vehicle("3812").trip_id));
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
  // 3247 is on its way to 16261, so 16260, behind it, is left off.
  assert.deepEqual(rows.slice(0, 5).map((r) => [r.stop_id, r.skipped, r.at]), [
    ["16261", true, null],
    ["26045", true, null],
    ["16262", true, null],
    ["16263", false, 1797111137],
    ["26046", false, 1797111205],
  ]);
  assert.deepEqual(rows.slice(2, 5).map((r) => tripStopLabel(r, NOW)), [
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

const TRIP_TIME = tripFeed.header.timestamp;
const tripOf = (vehicleId, tripId) => tripsOf(vehicleId).find((t) => t.trip_id === tripId);

test("the next trip is the one that starts soonest after the current one ends, on any route", () => {
  const next = (id) => nextTrip(tripsOf(id), currentTrip(tripsOf(id), vehicle(id)))?.trip_id ?? null;
  assert.equal(next("3812"), "869456");
  // Route 63, then route 64.
  assert.equal(next("3380"), "976140");
  // A vehicle listed on three trips: the second, though the third is listed too.
  assert.deepEqual(tripsOf("3089").map((t) => t.trip_id), ["891366", "891383", "891367"]);
  assert.equal(next("3089"), "891383");
  // 9067's other trip ends as the current one begins: it is the one before, so there is no next.
  assert.deepEqual(tripsOf("9067").map((t) => t.trip_id), ["971711", "971686"]);
  assert.equal(next("9067"), null);
  // One trip only.
  assert.equal(next("3247"), null);
  // A cancelled next trip isn't run.
  const current = currentTrip(tripsOf("3812"), vehicle("3812"));
  const cancelled = tripsOf("3812").map((t) => (t === current ? t : { ...t, schedule_relationship: "CANCELED" }));
  assert.equal(nextTrip(cancelled, current), null);
});

test("City Hall, then back north: the turn names the next direction and when it leaves which stop", () => {
  const current = tripOf("3812", "869397");
  const trip = tripOf("3812", "869456");
  // Same route, so no badge; it leaves 15th St & Market St at 4:39 pm.
  assert.deepEqual(turnOf({ trip, current, routes: ROUTES, directions: DIRECTIONS.get("bus-16"), stops: null }), {
    badge: null,
    direction: { direction_id: 1, name: "Northbound", destination: "Cheltenham-Ogontz", compass: "north" },
    leaves: { stop_id: "515", name: "15th St & Market St", at: 1797111564 },
  });
});

test("a next trip on another route shows that route's badge, its direction only once its file is read", () => {
  const turn = turnOf({ trip: tripOf("3380", "976140"), current: tripOf("3380", "889168"), routes: ROUTES, directions: null, stops: ENTRIES });
  assert.deepEqual(turn.badge, { key: "bus-64", label: "64", color: "#EF3340", text_color: "#FFFFFF", faded: false });
  assert.equal(turn.direction, null);
  // With no route file, stops.geojson names where it leaves.
  assert.deepEqual(turn.leaves, { stop_id: "101", name: ENTRIES.get("101").name, at: 1797111540 });
  assert.equal(tripKey(tripOf("3380", "976140"), ROUTES), "bus-64");
});

test("a trip goes on past its last stop only when it ends partway along its direction, at the feed's horizon", () => {
  // 3812's trip ends at City Hall, its direction's last stop.
  assert.equal(goesOn(tripOf("3812", "869397"), DIRECTIONS.get("bus-16"), TRIP_TIME), false);
  // Its next trip ends 45 min out, 50 stops into 82.
  assert.equal(goesOn(tripOf("3812", "869456"), DIRECTIONS.get("bus-16"), TRIP_TIME), true);
  // 3024's G1 trip turns back at Frankford Av & Delaware Av, 26 min out: a short trip, not cut off.
  assert.equal(goesOn(tripOf("3024", "967480"), DIRECTIONS.get("bus-G1"), TRIP_TIME), false);
  assert.equal(goesOn(tripOf("3024", "967406"), DIRECTIONS.get("bus-G1"), TRIP_TIME), true);
  // Its last time is 2694 s past the feed's: at 40 min it is the horizon; just under, it isn't.
  const trip = tripOf("3812", "869456");
  const lastAt = TRIP_TIME + 2694;
  assert.equal(goesOn(trip, DIRECTIONS.get("bus-16"), lastAt - 40 * 60), true);
  assert.equal(goesOn(trip, DIRECTIONS.get("bus-16"), lastAt - 40 * 60 + 1), false);
  // What can't be told says nothing.
  assert.equal(goesOn(trip, null, TRIP_TIME), false);
  assert.equal(goesOn(trip, DIRECTIONS.get("bus-16"), null), false);
  assert.equal(goesOn({ ...trip, direction_id: 7 }, DIRECTIONS.get("bus-16"), TRIP_TIME), false);
  const elsewhere = { ...trip, stops: [...trip.stops, { ...trip.stops.at(-1), stop_id: "no-such-stop" }] };
  assert.equal(goesOn(elsewhere, DIRECTIONS.get("bus-16"), TRIP_TIME), false);
});

test("the diagram joins the next trip on, and the rider's stop is marked on whichever trip reaches it first", () => {
  const diagram = (riderStop) =>
    vehicleDiagram({
      vehicle: vehicle("3812"),
      trips: tripsOf("3812"),
      feedTime: TRIP_TIME,
      routes: ROUTES,
      directions: DIRECTIONS,
      stops: null,
      riderStop,
    });
  const plain = diagram(null);
  assert.deepEqual(plain.rows.map((r) => r.stop_id), ["17166", "17167", "17168", "17169", "31123", "17170", "5131", "515"]);
  assert.equal(plain.next.key, "bus-16");
  assert.equal(plain.next.turn.direction.destination, "Cheltenham-Ogontz");
  // The next trip leaves 15th St & Market St, where this one ends: the turn row names it, not a second row.
  assert.equal(plain.next.turn.leaves.stop_id, "515");
  assert.equal(plain.next.rows.length, 50);
  assert.deepEqual(plain.next.rows.slice(0, 2).map((r) => [r.stop_id, r.name, r.skipped]), [
    ["20414", "Broad St & S Penn Square", false],
    ["17261", "Broad St & Arch St", true],
  ]);
  assert.equal(plain.later, true);
  const marks = (d) => [...d.rows, ...d.next.rows].map((r) => (r.rider ? "R" : r.after ? "a" : "-")).join("");

  // 15th St & Market St ends this trip and begins the next: it is marked once, and all after it fade.
  assert.equal(marks(diagram("515")), `${"-".repeat(7)}R${"a".repeat(50)}`);
  // A stop only the next trip reaches.
  const northbound = plain.next.rows[3].stop_id;
  assert.equal(marks(diagram(northbound)), `${"-".repeat(8)}---R${"a".repeat(46)}`);
});

test("the rider's stop is pinned from the trip that reaches it, and Passed only once seen ahead and then dropped", () => {
  const diagram = (trips, riderStop) =>
    vehicleDiagram({ vehicle: vehicle("3812"), trips, feedTime: TRIP_TIME, routes: ROUTES, directions: DIRECTIONS, stops: null, riderStop });
  const pin = (d, riderStop, seenOn) => riderPin({ diagram: d, tripId: "869397", riderStop, name: "Broad St & Spring Garden St", seenOn });
  const trips = tripsOf("3812");

  // Broad St & Spring Garden St, ahead on the current trip: its row, and the trip it was seen on.
  assert.deepEqual(pin(diagram(trips, "17168"), "17168", null), {
    pin: { stop_id: "17168", name: "Broad St & Spring Garden St", at: 1797111108, skipped: false, rider: true, after: false, passed: false },
    seenOn: "869397",
  });
  // Broad St & Vine St, on the next trip only: its row, and nothing seen on the current trip.
  assert.deepEqual(pin(diagram(trips, "17263"), "17263", null), {
    pin: { stop_id: "17263", name: "Broad St & Vine St", at: 1797112061, skipped: false, rider: true, after: false, passed: false },
    seenOn: null,
  });

  // A later feed: the current trip has gone past Spring Garden St.
  const later = trips.map((t) => (t.trip_id === "869397" ? { ...t, stops: t.stops.slice(3) } : t));
  const dropped = diagram(later, "17168");
  const unlisted = { stop_id: "17168", name: "Broad St & Spring Garden St", at: null, skipped: false };
  assert.deepEqual(pin(dropped, "17168", "869397"), { pin: { ...unlisted, passed: true }, seenOn: "869397" });
  // Never seen ahead (a reload after it passed): not listed, so no live time rather than a guess.
  assert.deepEqual(pin(dropped, "17168", null), { pin: { ...unlisted, passed: false }, seenOn: null });
  assert.deepEqual(tripStopLabel({ ...unlisted, passed: true }, NOW), { value: "Passed", unit: null, quiet: true });
  assert.deepEqual(tripStopLabel({ ...unlisted, passed: false }, NOW), { value: "No live time", unit: null, quiet: true });

  // Nothing is pinned with no rider's stop, nor while there is no diagram, and what was seen is kept.
  assert.deepEqual(pin(diagram(trips, null), null, "869397"), { pin: null, seenOn: "869397" });
  assert.deepEqual(pin(null, "17168", "869397"), { pin: null, seenOn: "869397" });
});

/** `n` rows, each choosable but those at the indexes `not`. */
const choosable = (n, not) => Array.from({ length: n }, (_, i) => !not.includes(i));

test("a stop ahead can be picked as the rider's, unless the trip skips it or stops.geojson doesn't list it", () => {
  // 3247, on route 47's detour, skips its first three stops.
  const rows = tripStops({ trip: currentTrip(tripsOf("3247"), vehicle("3247")), directions: DIRECTIONS.get("bus-47"), stops: null, riderStop: null });
  assert.deepEqual(choosableRows(rows, ENTRIES), choosable(64, [0, 1, 2]));
  // A stop whose panel would close itself, as stops.geojson doesn't list it.
  const unlisted = new Map([...ENTRIES].filter(([id]) => id !== rows[10].stop_id));
  assert.deepEqual(choosableRows(rows, unlisted), choosable(64, [0, 1, 2, 10]));
  // Nothing while stops.geojson loads.
  assert.deepEqual(choosableRows(rows, null), Array(64).fill(false));
});

test("opened from a stop, every stop ahead but the rider's can be picked, so the pin can move", () => {
  // 3336's route 53 trip, opened from its third stop.
  const rows = tripStops({ trip: currentTrip(tripsOf("3336"), vehicle("3336")), directions: DIRECTIONS.get("bus-53"), stops: null, riderStop: "18211" });
  assert.deepEqual(choosableRows(rows, ENTRIES), choosable(35, [2]));
});

test("a trip that loops back offers only its first visit to a stop, the one the pin goes to", () => {
  const trip = {
    trip_id: "t",
    direction_id: 0,
    stops: ["A", "B", "A", "C"].map((stop_id, i) => ({ stop_sequence: i + 1, stop_id, arrival: NOW + 60 * i, departure: null, schedule_relationship: "SCHEDULED" })),
  };
  const stops = new Map(["A", "B", "C"].map((id) => [id, { name: `Stop ${id}`, position: [-75.16, 39.95] }]));
  const offered = (riderStop) => choosableRows(tripStops({ trip, directions: null, stops: null, riderStop }), stops);
  assert.deepEqual(offered(null), [true, true, false, true]);
  assert.deepEqual(offered("A"), [false, true, false, true]);
  assert.deepEqual(offered("C"), [true, true, false, false]);
});

test("a next trip leaving from somewhere else keeps its first stop", () => {
  // 3380's route 63 trip ends at 175; its route 64 trip leaves from 101.
  const d = vehicleDiagram({ vehicle: vehicle("3380"), trips: tripsOf("3380"), feedTime: TRIP_TIME, routes: ROUTES, directions: DIRECTIONS, stops: ENTRIES, riderStop: null });
  assert.deepEqual(d.rows.map((r) => r.stop_id), ["24562", "175"]);
  assert.equal(d.next.key, "bus-64");
  assert.equal(d.next.rows.length, 48);
  assert.equal(d.next.rows[0].stop_id, "101");
  // Route 64's file isn't read, so whether it goes on can't be told.
  assert.equal(d.later, false);
});

test("with no next trip the diagram is the current trip's, and with no current trip there is none", () => {
  const d = vehicleDiagram({ vehicle: vehicle("3247"), trips: tripsOf("3247"), feedTime: TRIP_TIME, routes: ROUTES, directions: DIRECTIONS, stops: null, riderStop: null });
  assert.equal(d.next, null);
  assert.equal(d.rows.length, 64);
  // 3247's trip ends 44 min out, short of Whitman Plaza.
  assert.equal(d.later, true);
  assert.equal(
    vehicleDiagram({ vehicle: vehicle("3713"), trips: tripsOf("3713"), feedTime: TRIP_TIME, routes: ROUTES, directions: DIRECTIONS, stops: null, riderStop: null }),
    null,
  );
});

// The Wednesday rush-hour run, whose route 53 timetable was saved with its feeds.
const WED = "20261216T221628Z";
const wedTrips = decodeTripUpdates(new Uint8Array(readFileSync(fixture(`trip-updates/${WED}.pb`))));
const wedVehicles = decodeVehiclePositions(new Uint8Array(readFileSync(fixture(`vehicle-positions/${WED}.pb`))));
const TIMETABLES = new Map([["bus-53", [readTimetable(json(`detours-timetable-bus-53/${WED}.json`), "2026-12-16", "v202611220")]]]);
const wedDiagram = (id, timetables) =>
  vehicleDiagram({
    vehicle: wedVehicles.vehicles.find((v) => v.vehicle_id === id),
    trips: buildBody({ kind: "vehicle-trips", vehicleId: id }, wedTrips).body.trips,
    feedTime: wedTrips.header.timestamp,
    routes: ROUTES,
    directions: DIRECTIONS,
    stops: null,
    riderStop: null,
    timetables,
  });

test("the stops behind the vehicle come from its route's timetable, named by its direction", () => {
  // 3790's position names 9th St & Hunting Park Av's next stop, 16148, which the feed has dropped: it is behind no one.
  const d = wedDiagram("3790", TIMETABLES);
  assert.equal(d.rows[0].stop_id, "1249");
  assert.equal(d.earlier.length, 32);
  assert.deepEqual(d.earlier.slice(0, 2), [
    { stop_id: "341", name: "Richmond St & Westmoreland St Loop" },
    { stop_id: "32688", name: "Ontario St & Salmon St" },
  ]);
  assert.deepEqual(d.earlier.slice(-2), [
    { stop_id: "32328", name: "Hunting Park Av & 7th St" },
    { stop_id: "32329", name: "9th St & Hunting Park Av" },
  ]);
  assert.equal(d.earlier.some((s) => s.stop_id === "16148"), false);
  // Westbound 8615, at the trip's first listed stop.
  const w = wedDiagram("8615", TIMETABLES);
  assert.equal(w.rows[0].name, "Wayne Av & Logan St");
  assert.equal(w.earlier.length, 20);
  assert.deepEqual(w.earlier.at(-1), { stop_id: "16475", name: "Wayne Av & Seymour St" });
});

test("with no timetable loaded for the route there are no earlier stops", () => {
  assert.equal(wedDiagram("3790", new Map()).earlier, null);
  assert.equal(wedDiagram("3790", undefined).earlier, null);
  assert.equal(wedDiagram("3790", new Map([["bus-47", TIMETABLES.get("bus-53")]])).earlier, null);
  // The rest of the diagram doesn't wait for it.
  assert.deepEqual(wedDiagram("3790", new Map()).rows, wedDiagram("3790", TIMETABLES).rows);
});

const ROUTE_47 = json("detours-route-bus-47/20261214T041848Z.json");
const AT_TRIPS = new Date(TRIP_TIME * 1000);
const notices47 = () => detourNotices(ROUTE_47.detours, DIRECTIONS.get("bus-47"), AT_TRIPS);
const noticesOf = (id, notices = notices47()) => {
  const diagram = vehicleDiagram({ vehicle: vehicle(id), trips: tripsOf(id), feedTime: TRIP_TIME, routes: ROUTES, directions: DIRECTIONS, stops: ENTRIES, riderStop: null });
  const directionId = currentTrip(tripsOf(id), vehicle(id)).direction_id;
  return vehicleNotices({ notices, directionId, directions: DIRECTIONS.get("bus-47"), rows: diagram.rows });
};

const AHEAD_47 = {
  key: ROUTE_47.detours[0].source_key,
  badge: null,
  title: "Detour ahead",
  under: "via Erie Av, 2nd St and Glenwood Av",
  about: "Construction · Until Jan 31, 2027",
  message: "24/7 until 1/31/2027, SB via 6th St, Left on Erie Ave, Right on 2nd St, Right on Glenwood Ave, Left on 6th St, Reg Rt",
  action: null,
};

test("route 47's southbound detour is ahead of a bus before it, on one on its stretch, and not for one past it or northbound", () => {
  // 8601 is 9 stops before the stretch, 3247 heads to its second stop, 3810 is 54 stops past it; 8602 runs northbound.
  assert.deepEqual(noticesOf("8601"), [AHEAD_47]);
  assert.deepEqual(noticesOf("3247"), [{ ...AHEAD_47, title: "On detour" }]);
  assert.deepEqual(noticesOf("3810"), []);
  assert.deepEqual(noticesOf("8602"), []);
  // Once it ends, none.
  assert.deepEqual(noticesOf("8601", detourNotices(ROUTE_47.detours, DIRECTIONS.get("bus-47"), new Date("2027-02-01T17:00:00Z"))), []);
});

test("a detour or trip that can't be placed says the direction is on detour, over its hours", () => {
  const [notice] = notices47();
  const unplaced = { ...notice, bypassed: null, when: "Weekdays 8 am to 6 pm, until Jan 31, 2027" };
  const onDetour = {
    ...AHEAD_47,
    title: "Southbound is on detour",
    under: "Weekdays 8 am to 6 pm, until Jan 31, 2027",
    about: "Construction · via Erie Av, 2nd St and Glenwood Av",
  };
  // Placed, a bus past the stretch gets none; unplaced, it may still be ahead.
  assert.deepEqual(noticesOf("3810", [unplaced]), [onDetour]);
  // The trip's stops can't be placed: none listed, or a first stop the direction doesn't list.
  const directions = DIRECTIONS.get("bus-47");
  const rowsOf = (ids) => ids.map((stop_id) => ({ stop_id }));
  const southbound = directions[0].stops.map((s) => s.stop_id);
  const of = (rows, notices = [notice]) => vehicleNotices({ notices, directionId: 0, directions, rows });
  assert.deepEqual(of([]), [{ ...onDetour, under: "Until Jan 31, 2027" }]);
  assert.deepEqual(of(rowsOf(["99999", southbound[40]])).map((n) => n.title), ["Southbound is on detour"]);
  // Placed, a trip that ends before the stretch, reaches only its first stop, starts at the stop before it, on its first, on its last, or after it.
  assert.deepEqual(of(rowsOf(southbound.slice(10, 27))), []);
  assert.deepEqual(of(rowsOf(southbound.slice(10, 28))).map((n) => n.title), ["Detour ahead"]);
  assert.deepEqual(of(rowsOf(southbound.slice(26, 60))).map((n) => n.title), ["Detour ahead"]);
  assert.deepEqual(of(rowsOf(southbound.slice(27, 60))).map((n) => n.title), ["On detour"]);
  assert.deepEqual(of(rowsOf(southbound.slice(29, 60))).map((n) => n.title), ["On detour"]);
  assert.deepEqual(of(rowsOf(southbound.slice(30, 60))), []);
  // Another direction, or one not listed.
  assert.deepEqual(vehicleNotices({ notices: [notice], directionId: 1, directions, rows: rowsOf(southbound.slice(10, 60)) }), []);
  assert.deepEqual(vehicleNotices({ notices: [notice], directionId: 0, directions: null, rows: rowsOf(southbound.slice(10, 60)) }), []);
  assert.deepEqual(vehicleNotices({ notices: [notice], directionId: null, directions, rows: rowsOf(southbound.slice(10, 60)) }), []);
});
