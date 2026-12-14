import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { MAX_STOPS, buildBody, parseRequest } from "../../worker/api.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";

// Fetched together, so the two feeds join.
const fixture = (kind) => new URL(`../fixtures/${kind}/20261212T213011Z.pb`, import.meta.url);
const vehicles = decodeVehiclePositions(await readFile(fixture("vehicle-positions")));
const trips = decodeTripUpdates(await readFile(fixture("trip-updates")));

const parse = (path, method = "GET") => parseRequest(method, new URL(path, "https://worker.example"));

test("parseRequest names the feed each path needs", () => {
  assert.deepEqual(parse("/bus/vehicles"), { kind: "vehicles", feed: "vehicles" });
  assert.deepEqual(parse("/bus/vehicles", "HEAD"), { kind: "vehicles", feed: "vehicles" });
  assert.deepEqual(parse("/bus/arrivals?stops=5909,23431,5909"), {
    kind: "arrivals",
    feed: "trips",
    stopIds: ["5909", "23431"],
  });
  assert.deepEqual(parse("/bus/trips/869397"), { kind: "trip", feed: "trips", tripId: "869397" });
  assert.deepEqual(parse("/bus/trips/a%2Fb"), { kind: "trip", feed: "trips", tripId: "a/b" });
  assert.deepEqual(parse("/bus/routes/47"), { kind: "route", feed: "trips", routeId: "47" });
  assert.deepEqual(parse("/bus/routes/M1_BUS", "HEAD"), { kind: "route", feed: "trips", routeId: "M1_BUS" });
  assert.deepEqual(parse("/bus/vehicles/3380/trips"), { kind: "vehicle-trips", feed: "trips", vehicleId: "3380" });
  assert.deepEqual(parse("/bus/vehicles/a%2Fb/trips"), { kind: "vehicle-trips", feed: "trips", vehicleId: "a/b" });
});

test("parseRequest refuses what it can't serve", () => {
  assert.deepEqual(parse("/bus/vehicles", "POST"), { status: 405, error: "method POST is not allowed" });
  assert.deepEqual(parse("/rail/vehicles"), { status: 404, error: "no such path: /rail/vehicles" });
  assert.deepEqual(parse("/bus/vehicles/"), { status: 404, error: "no such path: /bus/vehicles/" });
  assert.deepEqual(parse("/bus/trips/"), { status: 404, error: "no such path: /bus/trips/" });
  assert.deepEqual(parse("/bus/trips/1/2"), { status: 404, error: "no such path: /bus/trips/1/2" });
  assert.deepEqual(parse("/bus/trips/%E0%A4%A"), { status: 400, error: "the trip id is not valid percent-encoding" });
  assert.deepEqual(parse("/bus/routes/"), { status: 404, error: "no such path: /bus/routes/" });
  assert.deepEqual(parse("/bus/routes/47/2"), { status: 404, error: "no such path: /bus/routes/47/2" });
  assert.deepEqual(parse("/bus/routes/%E0%A4%A"), { status: 400, error: "the route id is not valid percent-encoding" });
  assert.deepEqual(parse("/bus/vehicles/3380"), { status: 404, error: "no such path: /bus/vehicles/3380" });
  assert.deepEqual(parse("/bus/vehicles//trips"), { status: 404, error: "no such path: /bus/vehicles//trips" });
  assert.deepEqual(parse("/bus/vehicles/3380/trips/"), { status: 404, error: "no such path: /bus/vehicles/3380/trips/" });
  assert.deepEqual(parse("/bus/vehicles/%E0%A4%A/trips"), { status: 400, error: "the vehicle id is not valid percent-encoding" });
  const required = { status: 400, error: "stops is required: ?stops=<id>,<id>" };
  assert.deepEqual(parse("/bus/arrivals"), required);
  assert.deepEqual(parse("/bus/arrivals?stops="), required);
  assert.deepEqual(parse("/bus/arrivals?stops=5909,,23431"), { status: 400, error: "stops has an empty stop id" });
  assert.deepEqual(parse("/bus/arrivals?stops=5909,"), { status: 400, error: "stops has an empty stop id" });
});

test("parseRequest caps the stops per request, counting distinct ids", () => {
  const ids = Array.from({ length: MAX_STOPS }, (_, i) => String(1000 + i));
  assert.equal(parse(`/bus/arrivals?stops=${[...ids, ids[0]].join(",")}`).stopIds.length, MAX_STOPS);
  assert.deepEqual(parse(`/bus/arrivals?stops=${[...ids, "9999"].join(",")}`), {
    status: 400,
    error: `stops names more than ${MAX_STOPS} stops`,
  });
});

test("vehicles are served as decoded, with the feed's timestamp", () => {
  const { status, body } = buildBody(parse("/bus/vehicles"), vehicles);
  assert.equal(status, 200);
  assert.deepEqual(body, { feed_timestamp: 1797111000, vehicles: vehicles.vehicles });
  assert.equal(body.vehicles.length, 906);
});

