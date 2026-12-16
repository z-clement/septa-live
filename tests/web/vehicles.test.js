import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { joinVehicles } from "../../web/lib/vehicles.js";
import { decodeVehiclePositions } from "../../worker/gtfsrt.js";

const FIXTURES = new URL("../fixtures/", import.meta.url);
const ROUTES = JSON.parse(readFileSync(new URL("detours-routes/20261213T144844Z.json", FIXTURES), "utf8"));
const { vehicles: VEHICLES } = decodeVehiclePositions(
  readFileSync(new URL("vehicle-positions/20261212T213011Z.pb", FIXTURES)),
);

const byId = (vehicles, id) => vehicles.find((v) => v.vehicle_id === id);
const without = (routes, key) => routes.filter((r) => r.key !== key);

// Route 21's vehicle 3659, and route 21's entry, from the fixtures.
const V3659 = byId(VEHICLES, "3659");
const ROUTE_21 = ROUTES.find((r) => r.key === "bus-21");

test("the real vehicles keep their order and fields, each with its route", () => {
  const joined = joinVehicles(VEHICLES, ROUTES);
  assert.deepEqual(
    joined.map(({ route, ...v }) => v),
    VEHICLES,
  );
  assert.equal(joined.filter((v) => v.route !== null).length, 506);
  assert.equal(joined.filter((v) => v.route === null).length, 400);
  assert.deepEqual(byId(joined, "2326"), {
    route_id: "G1",
    trip_id: "967429",
    direction_id: 0,
    lon: -75.21453857421875,
    lat: 39.972991943359375,
    bearing: 262.75,
    timestamp: 1797110995,
    stop_id: "30550",
    current_status: "IN_TRANSIT_TO",
    vehicle_id: "2326",
    route: { key: "bus-G1", label: "G1", color: "#FFD700", text_color: "#1A1818" },
  });
  assert.deepEqual(byId(joined, "9006").route, { key: "bus-T1", label: "T1", color: "#5A960A", text_color: "#FFFFFF" });
  assert.deepEqual(byId(joined, "8511").route, { key: "bus-66", label: "66", color: "#EF3340", text_color: "#FFFFFF" });
  assert.deepEqual(byId(joined, "3659").route, {
    key: "bus-21",
    label: ROUTE_21.short_name,
    color: ROUTE_21.color,
    text_color: ROUTE_21.text_color,
  });
  assert.deepEqual(byId(joined, "3648"), {
    route_id: null,
    trip_id: null,
    direction_id: null,
    lon: -75.23651885986328,
    lat: 39.966800689697266,
    bearing: null,
    timestamp: 1797110997,
    stop_id: null,
    current_status: null,
    vehicle_id: "3648",
    route: null,
  });
});

test("the label is the route's published short name", () => {
  const owl = { ...V3659, route_id: "L1_OWL" };
  assert.deepEqual(joinVehicles([owl], ROUTES)[0].route, {
    key: "bus-L1_OWL",
    label: "L1 OWL",
    color: "#0097D6",
    text_color: "#FFFFFF",
  });
});

test("a route routes.json doesn't list has no route", () => {
  const joined = joinVehicles(VEHICLES, without(ROUTES, "bus-21"));
  const on21 = joined.filter((v) => v.route_id === "21");
  assert.ok(on21.length > 0);
  assert.ok(on21.every((v) => v.route === null));
  assert.equal(joined.filter((v) => v.route !== null).length, 506 - on21.length);
});

test("only the bus feed's routes join, since ids are unique within a feed", () => {
  const rail21 = { ...ROUTE_21, key: "rail-21", feed: "rail" };
  assert.equal(joinVehicles([V3659], [...without(ROUTES, "bus-21"), rail21])[0].route, null);
});

test("a vehicle with a route but no trip has no route", () => {
  assert.equal(joinVehicles([{ ...V3659, trip_id: null }], ROUTES)[0].route, null);
});

test("a route listed twice has no route, even when the entries agree", () => {
  assert.equal(joinVehicles([V3659], [...ROUTES, ROUTE_21])[0].route, null);
});

test("a route with a missing or malformed label or colour has no route", () => {
  const broken = [
    { short_name: "" },
    { short_name: "   " },
    { short_name: null },
    { color: "FFD700" },
    { color: "#FFD70" },
    { color: "#FFD700 " },
    { color: "x#FFD700" },
    { color: null },
    { text_color: "#GGGGGG" },
    { text_color: undefined },
  ];
  for (const change of broken) {
    const routes = [...without(ROUTES, "bus-21"), { ...ROUTE_21, ...change }];
    assert.equal(joinVehicles([V3659], routes)[0].route, null, JSON.stringify(change));
  }
});
