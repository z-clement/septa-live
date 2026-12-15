import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/directions.js";
import {
  directionsNear,
  distanceLabel,
  metresBetween,
  nearbyFrame,
  nearbyKeyCollection,
  nearbyKeyLayers,
  nearbyRoutes,
  nearbyStops,
  riderCollection,
  riderLayers,
  signDisplay,
  tappedStop,
} from "../../web/nearby.js";
import { letterKeyId } from "../../web/stopmap.js";
import { THEMES } from "../../web/theme.js";
import { stopEntries } from "../../web/stop.js";

const fixture = (path) => new URL(`../fixtures/${path}`, import.meta.url);
const ENTRIES = stopEntries(JSON.parse(readFileSync(fixture("detours-stops/20261214T143904Z.geojson"), "utf8")));

const ERIE_AND_BROAD = [-75.151, 40.0095];
const rounded = (list) => list.map(({ stop_id, key, metres }) => ({ stop_id, key, metres: Math.round(metres * 10) / 10 }));

test("metresBetween measures a block in Philadelphia", () => {
  // City Hall to Broad & Spring Garden, checked with an independent haversine.
  assert.equal(Math.round(metresBetween([-75.1636, 39.9526], [-75.1608, 39.9625])), 1126);
  assert.equal(metresBetween([-75.15, 40.0], [-75.15, 40.0]), 0);
});

test("nearbyStops lists the nearest 8, keyed A to H, with the metro's stops (no live data) last", () => {
  // 36 stops are within 400 m of this point; distances checked with an independent haversine.
  // 32152 and 140 list only bus-B1, bus-B2 and bus-B3.
  assert.deepEqual(rounded(nearbyStops(ENTRIES, ERIE_AND_BROAD)), [
    { stop_id: "31613", key: "A", metres: 11.5 },
    { stop_id: "30285", key: "B", metres: 14.8 },
    { stop_id: "29964", key: "C", metres: 26.6 },
    { stop_id: "21261", key: "D", metres: 40.8 },
    { stop_id: "21260", key: "E", metres: 49.5 },
    { stop_id: "1188", key: "F", metres: 60.8 },
    { stop_id: "32152", key: "G", metres: 32.4 },
    { stop_id: "140", key: "H", metres: 36.4 },
  ]);
});

test("nearbyStops gives each stop its position from stops.geojson", () => {
  assert.deepEqual(
    nearbyStops(ENTRIES, ERIE_AND_BROAD).slice(0, 2).map((s) => s.position),
    [
      [-75.150954, 40.009403],
      [-75.151107, 40.009395],
    ],
  );
});

test("nearbyStops falls back to the nearest 3 when none is within 400 m", () => {
  assert.deepEqual(rounded(nearbyStops(ENTRIES, [-75.206, 40.035])), [
    { stop_id: "16017", key: "A", metres: 421.9 },
    { stop_id: "16523", key: "B", metres: 428.2 },
    { stop_id: "6841", key: "C", metres: 467.4 },
  ]);
  assert.deepEqual(rounded(nearbyStops(ENTRIES, [-75.13, 39.9])), [
    { stop_id: "31324", key: "A", metres: 1673.5 },
    { stop_id: "17360", key: "B", metres: 1691.8 },
    { stop_id: "31655", key: "C", metres: 1729.0 },
  ]);
});

test("nearbyStops lists nothing past 3 km", () => {
  // Lower Manhattan: the nearest stop is 84 km away.
  assert.deepEqual(nearbyStops(ENTRIES, [-74.006, 40.7128]), []);
});

test("nearbyStops lists fewer than 8 when fewer are near, skips stops with no position, and breaks ties by stop_id", () => {
  const entries = new Map([
    ["9", { stop_id: "9", position: [-75.1501, 40.0], routes: ["bus-23"] }],
    ["10", { stop_id: "10", position: [-75.1501, 40.0], routes: [] }],
    ["11", { stop_id: "11", position: null, routes: ["bus-23"] }],
    ["12", { stop_id: "12", position: [-75.1, 40.0], routes: ["bus-23"] }],
  ]);
  assert.deepEqual(
    nearbyStops(entries, [-75.15, 40.0]).map(({ stop_id, key }) => ({ stop_id, key })),
    [
      { stop_id: "10", key: "A" },
      { stop_id: "9", key: "B" },
    ],
  );
});

