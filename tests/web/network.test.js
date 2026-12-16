import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  NETWORK_SOURCE,
  casingColor,
  fade,
  faintColor,
  lineCasing,
  networkLayers,
  networkSource,
  over,
} from "../../web/lib/network.js";
import { THEMES } from "../../web/lib/theme.js";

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

test("a light line is cased in its text colour in light mode only; any other in the land colour", () => {
  assert.equal(lineCasing(THEMES.light, "#1A1818"), "#1A1818");
  assert.equal(lineCasing(THEMES.dark, "#1A1818"), "#171614");
  assert.equal(lineCasing(THEMES.light, "#FFFFFF"), "#F3EEE3");
  assert.equal(lineCasing(THEMES.light, "#ffffff"), "#F3EEE3");
  assert.equal(lineCasing(THEMES.light, "1A1818"), "#F3EEE3");
  assert.equal(lineCasing(THEMES.light, null), "#F3EEE3");
});

test("a route listed twice is cased in the land colour, since a match can't repeat a key", () => {
  const g1 = ROUTES.find((r) => r.key === "bus-G1");
  assert.equal(casingColor(THEMES.light, [...ROUTES, g1]), "#F3EEE3");
});

test("with a route on view, only the other metro and trolley lines are drawn, faint and uncased", () => {
  const layers = networkLayers(THEMES.light, ROUTES, { except: "bus-47", web: false });
  assert.deepEqual(layers, [
    {
      id: "network-faint",
      type: "line",
      source: "network",
      filter: [
        "all",
        BUS_FEED,
        ["in", ["get", "mode"], ["literal", ["metro", "trolley"]]],
        ["has", "color"],
        ["!=", ["get", "key"], "bus-47"],
      ],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": faintColor(THEMES.light, ROUTES),
        "line-width": ["interpolate", ["linear"], ["zoom"], 11, 2, 15, 3, 18, 4],
      },
    },
  ]);
  assert.deepEqual(networkLayers(THEMES.light, ROUTES, { except: "bus-G1", web: false })[0].filter.at(-1), ["!=", ["get", "key"], "bus-G1"]);
});

test("behind a stop's routes, the bus web and every metro and trolley line are drawn faint and uncased", () => {
  const faintWeb = (t) => networkLayers(t, ROUTES, { except: null, web: true });
  // 0.35 * BF + 0.65 * F3 = 224.8 for the light web's red channel.
  assert.deepEqual(faintWeb(THEMES.light), [
    {
      id: "network-web-faint",
      type: "line",
      source: "network",
      filter: ["all", BUS_FEED, ["in", ["get", "mode"], ["literal", ["bus", "trackless"]]]],
      layout: { "line-join": "round" },
      paint: { "line-color": "#E1DBD0", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.5, 15, 3, 18, 5] },
    },
    {
      id: "network-faint",
      type: "line",
      source: "network",
      filter: ["all", BUS_FEED, ["in", ["get", "mode"], ["literal", ["metro", "trolley"]]], ["has", "color"]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": faintColor(THEMES.light, ROUTES),
        "line-width": ["interpolate", ["linear"], ["zoom"], 11, 2, 15, 3, 18, 4],
      },
    },
  ]);
  // The dark web is #474540 over the land; 0.35 * 47 + 0.65 * 17 = 39.8 for its red channel.
  assert.equal(faintWeb(THEMES.dark)[0].paint["line-color"], "#282623");
});

test("each real metro and trolley line fades to 35% over the land, in either theme", () => {
  // 0.35 * F2 + 0.65 * F3 = 242.65 for B1's red channel in light mode.
  const light = [
    ["bus-B1", "#F3BD94"], ["bus-B2", "#F3BD94"], ["bus-B3", "#F3BD94"], ["bus-L1", "#9ED0DE"], ["bus-M1", "#BFA7CB"],
    ["bus-D1", "#EBABB9"], ["bus-D2", "#EBABB9"], ["bus-G1", "#F7E694"],
    ["bus-T1", "#BDCF97"], ["bus-T2", "#BDCF97"], ["bus-T3", "#BDCF97"], ["bus-T4", "#BDCF97"], ["bus-T5", "#BDCF97"],
  ];
  const dark = [
    ["bus-B1", "#64300D"], ["bus-B2", "#64300D"], ["bus-B3", "#64300D"], ["bus-L1", "#0F4358"], ["bus-M1", "#301B45"],
    ["bus-D1", "#5C1E32"], ["bus-D2", "#5C1E32"], ["bus-G1", "#685A0D"],
    ["bus-T1", "#2E4311"], ["bus-T2", "#2E4311"], ["bus-T3", "#2E4311"], ["bus-T4", "#2E4311"], ["bus-T5", "#2E4311"],
  ];
  assert.deepEqual(faintColor(THEMES.light, ROUTES), ["match", ["get", "key"], ...light.flat(), "#BFB9AC"]);
  assert.deepEqual(faintColor(THEMES.dark, ROUTES), ["match", ["get", "key"], ...dark.flat(), "#474540"]);
});

test("a line whose colour can't be read, or listed twice, takes the web's colour", () => {
  const coloured = ROUTES.filter((r) => r.feed === "bus" && ["metro", "trolley"].includes(r.mode));
  const g1 = coloured.find((r) => r.key === "bus-G1");
  const others = coloured.filter((r) => r.key !== "bus-G1");
  // A match's labels: every other item between its input and its fallback.
  const keys = (routes) => faintColor(THEMES.light, routes).slice(2, -1).filter((_, i) => i % 2 === 0);
  const otherKeys = others.map((r) => r.key);
  assert.deepEqual(keys([...others, g1]), [...otherKeys, "bus-G1"]);
  assert.deepEqual(keys([...others, { ...g1, color: "FFD700" }]), otherKeys);
  assert.deepEqual(keys([...others, g1, g1]), otherKeys);
  assert.deepEqual(keys([...others, { ...g1, mode: "bus" }]), otherKeys);
  assert.deepEqual(keys([...others, { ...g1, feed: "rail", key: "rail-G1" }]), otherKeys);
  assert.equal(faintColor(THEMES.light, []), "#BFB9AC");
});

test("fade lays a colour at the given strength over the land", () => {
  // 0.5 * (EF, 33, 40) + 0.5 * (F3, EE, E3) = (241, 144.5, 145.5)
  assert.equal(fade("#EF3340", 0.5, "#F3EEE3"), "#F19192");
  assert.equal(fade("#ef3340", 1, "#F3EEE3"), "#EF3340");
  assert.equal(fade("#EF3340", 0, "#171614"), "#171614");
  assert.throws(() => fade("EF3340", 0.5, "#F3EEE3"), /can't fade EF3340/);
  assert.throws(() => fade(null, 0.5, "#F3EEE3"), /can't fade/);
});

test("the source reads network.geojson from the given URL", () => {
  assert.equal(NETWORK_SOURCE, "network");
  assert.deepEqual(networkSource("https://phldetours.fyi/data/network.geojson"), {
    network: { type: "geojson", data: "https://phldetours.fyi/data/network.geojson" },
  });
});
