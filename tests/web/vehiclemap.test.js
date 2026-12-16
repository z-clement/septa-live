import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { METRES_PER_DEGREE_LON_AT_EQUATOR, diagramSpans } from "../../web/lib/detours.js";
import { routeDirections } from "../../web/lib/directions.js";
import { offset } from "../../web/lib/placement.js";
import { routeLines } from "../../web/lib/route.js";
import { currentTrip, goesOn } from "../../web/lib/vehicle.js";
import { FRAME_MAX_ZOOM, STREET_ZOOM } from "../../web/lib/stopmap.js";
import {
  FOLLOW_EDGE,
  STOP_ON_LINE_METRES,
  nearEdge,
  parseWayStopId,
  stopsToRider,
  tripLines,
  vehicleFrame,
  vehicleLines,
  wayAhead,
  wayStopId,
} from "../../web/lib/vehiclemap.js";
import { THEMES } from "../../web/lib/theme.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";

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
const trip = (ids) => ({
  trip_id: "977157",
  direction_id: 0,
  schedule_relationship: "SCHEDULED",
  stops: ids.map((stop_id) => ({ stop_id, schedule_relationship: "SCHEDULED" })),
});
/** routeLines()'s shape: `pieces` as `[coordinates, rare]`, of direction 0 unless given. */
const lines = (...pieces) => ({
  type: "FeatureCollection",
  features: pieces.map(([coordinates, rare = false, direction_id = 0]) => ({
    type: "Feature",
    geometry: { type: "LineString", coordinates },
    properties: { direction_id, rare },
  })),
});

/** Coordinates to the micro-degree (about 10 cm), so interpolation's rounding doesn't show. */
const round = (points) => points.map((p) => p.map((x) => Math.round(x * 1e6) / 1e6));
/** tripLines()'s features as `[coordinates, rare, ahead]`, rounded. */
const parts = (collection) => collection.features.map((f) => [round(f.geometry.coordinates), f.properties.rare, f.properties.ahead]);

test("the way ahead starts at the vehicle's stretch and ends at the trip's last stop", () => {
  assert.deepEqual(wayAhead({ vehicle: vehicle(at(4.5, 10)), trip: trip(["s5", "s6"]), direction: street(8), spans: [], later: false }), {
    from: { lo: 4, hi: 5, at: at(4.5, 10) },
    to: { lo: 6, hi: 6, at: at(6) },
  });
});

test("the way ahead runs to the direction's end when the trip goes on, or ends at its last stop", () => {
  const direction = street(8);
  const from = { lo: 4, hi: 5, at: at(4.5) };
  assert.deepEqual(wayAhead({ vehicle: vehicle(at(4.5)), trip: trip(["s5", "s6"]), direction, spans: [], later: true }), { from, to: null });
  assert.deepEqual(wayAhead({ vehicle: vehicle(at(4.5)), trip: trip(["s5", "s7"]), direction, spans: [], later: false }), { from, to: null });
});

test("with no stretch for the vehicle, the way ahead starts at its trip's next stop", () => {
  // Not yet at s0, where its trip starts: placeVehicle() gives no place.
  assert.deepEqual(wayAhead({ vehicle: vehicle(at(-3)), trip: trip(["s0", "s3"]), direction: street(8), spans: [], later: false }), {
    from: { lo: 0, hi: 0, at: at(0) },
    to: { lo: 3, hi: 3, at: at(3) },
  });
  // Of the other direction: its position says nothing about this one.
  assert.deepEqual(
    wayAhead({ vehicle: vehicle(at(4.5), { direction_id: 1 }), trip: trip(["s5", "s6"]), direction: street(8), spans: [], later: false }),
    { from: { lo: 5, hi: 5, at: at(5) }, to: { lo: 6, hi: 6, at: at(6) } },
  );
});

test("on a detour, or bound for a stop it bypasses, the way ahead starts where the detour rejoins", () => {
  const spans = [{ first: 3, last: 4, labels: [], paths: [[at(2, 200), at(5, 200)]] }];
  const direction = street(8);
  const rejoined = { lo: 5, hi: 5, at: at(5) };
  // On the detour's path, 200 m east of the street.
  assert.deepEqual(wayAhead({ vehicle: vehicle(at(3.5, 200)), trip: trip(["s3", "s6"]), direction, spans, later: true }), { from: rejoined, to: null });
  // Off both the street and the path, bound for s3.
  assert.deepEqual(wayAhead({ vehicle: vehicle(at(3.5, 100)), trip: trip(["s3", "s6"]), direction, spans, later: true }), { from: rejoined, to: null });
});

