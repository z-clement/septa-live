import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/lib/directions.js";
import {
  allInView,
  centredOn,
  directionsNear,
  distanceLabel,
  metresBetween,
  nearbyFrame,
  nearbyPlateLayers,
  nearbyRoutes,
  nearestStop,
  parsePlateId,
  PLATE_LEADER,
  PLATE_LEADER_LONG,
  plateBox,
  plateId,
  plateSide,
  plateSize,
  riderCollection,
  riderLayers,
  savedFirst,
  spreadPlates,
} from "../../web/lib/nearby.js";
import { THEMES } from "../../web/lib/theme.js";
import { stopEntries } from "../../web/lib/stop.js";

const fixture = (path) => new URL(`../fixtures/${path}`, import.meta.url);
const ROUTES = JSON.parse(readFileSync(fixture("detours-routes/20261214T143904Z.json"), "utf8"));
const ENTRIES = stopEntries(JSON.parse(readFileSync(fixture("detours-stops/20261214T143904Z.geojson"), "utf8")));

const ERIE_AND_BROAD = [-75.151, 40.0095];

test("metresBetween measures a block in Philadelphia", () => {
  // City Hall to Broad & Spring Garden, checked with an independent haversine.
  assert.equal(Math.round(metresBetween([-75.1636, 39.9526], [-75.1608, 39.9625])), 1126);
  assert.equal(metresBetween([-75.15, 40.0], [-75.15, 40.0]), 0);
});

// Eight pixels a character stands in for the badges' font.
const measure = (text) => text.length * 8;

test("plateSize fits each badge's label, never under 22 px, and the +N; plateBox puts the plate at its leader's end", () => {
  assert.deepEqual(plateSize(["47"], 0, measure), { widths: [26], moreWidth: 0, w: 32, h: 24 });
  assert.deepEqual(plateSize(["B1 OWL", "2"], 3, measure), { widths: [58, 22], moreWidth: 23, w: 112, h: 24 });
  const size = { w: 32, h: 24 };
  assert.deepEqual(
    ["ne", "nw", "se", "sw"].map((side) => plateBox({ x: 150, y: 300 }, side, PLATE_LEADER, size)),
    [
      { x0: 170, y0: 256, x1: 202, y1: 280 },
      { x0: 98, y0: 256, x1: 130, y1: 280 },
      { x0: 170, y0: 320, x1: 202, y1: 344 },
      { x0: 98, y0: 320, x1: 130, y1: 344 },
    ],
  );
  assert.deepEqual(plateBox({ x: 150, y: 300 }, "nw", PLATE_LEADER_LONG, size), { x0: 70, y0: 228, x1: 102, y1: 252 });
});

test("spreadPlates turns a plate that would land on one placed before it, then takes the side that overlaps least", () => {
  const rider = { x: 195, y: 260 };
  const size = { w: 32, h: 24 };
  // Two stops south-west of the rider, 10 px apart: the second turns east.
  const corner = [
    { stop_id: "21260", point: { x: 150, y: 300 }, size },
    { stop_id: "21261", point: { x: 140, y: 305 }, size },
  ];
  const short = (side) => ({ side, reach: PLATE_LEADER });
  const long = (side) => ({ side, reach: PLATE_LEADER_LONG });
  assert.deepEqual([...spreadPlates(corner, rider)], [["21260", short("sw")], ["21261", short("se")]]);
  // Stops at one spot: the short north-east covers the rider's mark, so the fourth goes out on the long leader,
  // away from the rider, and the next two take the long sides still clear. From the seventh none is clear: each takes
  // what overlaps least (the long north-east clips the rider's mark's corner, the short one more of it), the first
  // tried on a tie.
  const crowd = ["a", "b", "c", "d", "e", "f", "g", "h", "i"].map((stop_id) => ({ stop_id, point: { x: 150, y: 300 }, size }));
  assert.deepEqual(
    [...spreadPlates(crowd, rider)],
    [
      ["a", short("sw")],
      ["b", short("se")],
      ["c", short("nw")],
      ["d", long("sw")],
      ["e", long("se")],
      ["f", long("nw")],
      ["g", long("ne")],
      ["h", short("ne")],
      ["i", short("sw")],
    ],
  );
});

