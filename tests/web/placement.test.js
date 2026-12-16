import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { METRES_PER_DEGREE_LON_AT_EQUATOR, diagramSpans } from "../../web/lib/detours.js";
import { routeDirections } from "../../web/lib/directions.js";
import { MATCH_METRES, placeVehicle, stopPlace, stopsWithVehicle } from "../../web/lib/placement.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";

const pb = (path) => new Uint8Array(readFileSync(new URL(`../fixtures/${path}`, import.meta.url)));
// Saved together, so they describe the same moment.
const TRIPS = decodeTripUpdates(pb("trip-updates/20261212T213011Z.pb"));
const VEHICLES = decodeVehiclePositions(pb("vehicle-positions/20261212T213011Z.pb"));
const ROUTE_47 = JSON.parse(readFileSync(new URL("../fixtures/detours-route-bus-47/20261214T041848Z.json", import.meta.url), "utf8"));

test("route 47's vehicles: on a stretch, on the detour's branch, or on the map only before their trips start", () => {
  const now = new Date(TRIPS.header.timestamp * 1000);
  const trips = TRIPS.trips.filter((t) => t.route_id === "47");
  const directions = routeDirections(ROUTE_47);
  const placed = VEHICLES.vehicles
    .filter((v) => v.route_id === "47")
    .map((v) => {
      const direction = directions.find((d) => d.direction_id === v.direction_id);
      return [v.vehicle_id, placeVehicle(v, trips, direction, diagramSpans(ROUTE_47.detours, direction, now))];
    });
  assert.deepEqual(placed, [
    ["3247", { branch: 0 }], // 4 m from the detour's path; its next listed stop is the first bypassed
    ["3331", null], // its trip starts at Godfrey Loop, 4.9 km away
    ["8601", { stretch: 17 }], // 6 m from stretch 16, which is behind its next stop's
    ["3388", { stretch: 0 }], // at Godfrey Loop, starting its trip
    ["8611", { stretch: 0 }],
    ["8602", { stretch: 29 }],
    ["8625", { stretch: 93 }],
    ["8636", { stretch: 91 }],
    ["3810", { stretch: 82 }],
    ["3549", null], // 88 m from Whitman Plaza, where its trip starts
  ]);
});

// A street running north at lon -75.13, a stop every 0.001° of latitude (about 110 m).
const LON = -75.13;
const LAT = 40.03;
const EAST_METRES_PER_DEGREE = METRES_PER_DEGREE_LON_AT_EQUATOR * Math.cos((LAT * Math.PI) / 180);

/** A point `step` stops north of stop 0 and `metres` east of the street. */
const at = (step, metres = 0) => [LON + metres / EAST_METRES_PER_DEGREE, LAT + 0.001 * step];
const stop = (id, position) => ({ stop_id: id, name: null, position });
/** A direction 0 of `count` stops up the street, s0, s1, … */
const street = (count) => ({ direction_id: 0, stops: Array.from({ length: count }, (_, i) => stop(`s${i}`, at(i))) });
const vehicle = ([lon, lat], changes = {}) => ({ trip_id: "977157", direction_id: 0, lon, lat, ...changes });
/** Trip 977157, of direction 0, listing `ids` as its stops ahead. */
const trip = (ids, changes = {}) => ({
  trip_id: "977157",
  direction_id: 0,
  schedule_relationship: "SCHEDULED",
  stops: ids.map((stop_id) => ({ stop_id, schedule_relationship: "SCHEDULED" })),
  ...changes,
});
const place = (position, nextId, direction = street(8), spans = []) => placeVehicle(vehicle(position), [trip([nextId])], direction, spans);

test("a vehicle sits on the nearest stretch, from the one leading to its next stop on", () => {
  assert.deepEqual(place(at(4.5), "s3"), { stretch: 4 });
  assert.deepEqual(place(at(4.5), "s5"), { stretch: 4 });
  assert.deepEqual(place(at(3.1), "s2"), { stretch: 3 });
  // Stretch 1 is behind stretch 3, the one leading to s4, so the vehicle sits just before s4.
  assert.deepEqual(place(at(1.5), "s4"), { stretch: 3 });
});

test(`a stretch matches within ${MATCH_METRES} m; farther, the vehicle sits just before its next stop`, () => {
  assert.deepEqual(place(at(4.5, 49), "s2"), { stretch: 4 });
  assert.deepEqual(place(at(4.5, 51), "s2"), { stretch: 1 });
  assert.deepEqual(place(at(4.5, -49), "s2"), { stretch: 4 });
  assert.deepEqual(place(at(4.5, -51), "s2"), { stretch: 1 });
});

/** Up the street s0 to s4, then back down a street 30 m east, s5 to s9, ending beside s0. */
const outAndBack = () => ({
  direction_id: 0,
  stops: [...street(5).stops, ...[4, 3, 2, 1, 0].map((step, i) => stop(`s${5 + i}`, at(step, 30)))],
});