test("the way ahead can't be told when the trip's next or last stop isn't listed once, or a cut's stop has no position", () => {
  const way = (ids, direction = street(8), position = at(-3)) =>
    wayAhead({ vehicle: vehicle(position), trip: trip(ids), direction, spans: [], later: false });
  assert.equal(way(["s0", "x9"]), null);
  assert.equal(way(["x9", "s3"]), null);
  assert.equal(way([]), null);
  const twice = street(8);
  twice.stops.push(stop("s0", at(9)));
  assert.equal(way(["s0", "s3"], twice), null);
  const unplaced = street(8);
  unplaced.stops[3] = stop("s3", null);
  assert.equal(way(["s0", "s3"], unplaced), null);
});

test("a piece is cut at the vehicle and at the trip's last stop: behind, ahead, behind", () => {
  const direction = street(8);
  const way = wayAhead({ vehicle: vehicle(at(4.5, 10)), trip: trip(["s5", "s6"]), direction, spans: [], later: false });
  assert.deepEqual(parts(tripLines(lines([[at(-0.3), at(2), at(5), at(7.3)]]), direction, way)), [
    [round([at(-0.3), at(2), at(4.5)]), false, false],
    [round([at(4.5), at(5), at(6)]), false, true],
    [round([at(6), at(7.3)]), false, false],
  ]);
});

/** Up the street s0 to s4, then back down a street 30 m east, s5 to s9, ending beside s0. */
const outAndBack = () => ({
  direction_id: 0,
  stops: [...street(5).stops, ...[4, 3, 2, 1, 0].map((step, i) => stop(`s${5 + i}`, at(step, 30)))],
});

test("where the line doubles back, each stop and the vehicle are found on their own pass", () => {
  const direction = outAndBack();
  // 14 m from the way up, 16 m from the way back, where its trip is.
  const way = wayAhead({ vehicle: vehicle(at(2.5, 14)), trip: trip(["s7", "s9"]), direction, spans: [], later: false });
  assert.deepEqual(parts(tripLines(lines([[at(0), at(4), at(4, 30), at(0, 30)]]), direction, way)), [
    [round([at(0), at(4), at(4, 30), at(2.5, 30)]), false, false],
    [round([at(2.5, 30), at(0, 30)]), false, true],
  ]);
  // The trip ends at s7, 14 m from the way up and 16 m from the way back: it is found on the way back, after s6.
  const nearer = outAndBack();
  nearer.stops[7] = stop("s7", at(2, 14));
  const short = wayAhead({ vehicle: vehicle(at(3.5, 30)), trip: trip(["s6", "s7"]), direction: nearer, spans: [], later: false });
  assert.deepEqual(parts(tripLines(lines([[at(0), at(4), at(4, 30), at(0, 30)]]), nearer, short)), [
    [round([at(0), at(4), at(4, 30), at(3.5, 30)]), false, false],
    [round([at(3.5, 30), at(2, 30)]), false, true],
    [round([at(2, 30), at(0, 30)]), false, false],
  ]);
});

test(`a stop counts on a piece within ${STOP_ON_LINE_METRES} m; a piece with none of the direction's stops is behind`, () => {
  const direction = street(8);
  const way = wayAhead({ vehicle: vehicle(at(4.5)), trip: trip(["s5", "s6"]), direction, spans: [], later: false });
  const near = STOP_ON_LINE_METRES - 1;
  const far = STOP_ON_LINE_METRES + 1;
  assert.deepEqual(parts(tripLines(lines([[at(0, near), at(7, near)]], [[at(0, far), at(7, far)]]), direction, way)), [
    [round([at(0, near), at(4.5, near)]), false, false],
    [round([at(4.5, near), at(6, near)]), false, true],
    [round([at(6, near), at(7, near)]), false, false],
    [round([at(0, far), at(7, far)]), false, false],
  ]);
});