test("arrivals list every visit to the stops, by time, untimed last", () => {
  // Route 95's trip loops back through 5909, so it arrives there twice,
  // either side of route 97. At 23431 one route 28 trip skips the stop.
  const { status, body } = buildBody(parse("/bus/arrivals?stops=23431,5909"), trips);
  assert.equal(status, 200);
  const visit = (stop_id, arrival, status, route_id, trip_id, vehicle_id, stop_sequence) => ({
    stop_id,
    arrival,
    departure: null,
    status,
    route_id,
    direction_id: 1,
    trip_id,
    trip_status: "SCHEDULED",
    vehicle_id,
    stop_sequence,
  });
  assert.deepEqual(body, {
    feed_timestamp: 1797110990,
    arrivals: [
      visit("5909", 1797111620, "SCHEDULED", "95", "842223", "8538", 38),
      visit("5909", 1797111772, "SCHEDULED", "97", "842486", "3604", 55),
      visit("5909", 1797111789, "SCHEDULED", "95", "842223", "8538", 40),
      visit("23431", 1797113241, "SCHEDULED", "28", "874378", "3760", 16),
      visit("23431", null, "SKIPPED", "28", "874376", "3756", 16),
    ],
  });
});

test("arrivals for a stop no trip visits are empty", () => {
  const { status, body } = buildBody(parse("/bus/arrivals?stops=no-such-stop"), trips);
  assert.equal(status, 200);
  assert.deepEqual(body, { feed_timestamp: 1797110990, arrivals: [] });
});

/** A decoded trip update with one visit per [stop_id, arrival, departure]. */
function trip(trip_id, schedule_relationship, ...visits) {
  return {
    route_id: "21",
    trip_id,
    direction_id: 0,
    schedule_relationship,
    vehicle_id: null,
    timestamp: null,
    stops: visits.map(([stop_id, arrival, departure], i) => ({
      stop_sequence: i + 1,
      stop_id,
      arrival,
      departure,
      schedule_relationship: arrival === null && departure === null ? "NO_DATA" : "SCHEDULED",
    })),
  };
}

test("arrivals sort on arrival, else departure, and keep feed order on ties", () => {
  const feed = {
    header: { version: "2.0", timestamp: null },
    trips: [
      trip("t1", "SCHEDULED", ["A", null, null], ["B", 1797111300, null]),
      trip("t2", "CANCELED", ["A", null, 1797111200]),
      trip("t3", "SCHEDULED", ["B", null, null], ["A", 1797111300, 1797111360]),
      trip("t4", "SCHEDULED", ["A", 1797111330, null]),
    ],
  };
  const { body } = buildBody(parse("/bus/arrivals?stops=A,B"), feed);
  assert.equal(body.feed_timestamp, null);
  assert.deepEqual(
    body.arrivals.map((a) => [a.trip_id, a.stop_id, a.trip_status]),
    [
      ["t2", "A", "CANCELED"],
      ["t1", "B", "SCHEDULED"],
      ["t3", "A", "SCHEDULED"],
      ["t4", "A", "SCHEDULED"],
      ["t1", "A", "SCHEDULED"],
      ["t3", "B", "SCHEDULED"],
    ],
  );
});

test("a trip is served whole, and an unknown one is a 404", () => {
  const found = buildBody(parse("/bus/trips/869397"), trips);
  assert.equal(found.status, 200);
  const expected = trips.trips.find((t) => t.trip_id === "869397");
  assert.deepEqual(found.body, { feed_timestamp: 1797110990, trip: expected });
  assert.equal(found.body.trip.vehicle_id, "3812");

  assert.deepEqual(buildBody(parse("/bus/trips/no-such-trip"), trips), {
    status: 404,
    body: { feed_timestamp: 1797110990, error: "no trip update for trip no-such-trip" },
  });
});

test("a route's trips are served whole, in the feed's order", () => {
  const { status, body } = buildBody(parse("/bus/routes/G1"), trips);
  assert.equal(status, 200);
  assert.equal(body.feed_timestamp, 1797110990);
  assert.deepEqual(
    body.trips.map((t) => t.trip_id),
    ["967429", "967507", "967404", "967480", "967430", "967508", "967405", "967481", "967431", "967509", "967406", "967482", "967432", "967511", "967436"],
  );
  assert.deepEqual(body.trips[0], trips.trips.find((t) => t.trip_id === "967429"));
  assert.equal(buildBody(parse("/bus/routes/47"), trips).body.trips.length, 82);
});

test("a vehicle's trips are every trip naming it, served whole in the feed's order", () => {
  // 3380 finishes a route 63 trip, then runs one on route 64: its next trip is on another route.
  const { status, body } = buildBody(parse("/bus/vehicles/3380/trips"), trips);
  assert.equal(status, 200);
  assert.deepEqual(body, {
    feed_timestamp: 1797110990,
    trips: [trips.trips.find((t) => t.trip_id === "889168"), trips.trips.find((t) => t.trip_id === "976140")],
  });
  assert.deepEqual(body.trips.map((t) => t.route_id), ["63", "64"]);
  assert.deepEqual(buildBody(parse("/bus/vehicles/7477/trips"), trips).body.trips.map((t) => t.trip_id), ["993934", "993982"]);
});

test("a vehicle on no trip has none, not an error", () => {
  assert.deepEqual(buildBody(parse("/bus/vehicles/no-such-vehicle/trips"), trips), {
    status: 200,
    body: { feed_timestamp: 1797110990, trips: [] },
  });
  // Vehicle ids are matched whole, not as prefixes.
  assert.deepEqual(buildBody(parse("/bus/vehicles/338/trips"), trips).body.trips, []);
});

test("a route with no trips in the feed is empty, not an error", () => {
  assert.deepEqual(buildBody(parse("/bus/routes/L1"), trips), { status: 200, body: { feed_timestamp: 1797110990, trips: [] } });
  // Route ids are matched whole, not as prefixes.
  assert.deepEqual(buildBody(parse("/bus/routes/M1"), trips).body.trips.every((t) => t.route_id === "M1"), true);
  assert.notEqual(buildBody(parse("/bus/routes/M1"), trips).body.trips.length, 0);
});
