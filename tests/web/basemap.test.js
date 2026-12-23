import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { LABEL_FONT, TILES, TILES_CREDIT, baseStyle, insertBelowLabels } from "../../web/lib/basemap.js";
import { THEMES } from "../../web/lib/theme.js";

const GLYPHS = "./glyphs/{fontstack}/{range}.pbf";

// Each colour named after its theme key, so a swapped or hard-coded colour shows.
const NAMED = Object.fromEntries(Object.keys(THEMES.light).map((k) => [k, `<${k}>`]));

const layer = (style, id) => style.layers.find((l) => l.id === id);

test("the layers run from land up to street names", () => {
  const style = baseStyle(THEMES.light, GLYPHS);
  assert.deepEqual(
    style.layers.map((l) => `${l.id}:${l.type}`),
    [
      "land:background",
      "landcover:fill",
      "landuse:fill",
      "park:fill",
      "water:fill",
      "building:fill",
      ...["service", "minor", "tertiary", "secondary", "primary", "trunk", "motorway"].map((c) => `road-${c}-casing:line`),
      ...["service", "minor", "tertiary", "secondary", "primary", "trunk", "motorway"].map((c) => `road-${c}-fill:line`),
      "rail:line",
      "place-names:symbol",
      "street-names:symbol",
    ],
  );
  assert.equal(style.version, 8);
  assert.equal(style.glyphs, GLYPHS);
  assert.deepEqual(style.sources, { openfreemap: { type: "vector", url: TILES, attribution: "" } });
  assert.equal(TILES, "https://tiles.openfreemap.org/planet");
});

test("the tiles' credit names and links their makers", () => {
  assert.equal(TILES_CREDIT.replace(/<[^>]+>/g, ""), "OpenFreeMap \u00a9 OpenMapTiles\u00a0\u00b7 OpenStreetMap");
  assert.deepEqual(
    [...TILES_CREDIT.matchAll(/href="([^"]+)"/g)].map((m) => m[1]),
    ["https://openfreemap.org", "https://www.openmaptiles.org/", "https://www.openstreetmap.org/copyright"],
  );
});

test("each layer takes its colour from the theme", () => {
  const style = baseStyle(NAMED, GLYPHS);
  const area = [
    "case",
    ["in", ["get", "class"], ["literal", ["grass", "wood", "park", "cemetery", "pitch", "playground", "garden", "recreation_ground"]]],
    "<park>",
    ["in", ["get", "class"], ["literal", ["hospital", "school", "university", "college", "kindergarten"]]],
    "<civic>",
    ["in", ["get", "class"], ["literal", ["industrial", "railway", "commercial", "retail"]]],
    "<industrial>",
    "rgba(0,0,0,0)",
  ];
  assert.deepEqual(layer(style, "land").paint, { "background-color": "<land>" });
  assert.deepEqual(layer(style, "landcover").paint, { "fill-color": area });
  assert.deepEqual(layer(style, "landuse").paint, { "fill-color": area });
  assert.deepEqual(layer(style, "park").paint, { "fill-color": "<park>" });
  assert.deepEqual(layer(style, "water").paint, { "fill-color": "<water>" });
  assert.deepEqual(layer(style, "building").paint, { "fill-color": "<building>" });
  for (const l of style.layers.filter((l) => l.id.startsWith("road-"))) {
    assert.equal(l.paint["line-color"], l.id.endsWith("-casing") ? "<roadCasing>" : "<roadFill>", l.id);
  }
  assert.equal(layer(style, "rail").paint["line-color"], "<rail>");
  for (const id of ["place-names", "street-names"]) {
    assert.deepEqual(layer(style, id).paint, { "text-color": "<mapLabel>", "text-halo-color": "<halo>", "text-halo-width": 1.5 }, id);
  }
});

test("small streets, rail and land use wait for street scale, where street names take over from place names", () => {
  const style = baseStyle(THEMES.light, GLYPHS);
  const zooms = Object.fromEntries(style.layers.map((l) => [l.id, [l.minzoom ?? null, l.maxzoom ?? null]]));
  assert.deepEqual(zooms["road-service-casing"], [14, null]);
  assert.deepEqual(zooms["road-service-fill"], [14, null]);
  assert.deepEqual(zooms["road-minor-casing"], [13, null]);
  assert.deepEqual(zooms["road-minor-fill"], [13, null]);
  for (const cls of ["tertiary", "secondary", "primary", "trunk", "motorway"]) {
    assert.deepEqual(zooms[`road-${cls}-fill`], [null, null], cls);
  }
  assert.deepEqual(zooms["building"], [14, null]);
  assert.deepEqual(zooms["landuse"], [13, null]);
  assert.deepEqual(zooms["rail"], [13, null]);
  assert.deepEqual(zooms["landcover"], [null, null]);
  assert.deepEqual(zooms["place-names"], [null, 14]);
  assert.deepEqual(zooms["street-names"], [14, null]);
  assert.deepEqual(layer(style, "place-names").filter, [
    "in",
    ["get", "class"],
    ["literal", ["city", "suburb", "quarter", "neighbourhood"]],
  ]);
});