test("a piece holding only stops past the vehicle is ahead whole, one holding only stops before it is behind", () => {
  const direction = street(8);
  const way = wayAhead({ vehicle: vehicle(at(3.5)), trip: trip(["s4", "s7"]), direction, spans: [], later: false });
  // A branch beside s1 to s2, and one beside s5 to s6.
  const branches = lines([[at(0.6, 60), at(1), at(2), at(2.4, 60)]], [[at(4.6, 60), at(5), at(6), at(6.4, 60)]]);
  assert.deepEqual(parts(tripLines(branches, direction, way)), [
    [round([at(0.6, 60), at(1), at(2), at(2.4, 60)]), false, false],
    [round([at(4.6, 60), at(5), at(6), at(6.4, 60)]), false, true],
  ]);
});

test("rare pieces are left whole and the other direction's are left off; with no way known every usual piece is ahead", () => {
  const direction = street(8);
  const way = wayAhead({ vehicle: vehicle(at(4.5)), trip: trip(["s5", "s7"]), direction, spans: [], later: false });
  const pieces = lines([[at(0), at(7)]], [[at(3), at(3, 300)], true], [[at(7, 30), at(0, 30)], false, 1]);
  assert.deepEqual(parts(tripLines(pieces, direction, way)), [
    [round([at(0), at(4.5)]), false, false],
    [round([at(4.5), at(7)]), false, true],
    [round([at(3), at(3, 300)]), true, false],
  ]);
  assert.deepEqual(parts(tripLines(pieces, direction, null)), [
    [round([at(0), at(7)]), false, true],
    [round([at(3), at(3, 300)]), true, false],
  ]);
});

test("the map frames the vehicle and the rider's stop, else the vehicle at street scale", () => {
  const bus = [-75.1452, 40.0181];
  const stopAtCayuga = [-75.1391, 40.0102];
  assert.deepEqual(vehicleFrame(bus, stopAtCayuga), {
    bounds: [
      [-75.1452, 40.0102],
      [-75.1391, 40.0181],
    ],
    maxZoom: FRAME_MAX_ZOOM,
  });
  assert.deepEqual(vehicleFrame(bus, null), { center: bus, zoom: STREET_ZOOM });
  assert.equal(vehicleFrame(null, stopAtCayuga), null);
});

test(`a followed vehicle is near the edge within ${FOLLOW_EDGE} px of the map's clear area, or past it`, () => {
  const size = { width: 390, height: 422 };
  const padding = { top: 70, right: 40, bottom: 30, left: 40 };
  const near = (x, y) => nearEdge({ x, y }, size, padding);
  assert.equal(near(195, 211), false);
  // Each edge, one pixel inside the margin and one past it.
  assert.deepEqual(
    [near(40 + FOLLOW_EDGE - 1, 211), near(40 + FOLLOW_EDGE, 211), near(390 - 40 - FOLLOW_EDGE + 1, 211), near(390 - 40 - FOLLOW_EDGE, 211)],
    [true, false, true, false],
  );
  assert.deepEqual(
    [near(195, 70 + FOLLOW_EDGE - 1), near(195, 70 + FOLLOW_EDGE), near(195, 422 - 30 - FOLLOW_EDGE + 1), near(195, 422 - 30 - FOLLOW_EDGE)],
    [true, false, true, false],
  );
  // Off the map altogether.
  assert.deepEqual([near(-20, 211), near(195, 500)], [true, true]);
});

const pb = (path) => new Uint8Array(readFileSync(new URL(`../fixtures/${path}`, import.meta.url)));
const json = (path) => JSON.parse(readFileSync(new URL(`../fixtures/${path}`, import.meta.url), "utf8"));
// Saved together, so they describe the same moment.
const TRIPS = decodeTripUpdates(pb("trip-updates/20261212T213011Z.pb"));
const VEHICLES = decodeVehiclePositions(pb("vehicle-positions/20261212T213011Z.pb"));

/** The fixture vehicle's way ahead and its trip's lines on the route in `detail`. */
function tripOn(detail, vehicleId) {
  const v = VEHICLES.vehicles.find((x) => x.vehicle_id === vehicleId);
  const current = currentTrip(TRIPS.trips.filter((t) => t.vehicle_id === vehicleId), v);
  const directions = routeDirections(detail);
  const direction = directions.find((d) => d.direction_id === current.direction_id);
  const spans = diagramSpans(detail.detours, direction, new Date(TRIPS.header.timestamp * 1000));
  const way = wayAhead({ vehicle: v, trip: current, direction, spans, later: goesOn(current, directions, TRIPS.header.timestamp) });
  return { v, direction, way, features: tripLines(routeLines(detail), direction, way).features };
}