const roundedRoutes = (list) => list.map(({ key, metres }) => ({ key, metres: Math.round(metres * 10) / 10 }));

test("nearbyRoutes lists every route with a stop within 400 m, nearest first, the metro (no live data) last", () => {
  // Each route's nearest stop checked with an independent haversine over the raw stops.geojson.
  assert.deepEqual(roundedRoutes(nearbyRoutes(ENTRIES, ERIE_AND_BROAD)), [
    { key: "bus-23", metres: 11.5 },
    { key: "bus-16", metres: 14.8 },
    { key: "bus-B1_OWL", metres: 14.8 },
    { key: "bus-53", metres: 40.8 },
    { key: "bus-56", metres: 40.8 },
    { key: "bus-81", metres: 63.4 },
    { key: "bus-71", metres: 90.3 },
    { key: "bus-B1", metres: 32.4 },
    { key: "bus-B2", metres: 32.4 },
    { key: "bus-B3", metres: 32.4 },
  ]);
});

test("nearbyRoutes falls back to the nearest 3 routes when none is within 400 m, and lists nothing past 3 km", () => {
  assert.deepEqual(roundedRoutes(nearbyRoutes(ENTRIES, [-75.206, 40.035])), [
    { key: "bus-32", metres: 421.9 },
    { key: "bus-446", metres: 421.9 },
    { key: "bus-448", metres: 421.9 },
  ]);
  assert.deepEqual(roundedRoutes(nearbyRoutes(ENTRIES, [-75.13, 39.9])), [
    { key: "bus-63", metres: 1673.5 },
    { key: "bus-76", metres: 1673.5 },
    { key: "bus-7", metres: 1729.0 },
  ]);
  assert.deepEqual(nearbyRoutes(ENTRIES, [-74.006, 40.7128]), []);
});

test("nearbyRoutes takes each route's nearest stop, skips stops with no position, and breaks ties by key", () => {
  const entries = new Map([
    ["9", { stop_id: "9", position: [-75.1502, 40.0], routes: ["bus-47", "bus-23"] }],
    ["10", { stop_id: "10", position: [-75.1501, 40.0], routes: ["bus-47"] }],
    ["11", { stop_id: "11", position: null, routes: ["bus-5"] }],
    ["12", { stop_id: "12", position: [-75.1502, 40.0], routes: ["bus-12"] }],
  ]);
  assert.deepEqual(
    nearbyRoutes(entries, [-75.15, 40.0]).map(({ key }) => key),
    ["bus-47", "bus-12", "bus-23"],
  );
});

test("directionsNear gives each of a route's directions its nearest stop", () => {
  // Checked with an independent haversine over the raw route file.
  const directions = routeDirections(JSON.parse(readFileSync(fixture("detours-route-bus-56/20261214T143904Z.json"), "utf8")));
  const listed = directionsNear(directions, ERIE_AND_BROAD).map(({ stop, ...d }) => ({
    ...d,
    stop: { ...stop, metres: Math.round(stop.metres * 10) / 10 },
  }));
  assert.deepEqual(listed, [
    {
      direction_id: 0,
      name: "Westbound",
      destination: "23rd-Venango & Bakers Centre",
      compass: "west",
      stop: { stop_id: "21261", name: "Erie Av & Germantown Av", position: [-75.150671, 40.009233], metres: 40.8 },
    },
    {
      direction_id: 1,
      name: "Eastbound",
      destination: "Torresdale-Cottman",
      compass: "east",
      stop: { stop_id: "21260", name: "Erie Av & Broad St", position: [-75.151439, 40.009208], metres: 49.5 },
    },
  ]);
});

test("directionsNear has no stop for a direction it can't place, breaks ties by stop_id, and nothing for a route file it lacks", () => {
  const stop = (stop_id, lon) => ({ stop_id, name: `Stop ${stop_id}`, position: lon === null ? null : [lon, 40.0] });
  const direction = (direction_id, stops) => ({ direction_id, name: "Loop", destination: "Somewhere", compass: null, stops });
  const listed = directionsNear(
    [
      direction(3, [stop("8", -75.1502), stop("40", -75.1502), stop("2", -75.16)]),
      direction(0, null),
      direction(1, []),
      direction(2, [stop("5", null)]),
    ],
    [-75.15, 40.0],
  );
  assert.deepEqual(
    listed.map((d) => [d.direction_id, d.stop?.stop_id ?? null]),
    [[3, "40"], [0, null], [1, null], [2, null]],
  );
  assert.equal(directionsNear(null, [-75.15, 40.0]), null);
  assert.equal(directionsNear(undefined, [-75.15, 40.0]), null);
});