test("dark mode changes the colours and nothing else", () => {
  const light = baseStyle(THEMES.light, GLYPHS);
  const dark = baseStyle(THEMES.dark, GLYPHS);
  assert.equal(layer(dark, "land").paint["background-color"], "#171614");
  assert.equal(layer(dark, "road-minor-fill").paint["line-color"], "#2B2925");
  const shape = (style) => JSON.stringify(style, (k, v) => (typeof v === "string" && v.startsWith("#") ? "#" : v));
  assert.equal(shape(dark), shape(light));
});

test("roads take Sketch 4's widths at zoom 11 and Sketch 3's at zoom 15", () => {
  const style = baseStyle(THEMES.light, GLYPHS);
  const widths = (id) => layer(style, id).paint["line-width"];
  assert.deepEqual(widths("road-primary-fill"), ["interpolate", ["exponential", 1.5], ["zoom"], 11, 2.4, 15, 10, 18, 30]);
  assert.deepEqual(widths("road-primary-casing"), ["interpolate", ["exponential", 1.5], ["zoom"], 11, 3.9, 15, 12, 18, 36]);
  const stops = Object.fromEntries(
    style.layers.filter((l) => l.id.startsWith("road-")).map((l) => [l.id, [l.paint["line-width"][4], l.paint["line-width"][6]]]),
  );
  assert.deepEqual(stops, {
    "road-service-casing": [2, 4.2],
    "road-minor-casing": [2.5, 7],
    "road-tertiary-casing": [2.6, 9],
    "road-secondary-casing": [3.3, 11],
    "road-primary-casing": [3.9, 12],
    "road-trunk-casing": [4.5, 13],
    "road-motorway-casing": [5, 13],
    "road-service-fill": [0.5, 2.2],
    "road-minor-fill": [1, 5],
    "road-tertiary-fill": [1.1, 7],
    "road-secondary-fill": [1.8, 9],
    "road-primary-fill": [2.4, 10],
    "road-trunk-fill": [3, 11],
    "road-motorway-fill": [3.5, 11],
  });
});

test("tunnels are left off and each road layer holds one class", () => {
  const style = baseStyle(THEMES.light, GLYPHS);
  assert.deepEqual(layer(style, "road-minor-casing").filter, [
    "all",
    ["==", ["get", "class"], "minor"],
    ["!=", ["get", "brunnel"], "tunnel"],
  ]);
  assert.deepEqual(layer(style, "rail").filter, ["all", ["==", ["get", "class"], "rail"], ["!=", ["get", "brunnel"], "tunnel"]]);
  assert.deepEqual(layer(style, "water").filter, ["!=", ["get", "brunnel"], "tunnel"]);
  // transportation_name has no brunnel; paths (corridors, footways) are left off by class.
  assert.deepEqual(layer(style, "street-names").filter, [
    "in",
    ["get", "class"],
    ["literal", ["service", "minor", "tertiary", "secondary", "primary", "trunk", "motorway"]],
  ]);
});

test("overlays go above the roads and below the names, leaving the base style alone", () => {
  const base = baseStyle(THEMES.light, GLYPHS);
  const before = JSON.stringify(base);
  const source = { type: "geojson", data: "https://example.test/network.geojson" };
  const lines = [{ id: "web", type: "line", source: "network" }, { id: "lines", type: "line", source: "network" }];
  const style = insertBelowLabels(base, { network: source }, lines);
  assert.deepEqual(
    style.layers.map((l) => l.id).slice(-5),
    ["rail", "web", "lines", "place-names", "street-names"],
  );
  assert.equal(style.layers.length, base.layers.length + 2);
  assert.deepEqual(style.sources, { openfreemap: { type: "vector", url: TILES, attribution: "" }, network: source });
  assert.equal(style.glyphs, GLYPHS);
  assert.equal(JSON.stringify(base), before);
});

test("an overlay can't replace a source already in the style", () => {
  const base = baseStyle(THEMES.light, GLYPHS);
  assert.throws(() => insertBelowLabels(base, { openfreemap: { type: "geojson", data: "x" } }, []), /source "openfreemap" is already in the style/);
});

test("names use a font the page has glyphs for", () => {
  const style = baseStyle(THEMES.light, GLYPHS);
  assert.deepEqual(layer(style, "street-names").layout["text-font"], LABEL_FONT);
  assert.deepEqual(layer(style, "place-names").layout["text-font"], LABEL_FONT);
  for (const font of LABEL_FONT) {
    assert.ok(existsSync(new URL(`../../web/glyphs/${font}/0-255.pbf`, import.meta.url)), font);
  }
});