const metres = (a, b) => Math.round(Math.hypot(...offset(a, b)));
/** Each feature as `[rare, ahead, metres from its start to `start`, metres from its end to `end`]`. */
const ends = (features, start, end) =>
  features.map((f) => [f.properties.rare, f.properties.ahead, metres(f.geometry.coordinates[0], start), metres(f.geometry.coordinates.at(-1), end)]);
const stopAt = (direction, k) => direction.stops[k].position;

test("route 47's vehicles: the way ahead from the vehicle, from where a detour rejoins, or from the trip's first stop", () => {
  const ROUTE_47 = json("detours-route-bus-47/20261214T041848Z.json");

  const running = tripOn(ROUTE_47, "8601");
  assert.deepEqual(running.way.from, { lo: 17, hi: 18, at: [running.v.lon, running.v.lat] });
  // Behind up to 9 m beside the vehicle, ahead from there to the direction's last stop; the rare piece is a one-trip variant.
  const end = stopAt(running.direction, running.direction.stops.length - 1);
  assert.deepEqual(ends(running.features, [running.v.lon, running.v.lat], end), [
    [false, false, 2893, 12051],
    [false, true, 9, 6],
    [true, false, 1056, 10929],
  ]);

  // On the detour's path: the colour starts again at stop 30, where it rejoins.
  const detoured = tripOn(ROUTE_47, "3247");
  assert.deepEqual(detoured.way, { from: { lo: 30, hi: 30, at: stopAt(detoured.direction, 30) }, to: null });
  assert.deepEqual(ends(detoured.features, stopAt(detoured.direction, 30), end), [
    [false, false, 4998, 9961],
    [false, true, 8, 6],
    [true, false, 1306, 10929],
  ]);

  // Its trip starts at Godfrey Loop, 4.9 km away: all of it is ahead.
  const waiting = tripOn(ROUTE_47, "3331");
  assert.deepEqual(waiting.way, { from: { lo: 0, hi: 0, at: stopAt(waiting.direction, 0) }, to: null });
  assert.deepEqual(
    waiting.features.map((f) => [f.properties.rare, f.properties.ahead]),
    [
      [false, true],
      [true, false],
    ],
  );
});

test("the open vehicle's lines come from its current trip's route file, once loaded and read", () => {
  const ROUTE_47 = json("detours-route-bus-47/20261214T041848Z.json");
  const routes = json("detours-routes/20261214T143904Z.json");
  const v = VEHICLES.vehicles.find((x) => x.vehicle_id === "8601");
  const trips = TRIPS.trips.filter((t) => t.vehicle_id === "8601");
  const loaded = (file) => ({
    vehicle: v,
    trips,
    feedTime: TRIPS.header.timestamp,
    routes,
    directions: new Map([["bus-47", file === null ? null : routeDirections(file)]]),
    lines: new Map([["bus-47", file === null ? null : routeLines(file)]]),
    detours: new Map(file === null ? [] : [["bus-47", file.detours]]),
    now: new Date(TRIPS.header.timestamp * 1000),
  });
  const { direction, features } = tripOn(ROUTE_47, "8601");
  // The other direction comes first, so it draws under the trip, none of it ahead.
  const other = routeLines(ROUTE_47)
    .features.filter((f) => f.properties.direction_id !== direction.direction_id)
    .map((f) => ({ ...f, properties: { direction_id: f.properties.direction_id, rare: f.properties.rare, ahead: false } }));
  assert.deepEqual(
    other.map((f) => [f.properties.direction_id, f.properties.rare]),
    [[1 - direction.direction_id, false]],
  );
  assert.deepEqual(vehicleLines(loaded(ROUTE_47)), {
    key: "bus-47",
    direction_id: direction.direction_id,
    collection: { type: "FeatureCollection", features: [...other, ...features] },
    stops: { type: "FeatureCollection", features: [] },
  });
  // Opened from 5th St & Pike St: the five stops before it.
  assert.deepEqual(
    vehicleLines({ ...loaded(ROUTE_47), riderStop: "16258" }).stops.features.map((f) => f.properties.stop_id),
    ["16253", "16254", "16255", "16256", "16257"],
  );
  assert.equal(vehicleLines(loaded(null)), null);
  assert.equal(vehicleLines({ ...loaded(ROUTE_47), directions: new Map() }), null);
  assert.equal(vehicleLines({ ...loaded(ROUTE_47), trips: [] }), null);
  assert.equal(vehicleLines({ ...loaded(ROUTE_47), vehicle: { ...v, trip_id: null } }), null);
});

