import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { NETWORK_SOURCE, casingColor, networkLayers, networkSource, over } from "../../web/network.js";
import { THEMES } from "../../web/theme.js";

const ROUTES = JSON.parse(
  readFileSync(new URL("../fixtures/detours-routes/20261213T144844Z.json", import.meta.url), "utf8"),
);

const BUS_FEED = ["==", ["slice", ["get", "key"], 0, 4], "bus-"];

test("in light mode only G1, the one light line, is cased in its text colour", () => {
  assert.deepEqual(casingColor(THEMES.light, ROUTES), ["match", ["get", "key"], "bus-G1", "#1A1818", "#F3EEE3"]);
});

test("in dark mode every line is cased in the land colour", () => {
  assert.equal(casingColor(THEMES.dark, ROUTES), "#171614");
});

test("a light text colour counts only on a coloured line of the bus feed, and only when it is a colour", () => {
  const g1 = ROUTES.find((r) => r.key === "bus-G1");
  const others = ROUTES.filter((r) => r.key !== "bus-G1");
  const cases = [
    { ...g1, mode: "bus" },
    { ...g1, feed: "rail", key: "rail-G1" },
    { ...g1, text_color: "#ffffff" },
    { ...g1, text_color: "1A1818" },
    { ...g1, text_color: null },
  ];
  for (const changed of cases) {
    assert.equal(casingColor(THEMES.light, [...others, changed]), "#F3EEE3", JSON.stringify(changed));
  }
});

test("the web, the casings, then the coloured lines, from the bus feed only", () => {
  const layers = networkLayers(THEMES.light, ROUTES);
  const coloured = ["all", BUS_FEED, ["in", ["get", "mode"], ["literal", ["metro", "trolley"]]], ["has", "color"]];
  assert.deepEqual(layers, [
    {
      id: "network-web",
      type: "line",
      source: "network",
      filter: ["all", BUS_FEED, ["in", ["get", "mode"], ["literal", ["bus", "trackless"]]]],
      layout: { "line-join": "round" },
      paint: {
        "line-color": "#BFB9AC",
        "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.5, 15, 3, 18, 5],
      },
    },
    {
      id: "network-casing",
      type: "line",
      source: "network",
      filter: coloured,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ["match", ["get", "key"], "bus-G1", "#1A1818", "#F3EEE3"],
        "line-width": ["interpolate", ["linear"], ["zoom"], 11, 5.8, 15, 7.5, 18, 10],
      },
    },
    {
      id: "network-lines",
      type: "line",
      source: "network",
      filter: coloured,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": ["get", "color"],
        "line-width": ["interpolate", ["linear"], ["zoom"], 11, 3.4, 15, 4.5, 18, 7],
      },
    },
  ]);
});

test("dark mode changes only the web's colour and the casings", () => {
  const light = networkLayers(THEMES.light, ROUTES);
  const dark = networkLayers(THEMES.dark, ROUTES);
  assert.equal(dark[0].paint["line-color"], "#474540");
  assert.equal(dark[1].paint["line-color"], "#171614");
  const strip = (layers) => layers.map((l) => ({ ...l, paint: { ...l.paint, "line-color": null } }));
  assert.deepEqual(strip(dark), strip(light));
});

test("over lays a translucent colour on an opaque one, channel by channel", () => {
  // 0.3 * (70, 60, 45) + 0.7 * (243, 238, 227) = (191.1, 184.6, 172.4)
  assert.equal(over("rgba(70,60,45,0.3)", "#F3EEE3"), "#BFB9AC");
  // 0.22 * (240, 234, 222) + 0.78 * (23, 22, 20) = (70.74, 68.64, 64.44)
  assert.equal(over("rgba(240,234,222,0.22)", "#171614"), "#474540");
  assert.equal(over("rgba(255,0,10,1)", "#000000"), "#FF000A");
  assert.equal(over("rgba(255,0,10,0)", "#0A0B0C"), "#0A0B0C");
  assert.equal(over("rgba(0,0,0,0.5)", "#ffffff"), "#808080");
});

test("over refuses colours it can't read", () => {
  assert.throws(() => over("#463C2D", "#F3EEE3"), /can't lay #463C2D over #F3EEE3/);
  assert.throws(() => over("rgba(70, 60, 45, 0.3)", "#F3EEE3"), /can't lay/);
  assert.throws(() => over("rgba(70,60,45,0.3)", "F3EEE3"), /can't lay/);
});

test("the source reads network.geojson from the given URL", () => {
  assert.equal(NETWORK_SOURCE, "network");
  assert.deepEqual(networkSource("https://phldetours.fyi/data/network.geojson"), {
    network: { type: "geojson", data: "https://phldetours.fyi/data/network.geojson" },
  });
});
