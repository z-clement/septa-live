import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  ROUTE_SOURCE,
  checkRouteDetail,
  directionParam,
  hasMapView,
  routeBounds,
  routeLayers,
  routeLines,
  routeParam,
  withDirection,
  withRoute,
} from "../../web/lib/route.js";
import { SchemaError } from "../../web/lib/status.js";
import { THEMES } from "../../web/lib/theme.js";

const ROUTES = JSON.parse(
  readFileSync(new URL("../fixtures/detours-routes/20261214T034112Z.json", import.meta.url), "utf8"),
);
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

test("the route on view is read from the address's query", () => {
  assert.equal(routeParam("?route=bus-47"), "bus-47");
  assert.equal(routeParam("?x=1&route=bus-D1_BUS"), "bus-D1_BUS");
  assert.equal(routeParam(""), null);
  assert.equal(routeParam("?route="), null);
  assert.equal(routeParam("?routes=bus-47"), null);
});

test("setting the route keeps the address's other parameters, and clearing it leaves no stray ?", () => {
  assert.equal(withRoute("", "bus-47"), "?route=bus-47");
  assert.equal(withRoute("?route=bus-47", "bus-G1"), "?route=bus-G1");
  assert.equal(withRoute("?x=1&route=bus-47", null), "?x=1");
  assert.equal(withRoute("?route=bus-47", null), "");
  assert.equal(withRoute("", null), "");
  assert.equal(routeParam(withRoute("", "bus-L1_OWL")), "bus-L1_OWL");
});

test("the direction on view is read from the address's query, as a whole number", () => {
  assert.equal(directionParam("?route=bus-47&dir=0"), 0);
  assert.equal(directionParam("?route=bus-47&dir=1"), 1);
  assert.equal(directionParam("?route=bus-47"), null);
  assert.equal(directionParam("?dir="), null);
  assert.equal(directionParam("?dir=-1"), null);
  assert.equal(directionParam("?dir=1.5"), null);
  assert.equal(directionParam("?dir=north"), null);
});

test("a map view in the address is one MapLibre would open at", () => {
  assert.equal(hasMapView("#15.2/40.0085/-75.0838"), true);
  assert.equal(hasMapView("#11/40/-75"), true);
  assert.equal(hasMapView("#0/0/0"), true);
  for (const hash of ["", "#", "#15.2", "#15.2/40.0085", "#15.2//-75.0838", "#15.2/north/-75.0838", "#15.2/40.0085/-75.0838/", "#23/40.0085/-75.0838", "#-1/40.0085/-75.0838", "#15.2/90.5/-75.0838"]) {
    assert.equal(hasMapView(hash), false, hash);
  }
});

test("setting the direction keeps the route, and changing or clearing the route drops the direction", () => {
  assert.equal(withDirection("?route=bus-47", 1), "?route=bus-47&dir=1");
  assert.equal(withDirection("?route=bus-47&dir=1", 0), "?route=bus-47&dir=0");
  assert.equal(withDirection("?route=bus-47&dir=1", null), "?route=bus-47");
  assert.equal(withRoute("?route=bus-47&dir=1", "bus-G1"), "?route=bus-G1");
  assert.equal(withRoute("?x=1&route=bus-47&dir=0", null), "?x=1");
  assert.equal(directionParam(withDirection(withRoute("", "bus-47"), 0)), 0);
});

test("a real route's bounds are read as fitBounds takes them; a shuttle has none", () => {
  const entry = (key) => ROUTES.find((r) => r.key === key);
  assert.deepEqual(routeBounds(entry("bus-47")), [[-75.16149, 39.91279], [-75.12768, 40.04627]]);
  assert.deepEqual(routeBounds(entry("bus-G1")), [[-75.24518, 39.9647], [-75.09918, 39.98436]]);
  assert.equal(routeBounds(entry("bus-D1_BUS")), null);
});

test("bounds that can't be read are none", () => {
  const ok = [[-75.16, 39.91], [-75.12, 40.04]];
  assert.deepEqual(routeBounds({ bounds: ok }), ok);
  for (const bounds of [
    undefined,
    [ok[0]],
    [...ok, ok[0]],
    [ok[0], [-75.12, "40.04"]],
    [[-75.16, 39.91], null],
    [[-75.12, 39.91], [-75.16, 40.04]],
    [[-75.16, 40.04], [-75.12, 39.91]],
  ]) {
    assert.equal(routeBounds({ bounds }), null, JSON.stringify(bounds));
  }
  assert.equal(routeBounds(null), null);
});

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

