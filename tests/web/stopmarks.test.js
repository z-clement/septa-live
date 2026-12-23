import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/lib/directions.js";
import { stopEntries } from "../../web/lib/stop.js";
import { STOP_MARKS_LAYER, STOP_MARKS_SOURCE, parseStopMarkId, routeStopIds, stopMarkId, stopMarkLayers, stopMarks } from "../../web/lib/stopmarks.js";
import { THEMES } from "../../web/lib/theme.js";

const fixture = (path) => JSON.parse(readFileSync(new URL(`../fixtures/${path}`, import.meta.url), "utf8"));
const ENTRIES = stopEntries(fixture("detours-stops/20261214T143904Z.geojson"));
const R56 = routeDirections(fixture("detours-route-bus-56/20261214T143904Z.json"));

test("every stop with a position is marked where it is, by its id", () => {
  const { type, features } = stopMarks(ENTRIES);
  assert.equal(type, "FeatureCollection");
  assert.equal(features.length, ENTRIES.size);
  assert.deepEqual(
    features.find((f) => f.properties.stop_id === "16102"),
    { type: "Feature", geometry: { type: "Point", coordinates: ENTRIES.get("16102").position }, properties: { stop_id: "16102" } },
  );
  const [lon, lat] = ENTRIES.get("16102").position;
  assert.ok(lon < -75 && lat > 39.9);
  const unplaced = new Map([["1", { stop_id: "1", position: null }], ["2", { stop_id: "2", position: [-75.16, 39.95] }]]);
  assert.deepEqual(stopMarks(unplaced).features.map((f) => f.properties.stop_id), ["2"]);
});

test("a route's view marks its own stops, in the direction on view once one is picked", () => {
  const ids = (id) => R56.find((d) => d.direction_id === id).stops.map((s) => s.stop_id);
  assert.deepEqual([ids(0).length, ids(1).length], [80, 85]);
  assert.deepEqual(routeStopIds(R56, 0), new Set(ids(0)));
  assert.deepEqual(routeStopIds(R56, null), new Set([...ids(0), ...ids(1)]));
  assert.deepEqual(routeStopIds(null, null), new Set());
  assert.deepEqual(routeStopIds([{ direction_id: 0, stops: null }], null), new Set());
  const marked = stopMarks(ENTRIES, routeStopIds(R56, 1)).features.map((f) => f.properties.stop_id);
  assert.deepEqual(new Set(marked), new Set(ids(1)));
  assert.deepEqual(stopMarks(ENTRIES, new Set()).features, []);
});

test("a stop's mark is the theme's square, and its id reads back", () => {
  assert.deepEqual(parseStopMarkId(stopMarkId(THEMES.light)), { kind: "stopmark", fill: "#FFFFFF", edge: "#3A342C" });
  assert.deepEqual(parseStopMarkId(stopMarkId(THEMES.dark)), { kind: "stopmark", fill: "#171614", edge: "#D8D2C6" });
  for (const id of ["stopmark", "stopmark|#FFFFFF", "waystop|#FFFFFF|#3A342C", "stopmark|a|b|c"]) assert.equal(parseStopMarkId(id), null, id);
});

test("the marks show from zoom 15, growing a little, and leave the street names alone", () => {
  assert.deepEqual(stopMarkLayers(THEMES.light), [
    {
      id: STOP_MARKS_LAYER,
      type: "symbol",
      source: STOP_MARKS_SOURCE,
      minzoom: 15,
      layout: {
        "icon-image": "stopmark|#FFFFFF|#3A342C",
        "icon-size": ["interpolate", ["linear"], ["zoom"], 15, 0.85, 16, 1],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
      },
    },
  ]);
});