test("where the route doubles back within reach, the vehicle sits just before its next stop", () => {
  assert.deepEqual(place(at(1.5, 15), "s1", outAndBack()), { stretch: 0 });
  // From s7 on, only the way back is within reach.
  assert.deepEqual(place(at(1.5, 15), "s7", outAndBack()), { stretch: 7 });
  // A first stop with the way back beside it gives nothing to sit before.
  assert.deepEqual(place(at(0), "s0", outAndBack()), null);
});

test("a vehicle whose next stop is the first sits on the line only when it is there", () => {
  assert.deepEqual(place(at(0, 40), "s0"), { stretch: 0 });
  assert.deepEqual(place(at(-0.45), "s0"), { stretch: 0 });
  assert.deepEqual(place(at(0, 60), "s0"), null);
  assert.deepEqual(place(at(-2), "s0"), null);
  // On the street, as on its last trip back the other way, but not at the first stop.
  assert.deepEqual(place(at(4.5, 20), "s0"), null);
  const unplaced = street(8);
  unplaced.stops[0] = stop("s0", null);
  assert.deepEqual(place(at(1.5), "s0", unplaced), null);
});

test("a stop without a position gives its stretches nothing to match", () => {
  const direction = street(8);
  direction.stops[5] = stop("s5", null);
  assert.deepEqual(place(at(4.5), "s3", direction), { stretch: 2 });
  assert.deepEqual(place(at(5.5), "s3", direction), { stretch: 2 });
  assert.deepEqual(place(at(6.5), "s3", direction), { stretch: 6 });
});

/** A detour bypassing s3 and s4: north from s2, 150 m east, north, back west, and on to s5. */
const DETOUR = { first: 3, last: 4, labels: ["Detour via A St"], paths: [[at(2), at(2.2), at(2.2, 150), at(4.8, 150), at(4.8), at(5)]] };

test("a vehicle on a detour's path sits on its branch; where the path shares the street, on the stretch", () => {
  assert.deepEqual(place(at(3.5, 150), "s3", street(8), [DETOUR]), { branch: 0 });
  assert.deepEqual(place(at(3.5, 110), "s3", street(8), [DETOUR]), { branch: 0 });
  assert.deepEqual(place(at(2.1), "s3", street(8), [DETOUR]), { stretch: 2 });
  assert.deepEqual(place(at(3.5, 20), "s3", street(8), [DETOUR]), { stretch: 3 });
  // Turning back towards s5: the stretches on either side of s5 are near too, but they share s5 with the branch.
  assert.deepEqual(place(at(4.8, 30), "s3", street(8), [DETOUR]), { branch: 0 });
  const second = { first: 6, last: 6, labels: ["Detour via B St"], paths: [[at(5.2), at(5.2, -150), at(6.8, -150), at(6.8)]] };
  assert.deepEqual(place(at(6, -150), "s4", street(8), [DETOUR, second]), { branch: 1 });
});

test("a branch that rejoins before the stretch leading to the next stop is ruled out", () => {
  assert.deepEqual(place(at(3.5, 150), "s5", street(8), [DETOUR]), { branch: 0 });
  assert.deepEqual(place(at(3.5, 150), "s6", street(8), [DETOUR]), { stretch: 5 });
});

test("off every line, a vehicle whose next stop is bypassed is on the map only", () => {
  assert.deepEqual(place(at(3.5, 300), "s3", street(8), [DETOUR]), null);
  assert.deepEqual(place(at(3.5, 300), "s4", street(8), [DETOUR]), null);
  assert.deepEqual(place(at(3.5, 300), "s5", street(8), [DETOUR]), { stretch: 4 });
  // A detour without a path can't take the vehicle.
  assert.deepEqual(place(at(3.5, 150), "s5", street(8), [{ ...DETOUR, paths: [] }]), { stretch: 4 });
});

test("a detour's path near a stretch farther along, sharing no stop with it, makes the match unclear", () => {
  const ahead = { first: 7, last: 8, labels: ["Detour via B St"], paths: [[at(6), at(6, 150), at(3.5, 150), at(3.5, 40), at(9.5, 40), at(10)]] };
  assert.deepEqual(place(at(3.5), "s3", street(12), [ahead]), { stretch: 2 });
  assert.deepEqual(place(at(3.5), "s3", street(12)), { stretch: 3 });
});

test("a trip's first listed stop is its next, even one it skips", () => {
  const skipping = trip(["s3", "s6"]);
  skipping.stops[0].schedule_relationship = "SKIPPED";
  assert.deepEqual(placeVehicle(vehicle(at(3.5)), [skipping], street(8), []), { stretch: 3 });
});