test("route 47's stops before the rider's: those the trip still serves, none skipped or bypassed by the detour", () => {
  const ROUTE_47 = json("detours-route-bus-47/20261214T041848Z.json");
  const v = VEHICLES.vehicles.find((x) => x.vehicle_id === "8601");
  const trip = currentTrip(TRIPS.trips.filter((t) => t.vehicle_id === "8601"), v);
  const { direction } = tripOn(ROUTE_47, "8601");
  const spans = diagramSpans(ROUTE_47.detours, direction, new Date(TRIPS.header.timestamp * 1000));
  const before = (riderStop, t = trip) => stopsToRider({ trip: t, direction, spans, riderStop });
  const points = (ks) => ks.map((k) => ({ type: "Feature", geometry: { type: "Point", coordinates: stopAt(direction, k) }, properties: { stop_id: direction.stops[k].stop_id } }));

  // To 6th St & Allegheny Av: 5th St & Cayuga St to 6th St & Erie Av (24 isn't on this trip), then four the detour skips.
  assert.equal(direction.stops[31].name, "6th St & Allegheny Av");
  assert.deepEqual(before("16263"), { type: "FeatureCollection", features: points([18, 19, 20, 21, 22, 23, 25, 26]) });
  // A stop in the detour's span is left off even when the feed doesn't mark it skipped.
  const unmarked = { ...trip, stops: trip.stops.map((s) => (s.stop_id === "16260" ? { ...s, schedule_relationship: "SCHEDULED" } : s)) };
  assert.deepEqual(before("16263", unmarked), before("16263"));
  // The rider's stop next, not on the trip, or none: nothing to count.
  const none = { type: "FeatureCollection", features: [] };
  assert.deepEqual([before("16253"), before("99999"), before(null)], [none, none, none]);
  // A stop without a position is left off rather than placed on a guess.
  const unplaced = { ...direction, stops: direction.stops.map((s, k) => (k === 20 ? { ...s, position: null } : s)) };
  assert.deepEqual(stopsToRider({ trip, direction: unplaced, spans, riderStop: "16257" }).features, points([18, 19, 21]));
});

test("a stop before the rider's is keyed in the route's colour, or in ink without one, and its id reads back", () => {
  const t = THEMES.dark;
  const id = wayStopId(t, { label: "47", color: "#E8A33D", text_color: "#000000" });
  assert.equal(id, `waystop|${t.sheet}|#E8A33D`);
  assert.deepEqual(parseWayStopId(id), { kind: "waystop", fill: t.sheet, edge: "#E8A33D" });
  assert.equal(wayStopId(t, { label: "47", color: null, text_color: null }), `waystop|${t.sheet}|${t.ink}`);
  assert.equal(parseWayStopId(id.replace("waystop|", "stopkey|")), null);
  assert.equal(parseWayStopId(`${id}|x`), null);
});

test("route G1's short trip ends at Frankford Av & Delaware Av Loop: the line past it is behind", () => {
  const { v, direction, way, features } = tripOn(json("detours-route-bus-G1/20261214T041848Z.json"), "3024");
  assert.deepEqual(way, { from: { lo: 17, hi: 18, at: [v.lon, v.lat] }, to: { lo: 43, hi: 43, at: stopAt(direction, 43) } });
  assert.equal(direction.stops[43].name, "Frankford Av & Delaware Av Loop");
  assert.deepEqual(ends(features, [v.lon, v.lat], stopAt(direction, 43)), [
    [false, false, 4341, 5236],
    [false, true, 12, 6],
    [false, false, 5238, 3642],
  ]);
});