test("allInView holds while every point is inside the clear area, edges included", () => {
  const size = { width: 390, height: 520 };
  const padding = { top: 110, right: 50, bottom: 70, left: 30 };
  const inside = [{ x: 30, y: 110 }, { x: 340, y: 450 }, { x: 195, y: 260 }];
  assert.deepEqual(
    [
      inside,
      [...inside, { x: 29, y: 260 }],
      [...inside, { x: 341, y: 260 }],
      [...inside, { x: 195, y: 109 }],
      [...inside, { x: 195, y: 451 }],
      [],
    ].map((points) => allInView(points, size, padding)),
    [true, false, false, false, false, true],
  );
});

test("centredOn holds within 4 px of the camera's centre, and never without a fix", () => {
  const centre = { x: 195, y: 213 };
  assert.deepEqual(
    [{ x: 195, y: 213 }, { x: 195, y: 217 }, { x: 198, y: 216 }, { x: 195, y: 230 }, null].map((r) => centredOn(r, centre)),
    [true, true, false, false, false],
  );
});

const roundedRoutes =(list) => list.map(({ key, metres }) => ({ key, metres: Math.round(metres * 10) / 10 }));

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

test("savedFirst puts the saved routes first in the order saved, each route once, and leaves out one routes.json doesn't list once", () => {
  const near = [{ key: "bus-23", metres: 11.5 }, { key: "bus-53", metres: 40.8 }, { key: "bus-B1", metres: 32.4 }];
  const saved = ["bus-888", "bus-G1", "bus-53", "bus-47"].map((id) => ({ id, name: null }));
  const keys = (routes) => savedFirst(near, saved, routes).map((r) => r.key);
  assert.deepEqual(savedFirst(near, saved, ROUTES), ["bus-G1", "bus-53", "bus-47", "bus-23", "bus-B1"].map((key) => ({ key })));
  assert.deepEqual(keys([...ROUTES, ROUTES.find((r) => r.key === "bus-47")]), ["bus-G1", "bus-53", "bus-23", "bus-B1"]);
  assert.deepEqual(keys(null), ["bus-23", "bus-53", "bus-B1"]);
  assert.deepEqual(savedFirst([], [], ROUTES), []);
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

test("nearestStop finds route 23's stop each way from 11th & Girard, and none where no stop has a position", () => {
  const directions = routeDirections(JSON.parse(readFileSync(fixture("detours-route-bus-23/20261214T143904Z.json"), "utf8")));
  const rider = [-75.1541, 39.9707];
  assert.deepEqual(
    directions.map(({ direction_id, stops }) => [direction_id, nearestStop(stops, rider).stop_id]),
    [[0, "1180"], [1, "1185"]],
  );
  assert.deepEqual([null, [], [{ stop_id: "5", name: null, position: null }]].map((stops) => nearestStop(stops, rider)), [null, null, null]);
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

test("directionsNear leaves out a direction more than 1 km farther than its route's nearest, but not a one-way pair's", () => {
  const direction = (direction_id, lon) => ({
    direction_id,
    name: null,
    destination: null,
    compass: null,
    stops: [{ stop_id: `${direction_id}`, name: null, position: [lon, 40.0] }],
  });
  const rider = [-75.15, 40.0];
  // About 51 m west; 937 m west (886 m farther, kept); 1278 m west (1227 m farther, left out).
  const listed = directionsNear([direction(0, -75.1506), direction(1, -75.161), direction(2, -75.165)], rider);
  assert.deepEqual(
    listed.map((d) => [d.direction_id, Math.round(d.stop.metres)]),
    [
      [0, 51],
      [1, 937],
    ],
  );
  // A route with every direction far, as in the fallback, keeps those close to its nearest.
  assert.deepEqual(
    directionsNear([direction(0, -75.165), direction(1, -75.17)], rider).map((d) => d.direction_id),
    [0, 1],
  );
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

test("a plate's image id carries the map's colours, its side, its badges and how many more, and reads back", () => {
  const t = THEMES.light;
  const badges = [
    { label: "56", color: "#EF3340", text_color: "#FFFFFF" },
    { label: "B1 OWL", color: "#F26100", text_color: "#FFFFFF" },
  ];
  const id = plateId(t, "sw", PLATE_LEADER_LONG, badges, 2);
  assert.equal(id, `plate|${t.stopFill}|${t.stopStroke}|${t.ink}|${t.sheet}|sw|48|2|56~#EF3340~#FFFFFF|B1 OWL~#F26100~#FFFFFF`);
  assert.deepEqual(parsePlateId(id), { kind: "plate", fill: t.stopFill, stroke: t.stopStroke, leader: t.ink, plate: t.sheet, side: "sw", reach: 48, more: 2, badges });
});

test("parsePlateId refuses another kind, an unknown side or reach, no badges, or a badge it can't colour", () => {
  const t = THEMES.light;
  const ok = plateId(t, "ne", PLATE_LEADER, [{ label: "4", color: "#1A1818", text_color: "#FFFFFF" }], 0);
  assert.notEqual(parsePlateId(ok), null);
  assert.equal(parsePlateId(ok.replace("plate|", "letterkey|")), null);
  assert.equal(parsePlateId(ok.replace("|ne|", "|up|")), null);
  assert.equal(parsePlateId(ok.replace("|20|", "|30|")), null);
  assert.equal(parsePlateId(ok.replace("|0|", "|x|")), null);
  assert.equal(parsePlateId(ok.replace("|4~#1A1818~#FFFFFF", "")), null);
  assert.equal(parsePlateId(ok.replace("#1A1818", "black")), null);
  assert.equal(parsePlateId(ok.replace("~#FFFFFF", "~#FFFFFF~#000000")), null);
});

test("a plate's leader runs away from the rider", () => {
  const rider = [-75.151, 40.0095];
  assert.deepEqual(
    [
      [-75.1505, 40.0099],
      [-75.1515, 40.0099],
      [-75.1505, 40.0091],
      [-75.1515, 40.0091],
      [-75.151, 40.0095],
    ].map((p) => plateSide(p, rider)),
    ["ne", "nw", "se", "sw", "ne"],
  );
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

test("each stop's plate is its own image, anchored at its corner on the stop, nearer stops on top, the rest faded while a route is open", () => {
  const side = (values) => ["match", ["get", "side"], "ne", values.ne, "nw", values.nw, "se", values.se, "sw", values.sw, values.ne];
  assert.deepEqual(nearbyPlateLayers(), [
    {
      id: "nearby-plates",
      type: "symbol",
      source: "nearby-plates",
      layout: {
        "icon-image": ["get", "image"],
        "icon-anchor": side({ ne: "bottom-left", nw: "bottom-right", se: "top-left", sw: "top-right" }),
        "icon-offset": side({ ne: ["literal", [-6, 6]], nw: ["literal", [6, 6]], se: ["literal", [-6, -6]], sw: ["literal", [6, -6]] }),
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
        "symbol-sort-key": ["get", "order"],
      },
      paint: { "icon-opacity": ["case", ["get", "faded"], 0.35, 1] },
    },
  ]);
});

test("distanceLabel rounds to 10 ft, then to a tenth of a mile from 1,000 ft, and never says 0", () => {
  assert.deepEqual(
    [0, 1, 11.5, 49.5, 302.9, 303.5, 482, 563, 1600, 32187].map(distanceLabel),
    ["10 ft", "10 ft", "40 ft", "160 ft", "990 ft", "0.2 mi", "0.3 mi", "0.3 mi", "1.0 mi", "20.0 mi"],
  );
});
