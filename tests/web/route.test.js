import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { ROUTE_SOURCE, checkRouteDetail, routeLayers, routeLines } from "../../web/route.js";
import { SchemaError } from "../../web/status.js";
import { THEMES } from "../../web/theme.js";

const fixture = (key) =>
  JSON.parse(readFileSync(new URL(`../fixtures/detours-route-${key}/20261214T041848Z.json`, import.meta.url), "utf8"));
const R47 = fixture("bus-47");
const G1 = fixture("bus-G1");
const D1_BUS = fixture("bus-D1_BUS");

const line = (coordinates, direction_id, rare) => ({
  type: "Feature",
  geometry: { type: "LineString", coordinates },
  properties: { direction_id, rare },
});

const piece = (direction_id, trip_count, coordinates = [[-75.14, 40.0], [-75.15, 40.01]]) => ({
  type: "Feature",
  geometry: { type: "LineString", coordinates },
  properties: { shape_id: "1", direction_id, trip_count, color: "#EF3340" },
});

const detail = (features) => ({ schema_version: 12, key: "bus-47", directions: [], shapes: { type: "FeatureCollection", features }, detours: [] });

test("the real route files are the version septa-live reads, for the route asked for", () => {
  checkRouteDetail(R47, "bus-47");
  checkRouteDetail(G1, "bus-G1");
  checkRouteDetail(D1_BUS, "bus-D1_BUS");
  assert.throws(() => checkRouteDetail(R47, "bus-G1"), { name: "Error", message: 'routes/bus-G1.json is for "bus-47"' });
});

test("a route file of another version, or not an object, is refused", () => {
  for (const version of [11, 13, "12", undefined]) {
    assert.throws(() => checkRouteDetail({ ...R47, schema_version: version }, "bus-47"), SchemaError);
  }
  for (const value of [null, [], "x"]) {
    assert.throws(() => checkRouteDetail(value, "bus-47"), { name: "SchemaError", message: "routes/bus-47.json is not an object" });
  }
});

test("route 47's one-trip southbound piece is rare; its usual lines aren't", () => {
  const [south, variant, north] = R47.shapes.features.map((f) => f.geometry.coordinates);
  assert.deepEqual(routeLines(R47), {
    type: "FeatureCollection",
    features: [line(south, 0, false), line(variant, 0, true), line(north, 1, false)],
  });
});

test("G1 has one usual line per direction, and a shuttle has none", () => {
  const [west, east] = G1.shapes.features.map((f) => f.geometry.coordinates);
  assert.deepEqual(routeLines(G1).features, [line(west, 0, false), line(east, 1, false)]);
  assert.deepEqual(routeLines(D1_BUS), { type: "FeatureCollection", features: [] });
});

test("a piece is rare under 5% of its own direction's busiest", () => {
  const lines = routeLines(detail([piece(0, 200), piece(0, 10), piece(0, 9), piece(1, 9), piece(1, 0), piece(1, 180)]));
  assert.deepEqual(
    lines.features.map((f) => [f.properties.direction_id, f.properties.rare]),
    [[0, false], [0, false], [0, true], [1, false], [1, true], [1, false]],
  );
});

test("a piece whose line, direction or trip count can't be read is left off, and doesn't set the busiest", () => {
  const bad = [
    { ...piece(0, 500), properties: { ...piece(0, 500).properties, direction_id: null } },
    { ...piece(0, 500), properties: { ...piece(0, 500).properties, direction_id: "0" } },
    { ...piece(0, 500), properties: { ...piece(0, 500).properties, trip_count: -1 } },
    { ...piece(0, 500), properties: { ...piece(0, 500).properties, trip_count: 2.5 } },
    { ...piece(0, 500), properties: undefined },
    piece(0, 500, [[-75.14, 40.0]]),
    piece(0, 500, [[-75.14, 40.0], ["-75.15", 40.01]]),
    piece(0, 500, [[-75.14, 40.0], [-75.15]]),
    piece(0, 500, [[-75.14, 40.0], [-75.15, "40.01"]]),
    piece(0, 500, [[-75.14, 40.0], { 0: -75.15, 1: 40.01 }]),
    { ...piece(0, 500), geometry: { type: "MultiLineString", coordinates: [[[-75.14, 40.0], [-75.15, 40.01]]] } },
    { ...piece(0, 500), geometry: null },
    null,
  ];
  const lines = routeLines(detail([...bad, piece(0, 20), piece(0, 1)]));
  assert.deepEqual(
    lines.features.map((f) => [f.properties.direction_id, f.properties.rare]),
    [[0, false], [0, false]],
  );
  assert.deepEqual(routeLines({ ...detail([]), shapes: null }).features, []);
});

test("rare pieces go under the usual lines, thin and faded; the usual lines in the route's colour, cased", () => {
  const route = { key: "bus-47", label: "47", color: "#EF3340", text_color: "#FFFFFF", faded: false };
  const round = { "line-cap": "round", "line-join": "round" };
  const usual = ["!", ["get", "rare"]];
  assert.equal(ROUTE_SOURCE, "route");
  assert.deepEqual(routeLayers(THEMES.light, route), [
    {
      id: "route-rare",
      type: "line",
      source: "route",
      filter: ["get", "rare"],
      layout: round,
      paint: { "line-color": "#F19192", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.5, 15, 2.5, 18, 4] },
    },
    {
      id: "route-casing",
      type: "line",
      source: "route",
      filter: usual,
      layout: round,
      paint: { "line-color": "#F3EEE3", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 5.8, 15, 7.5, 18, 10] },
    },
    {
      id: "route-line",
      type: "line",
      source: "route",
      filter: usual,
      layout: round,
      paint: { "line-color": "#EF3340", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 3.4, 15, 4.5, 18, 7] },
    },
  ]);
});

test("a light route is cased in its text colour in light mode; dark mode fades over the dark land", () => {
  const g1 = { key: "bus-G1", label: "G1", color: "#FFD700", text_color: "#1A1818", faded: false };
  const colours = (layers) => layers.map((l) => l.paint["line-color"]);
  assert.deepEqual(colours(routeLayers(THEMES.light, g1)), ["#F9E372", "#1A1818", "#FFD700"]);
  const r47 = { key: "bus-47", label: "47", color: "#EF3340", text_color: "#FFFFFF", faded: false };
  assert.deepEqual(colours(routeLayers(THEMES.dark, r47)), ["#83252A", "#171614", "#EF3340"]);
});

test("a route without a colour is drawn in the grey of a vehicle with no trip", () => {
  const route = { key: "bus-47", label: "47", color: null, text_color: null, faded: false };
  const colours = routeLayers(THEMES.light, route).map((l) => l.paint["line-color"]);
  assert.deepEqual(colours, ["#CEC9BD", "#F3EEE3", "#A9A397"]);
});