const near = (a, b) => Math.abs(a - b) < 1e-7;

test("riderCollection draws the accuracy disc, then the rider's point", () => {
  const { features } = riderCollection([-75.15, 40.0], 50);
  assert.deepEqual(
    features.map((f) => [f.geometry.type, f.properties.part]),
    [
      ["Polygon", "accuracy"],
      ["Point", "rider"],
    ],
  );
  assert.deepEqual(features[1].geometry.coordinates, [-75.15, 40.0]);
  const ring = features[0].geometry.coordinates[0];
  assert.equal(ring.length, 49);
  assert.deepEqual(ring[48], ring[0]);
  // 50 m due north is 0.00044966 degrees of latitude; due east, that over cos 40 degrees of longitude.
  assert.ok(near(ring[0][0], -75.15) && near(ring[0][1], 40.00044966), `north: ${ring[0]}`);
  assert.ok(near(ring[12][0], -75.15 + 0.00058699) && Math.abs(ring[12][1] - 40.0) < 1e-6, `east: ${ring[12]}`);
  assert.ok(near(ring[24][1], 39.99955034), `south: ${ring[24]}`);
});

test("riderCollection has no disc for an accuracy it can't use, and nothing without a position", () => {
  for (const accuracy of [null, 0, -5, NaN, Infinity]) {
    assert.deepEqual(riderCollection([-75.15, 40.0], accuracy).features.map((f) => f.properties.part), ["rider"]);
  }
  assert.deepEqual(riderCollection(null, 50), { type: "FeatureCollection", features: [] });
});

test("nearbyKeyCollection puts each key at its stop, A on top", () => {
  const listed = [
    { stop_id: "31613", key: "A", metres: 11.5, position: [-75.150954, 40.009403] },
    { stop_id: "30285", key: "B", metres: 14.8, position: [-75.151107, 40.009395] },
    { stop_id: "140", key: "C", metres: 36.4, position: [-75.15125, 40.009234] },
  ];
  assert.deepEqual(nearbyKeyCollection(listed), {
    type: "FeatureCollection",
    features: [
      { type: "Feature", geometry: { type: "Point", coordinates: [-75.150954, 40.009403] }, properties: { key: "A", order: 3 } },
      { type: "Feature", geometry: { type: "Point", coordinates: [-75.151107, 40.009395] }, properties: { key: "B", order: 2 } },
      { type: "Feature", geometry: { type: "Point", coordinates: [-75.15125, 40.009234] }, properties: { key: "C", order: 1 } },
    ],
  });
});

test("nearbyFrame holds the rider and every listed stop, or shows the rider at street scale", () => {
  const zooms = { streetZoom: 16.6, maxZoom: 17 };
  const listed = [
    { stop_id: "1", key: "A", metres: 30, position: [-75.1512, 40.0091] },
    { stop_id: "2", key: "B", metres: 90, position: [-75.1498, 40.0102] },
  ];
  assert.deepEqual(nearbyFrame([-75.151, 40.0095], listed, zooms), {
    bounds: [
      [-75.1512, 40.0091],
      [-75.1498, 40.0102],
    ],
    maxZoom: 17,
  });
  assert.deepEqual(nearbyFrame([-75.151, 40.0095], [listed[0]], zooms), {
    bounds: [
      [-75.1512, 40.0091],
      [-75.151, 40.0095],
    ],
    maxZoom: 17,
  });
  assert.deepEqual(nearbyFrame([-74.006, 40.7128], [], zooms), { center: [-74.006, 40.7128], zoom: 16.6 });
});