test("with a direction on view, the other goes under it, uncased and paler, its rare pieces as before", () => {
  const route = { key: "bus-47", label: "47", color: "#EF3340", text_color: "#FFFFFF", faded: false };
  const round = { "line-cap": "round", "line-join": "round" };
  const onView = ["==", ["get", "direction_id"], 1];
  const other = ["!", onView];
  const usual = ["!", ["get", "rare"]];
  const rareWidth = ["interpolate", ["linear"], ["zoom"], 11, 1.5, 15, 2.5, 18, 4];
  const lineWidth = ["interpolate", ["linear"], ["zoom"], 11, 3.4, 15, 4.5, 18, 7];
  assert.deepEqual(routeLayers(THEMES.light, route, 1), [
    {
      id: "route-other-rare",
      type: "line",
      source: "route",
      filter: ["all", other, ["get", "rare"]],
      layout: round,
      paint: { "line-color": "#F19192", "line-width": rareWidth },
    },
    {
      id: "route-other-line",
      type: "line",
      source: "route",
      filter: ["all", other, usual],
      layout: round,
      paint: { "line-color": "#F17E81", "line-width": lineWidth },
    },
    {
      id: "route-rare",
      type: "line",
      source: "route",
      filter: ["all", onView, ["get", "rare"]],
      layout: round,
      paint: { "line-color": "#F19192", "line-width": rareWidth },
    },
    {
      id: "route-casing",
      type: "line",
      source: "route",
      filter: ["all", onView, usual],
      layout: round,
      paint: { "line-color": "#F3EEE3", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 5.8, 15, 7.5, 18, 10] },
    },
    {
      id: "route-line",
      type: "line",
      source: "route",
      filter: ["all", onView, usual],
      layout: round,
      paint: { "line-color": "#EF3340", "line-width": lineWidth },
    },
  ]);
  // direction_id 0 is a direction like any other, not "none".
  assert.deepEqual(routeLayers(THEMES.light, route, 0)[1].filter, ["all", ["!", ["==", ["get", "direction_id"], 0]], usual]);
  assert.deepEqual(routeLayers(THEMES.light, route, null), routeLayers(THEMES.light, route));
});

test("from street scale a skipped piece is dashed and faded under the rest, its solid line hidden", () => {
  const route = { key: "bus-23", label: "23", color: "#EF3340", text_color: "#FFFFFF", faded: false };
  const skipped = ["==", ["get", "skipped"], true];
  const solidUntil = ["step", ["zoom"], 1, 13.5, ["case", skipped, 0, 1]];
  const lineWidth = ["interpolate", ["linear"], ["zoom"], 11, 3.4, 15, 4.5, 18, 7];
  assert.deepEqual(routeLayers(THEMES.light, route, 1, 13.5), [
    {
      id: "route-skipped",
      type: "line",
      source: "route",
      minzoom: 13.5,
      filter: skipped,
      layout: { "line-join": "round" },
      paint: { "line-color": "#F17E81", "line-width": lineWidth, "line-dasharray": [1.5, 1.2] },
    },
    ...routeLayers(THEMES.light, route, 1).map((layer) => ({ ...layer, paint: { ...layer.paint, "line-opacity": solidUntil } })),
  ]);
});

test("the other direction fades over the dark land in dark mode", () => {
  const g1 = { key: "bus-G1", label: "G1", color: "#FFD700", text_color: "#1A1818", faded: false };
  // #FFD700 at 0.6 over #171614: 0.6*255+0.4*23, 0.6*215+0.4*22, 0.6*0+0.4*20.
  assert.equal(routeLayers(THEMES.dark, g1, 0)[1].paint["line-color"], "#A28A08");
});

test("a light route is cased in its text colour in light mode; in dark mode every route is cased in cream, its rare pieces faded over the dark land", () => {
  const g1 = { key: "bus-G1", label: "G1", color: "#FFD700", text_color: "#1A1818", faded: false };
  const colours = (layers) => layers.map((l) => l.paint["line-color"]);
  assert.deepEqual(colours(routeLayers(THEMES.light, g1)), ["#F9E372", "#1A1818", "#FFD700"]);
  assert.deepEqual(colours(routeLayers(THEMES.dark, g1)), ["#8B770A", "#E9E3D8", "#FFD700"]);
  const r47 = { key: "bus-47", label: "47", color: "#EF3340", text_color: "#FFFFFF", faded: false };
  assert.deepEqual(colours(routeLayers(THEMES.dark, r47)), ["#83252A", "#E9E3D8", "#EF3340"]);
});

test("a route without a colour is drawn in the grey of a vehicle with no trip", () => {
  const route = { key: "bus-47", label: "47", color: null, text_color: null, faded: false };
  const colours = routeLayers(THEMES.light, route).map((l) => l.paint["line-color"]);
  assert.deepEqual(colours, ["#CCC8C0", "#F3EEE3", "#A5A29C"]);
});
