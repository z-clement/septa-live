import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { LABEL_FONT, TILES, baseStyle } from "../../web/basemap.js";
import { THEMES } from "../../web/theme.js";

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
      "street-names:symbol",
    ],
  );
  assert.equal(style.version, 8);
  assert.equal(style.glyphs, GLYPHS);
  assert.deepEqual(style.sources, { openfreemap: { type: "vector", url: TILES } });
  assert.equal(TILES, "https://tiles.openfreemap.org/planet");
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
  assert.deepEqual(layer(style, "street-names").paint, {
    "text-color": "<mapLabel>",
    "text-halo-color": "<halo>",
    "text-halo-width": 1.5,
  });
});

test("dark mode changes the colours and nothing else", () => {
  const light = baseStyle(THEMES.light, GLYPHS);
  const dark = baseStyle(THEMES.dark, GLYPHS);
  assert.equal(layer(dark, "land").paint["background-color"], "#171614");
  assert.equal(layer(dark, "road-minor-fill").paint["line-color"], "#2B2925");
  const shape = (style) => JSON.stringify(style, (k, v) => (typeof v === "string" && v.startsWith("#") ? "#" : v));
  assert.equal(shape(dark), shape(light));
});

test("roads keep Sketch 3's widths at zoom 15, cased 1 px each side", () => {
  const style = baseStyle(THEMES.light, GLYPHS);
  const widths = (id) => layer(style, id).paint["line-width"];
  assert.deepEqual(widths("road-primary-fill"), ["interpolate", ["exponential", 1.5], ["zoom"], 10, 2, 15, 10, 18, 30]);
  assert.deepEqual(widths("road-primary-casing"), ["interpolate", ["exponential", 1.5], ["zoom"], 10, 2.4, 15, 12, 18, 36]);
  const at15 = Object.fromEntries(
    style.layers.filter((l) => l.id.endsWith("-fill") && l.id.startsWith("road-")).map((l) => [l.id, l.paint["line-width"][6]]),
  );
  assert.deepEqual(at15, {
    "road-service-fill": 2.2,
    "road-minor-fill": 5,
    "road-tertiary-fill": 7,
    "road-secondary-fill": 9,
    "road-primary-fill": 10,
    "road-trunk-fill": 11,
    "road-motorway-fill": 11,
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

test("street names use a font the page has glyphs for", () => {
  const style = baseStyle(THEMES.light, GLYPHS);
  assert.deepEqual(layer(style, "street-names").layout["text-font"], LABEL_FONT);
  for (const font of LABEL_FONT) {
    assert.ok(existsSync(new URL(`../../web/glyphs/${font}/0-255.pbf`, import.meta.url)), font);
  }
});