test("the rider is an ink ring around the sheet's colour, cased in the land's, over the accuracy disc", () => {
  const t = THEMES.dark;
  const rider = ["==", ["get", "part"], "rider"];
  assert.deepEqual(riderLayers(t), [
    { id: "rider-accuracy", type: "fill", source: "rider", filter: ["==", ["get", "part"], "accuracy"], paint: { "fill-color": t.youHalo } },
    { id: "rider-casing", type: "circle", source: "rider", filter: rider, paint: { "circle-radius": 10.5, "circle-color": t.halo, "circle-pitch-alignment": "map" } },
    {
      id: "rider",
      type: "circle",
      source: "rider",
      filter: rider,
      paint: { "circle-radius": 6, "circle-color": t.sheet, "circle-stroke-width": 3, "circle-stroke-color": t.ink, "circle-pitch-alignment": "map" },
    },
  ]);
});

test("each listed stop's key is its letter's image, at every zoom, A on top", () => {
  const prefix = letterKeyId(THEMES.light, "");
  assert.deepEqual(nearbyKeyLayers(prefix), [
    {
      id: "nearby-keys",
      type: "symbol",
      source: "nearby-keys",
      layout: {
        "icon-image": ["concat", prefix, ["get", "key"]],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
        "symbol-sort-key": ["get", "order"],
      },
    },
  ]);
  assert.equal(`${prefix}B`, letterKeyId(THEMES.light, "B"));
});

// A screen 100000 px to a degree, so stops 0.0001 degrees apart sit 10 px apart; y grows southward.
const project = ([lon, lat]) => ({ x: (lon + 75.152) * 100000, y: (40.011 - lat) * 100000 });
const TAPPED = [
  { stop_id: "31613", key: "A", metres: 11.5, position: [-75.151, 40.0095] }, // stop at (100, 150), key at (124, 126)
  { stop_id: "30285", key: "B", metres: 14.8, position: [-75.1509, 40.0094] }, // stop at (110, 160), key at (134, 136)
  { stop_id: "21260", key: "C", metres: 49.5, position: [-75.1505, 40.0085] }, // stop at (150, 250), key at (174, 226)
];
const geometry = { keyOffset: 24, keyHalf: 12.5, reach: 22 };

test("tappedStop picks the key under the tap, A over B where they overlap", () => {
  assert.equal(tappedStop(TAPPED, project, { x: 124, y: 126 }, geometry), "31613");
  // Inside both A's and B's keys: A is drawn on top.
  assert.equal(tappedStop(TAPPED, project, { x: 130, y: 131 }, geometry), "31613");
  // Inside B's key alone.
  assert.equal(tappedStop(TAPPED, project, { x: 145, y: 140 }, geometry), "30285");
  assert.equal(tappedStop(TAPPED, project, { x: 180, y: 220 }, geometry), "21260");
});

test("tappedStop falls back to the nearest key or stop square within reach, and only when reach allows", () => {
  // 15 px left of C's stop square, 39 px from its key.
  assert.equal(tappedStop(TAPPED, project, { x: 135, y: 250 }, geometry), "21260");
  assert.equal(tappedStop(TAPPED, project, { x: 135, y: 250 }, { ...geometry, reach: 0 }), null);
  // 20 px below B's square, 30 px below A's: B is nearer.
  assert.equal(tappedStop(TAPPED, project, { x: 110, y: 180 }, geometry), "30285");
  // Out of reach of everything.
  assert.equal(tappedStop(TAPPED, project, { x: 300, y: 400 }, geometry), null);
  assert.equal(tappedStop([], project, { x: 124, y: 126 }, geometry), null);
});

test("signDisplay keeps the next time and one after it", () => {
  const time = (value) => ({ value, unit: "min", follow: null });
  const display = { next: time("2"), later: [time("9"), time("17"), time("31")], reason: null };
  assert.deepEqual(signDisplay(display), { next: time("2"), later: [time("9")], reason: null });
  const none = { next: null, later: [], reason: { text: "No live time", quiet: true } };
  assert.deepEqual(signDisplay(none), none);
});

test("distanceLabel rounds to 10 ft, then to a tenth of a mile from 1,000 ft, and never says 0", () => {
  assert.deepEqual(
    [0, 1, 11.5, 49.5, 302.9, 303.5, 482, 563, 1600, 32187].map(distanceLabel),
    ["10 ft", "10 ft", "40 ft", "160 ft", "990 ft", "0.2 mi", "0.3 mi", "0.3 mi", "1.0 mi", "20.0 mi"],
  );
});