test("a vehicle without a usable trip, position or direction is on the map only", () => {
  const position = at(4.5);
  const direction = street(8);
  const placed = (v, trips, d = direction) => placeVehicle(v, trips, d, []);
  assert.deepEqual(placed(vehicle(position), [trip(["s3"])]), { stretch: 4 });
  const cases = [
    [vehicle(position, { direction_id: 1 }), [trip(["s3"])]],
    [vehicle(position, { trip_id: null }), [trip(["s3"])]],
    [vehicle(position, { trip_id: null }), [trip(["s3"], { trip_id: null })]],
    [vehicle(position, { lon: null }), [trip(["s3"])]],
    [vehicle(position, { lat: 91 }), [trip(["s3"])]],
    [vehicle(position), []],
    [vehicle(position), null],
    [vehicle(position), [trip(["s3"], { trip_id: "977158" })]],
    [vehicle(position), [trip(["s3"]), trip(["s4"])]],
    [vehicle(position), [trip(["s3"], { direction_id: 1 })]],
    [vehicle(position), [trip(["s3"], { schedule_relationship: "CANCELED" })]],
    [vehicle(position), [trip(["s3"], { schedule_relationship: null })]],
    [vehicle(position), [trip([])]],
    [vehicle(position), [trip(["s3"], { stops: null })]],
    [vehicle(position), [trip(["99"])]],
  ];
  for (const [v, trips] of cases) assert.equal(placed(v, trips), null, JSON.stringify([v, trips]));
  const twice = street(8);
  twice.stops[6] = stop("s3", at(6));
  assert.equal(placed(vehicle(position), [trip(["s3"])], twice), null);
  assert.equal(placed(vehicle(position), [trip(["s3"])], { direction_id: 0, stops: null }), null);
  assert.equal(placed(vehicle(at(0.5)), [trip(["s0"])], street(1)), null);
});

test("stopsWithVehicle: stopped at the stop by the feed, within 50 m, and not old", () => {
  const route23 = routeDirections(JSON.parse(readFileSync(new URL("../fixtures/detours-route-bus-23/20261214T143904Z.json", import.meta.url), "utf8")));
  const [south, north] = [0, 1].map((id) => route23.find((d) => d.direction_id === id));
  const now = VEHICLES.header.timestamp;
  // 3778, 3302 and 3323 are 37, 40 and 20 m from the stops they're stopped at; 3808 names one 1136 m off.
  assert.deepEqual(stopsWithVehicle(VEHICLES.vehicles, "23", south, now), new Set(["15439", "16129", "15443"]));
  // 3786 is 48 m away and 3804 5 m; 8617 (56 m) and 3303 (70 m) are too far.
  assert.deepEqual(stopsWithVehicle(VEHICLES.vehicles, "23", north, now), new Set(["17411", "17047"]));
  // 108 s on, 3302's position, 13 s older than the rest, is 2 minutes old.
  assert.deepEqual(stopsWithVehicle(VEHICLES.vehicles, "23", south, now + 108), new Set(["15439", "15443"]));
  // Another route's vehicles don't count.
  assert.deepEqual(stopsWithVehicle(VEHICLES.vehicles, "47", south, now), new Set());
  assert.deepEqual(stopsWithVehicle(VEHICLES.vehicles, "23", { direction_id: 0, stops: null }, now), new Set());
});

test("stopPlace puts a vehicle at a stop on that stop's row, the same vehicles stopsWithVehicle counts", () => {
  const route23 = routeDirections(JSON.parse(readFileSync(new URL("../fixtures/detours-route-bus-23/20261214T143904Z.json", import.meta.url), "utf8")));
  const now = VEHICLES.header.timestamp;
  const placedAt = (direction) =>
    VEHICLES.vehicles
      .map((v) => [v.vehicle_id, stopPlace(v, "23", direction, now)])
      .filter(([, place]) => place !== null)
      .map(([id, { stop }]) => [id, stop, direction.stops[stop].stop_id]);
  const [south, north] = [0, 1].map((id) => route23.find((d) => d.direction_id === id));
  assert.deepEqual(placedAt(south), [["3778", 11, "15439"], ["3302", 98, "16129"], ["3323", 15, "15443"]]);
  assert.deepEqual(placedAt(north), [["3786", 91, "17411"], ["3804", 54, "17047"]]);
});

test("stopPlace leaves a vehicle at a stop a loop lists twice to placeVehicle", () => {
  const stop = (stop_id, position) => ({ stop_id, position });
  const loop = { direction_id: 1, stops: [stop("s0", [-75.2073, 40.0766]), stop("s1", [-75.2051, 40.0742]), stop("s0", [-75.2073, 40.0766])] };
  const vehicle = { route_id: "23", direction_id: 1, current_status: "STOPPED_AT", stop_id: "s0", lon: -75.2072, lat: 40.0765, timestamp: 1797353000 };
  assert.equal(stopPlace(vehicle, "23", loop, 1797353010), null);
  assert.deepEqual(stopPlace({ ...vehicle, stop_id: "s1", lon: -75.2052, lat: 40.0743 }, "23", loop, 1797353010), { stop: 1 });
});
