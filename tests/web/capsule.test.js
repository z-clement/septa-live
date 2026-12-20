import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  CAPSULE_HEIGHT,
  agingAlpha,
  feedAge,
  capsuleId,
  capsuleSpec,
  capsuleWidth,
  dotId,
  hollowId,
  isOld,
  noseId,
  parseImageId,
  rimDistance,
  ringedId,
  takeoverSize,
  tappedVehicle,
  vehicleCollection,
  vehicleLayers,
} from "../../web/lib/capsule.js";
import { THEMES } from "../../web/lib/theme.js";
import { joinVehicles } from "../../web/lib/vehicles.js";
import { decodeVehiclePositions } from "../../worker/gtfsrt.js";

const FIXTURES = new URL("../fixtures/", import.meta.url);
const ROUTES = JSON.parse(readFileSync(new URL("detours-routes/20261213T144844Z.json", FIXTURES), "utf8"));
const { header: HEADER, vehicles: VEHICLES } = decodeVehiclePositions(
  readFileSync(new URL("vehicle-positions/20261212T213011Z.pb", FIXTURES)),
);
/** The fixture's own time, so its positions are as old as when it was taken. */
const NOW = HEADER.timestamp;

/** A stand-in for the canvas: 6 px a character. */
const measure = (label) => label.length * 6;

test("a capsule is 17 px high and fits its number, 30 px at least", () => {
  assert.equal(CAPSULE_HEIGHT, 17);
  assert.equal(capsuleWidth(0), 30);
  assert.equal(capsuleWidth(14), 30);
  assert.equal(capsuleWidth(14.2), 31);
  assert.equal(capsuleWidth(40), 56);
});

test("the rim is half the height up and down, half the width across", () => {
  for (const [bearing, distance] of [[0, 8.5], [90, 15], [180, 8.5], [270, 15], [360, 8.5]]) {
    assert.equal(rimDistance(30, 17, bearing), distance, String(bearing));
  }
  assert.equal(rimDistance(60, 17, 90), 30);
});

test("on the slant the rim is on the flat side or round an end", () => {
  // 30 x 17 at 45 degrees leaves through the round end: 6.5 cos45 + sqrt(8.5^2 - (6.5 sin45)^2) = 11.75.
  assert.equal(rimDistance(30, 17, 45), 11.5);
  assert.equal(rimDistance(30, 17, 135), 11.5);
  // 60 x 17 at 10 degrees leaves through the flat top: 8.5 / cos10 = 8.63.
  assert.equal(rimDistance(60, 17, 10), 8.5);
  // At 262.75, nearly west: 6.5 * 0.992 + sqrt(72.25 - 6.5^2 * 0.016) = 14.91.
  assert.equal(rimDistance(30, 17, 262.75), 15);
});

test("a capsule as wide as it is high is a circle, the same distance every way", () => {
  for (const bearing of [0, 30, 45, 100, 200, 333]) assert.equal(rimDistance(17, 17, bearing), 8.5, String(bearing));
  // Narrower than high has no straight part either.
  for (const bearing of [0, 90]) assert.equal(rimDistance(10, 17, bearing), 8.5, String(bearing));
});

test("image ids read back, whatever the label holds", () => {
  const capsule = { label: "L1 OWL|x%", fill: "#0097D6", ink: "#FFFFFF", edge: "#FFFFFF" };
  assert.deepEqual(parseImageId(capsuleId(capsule)), { kind: "capsule", ...capsule });
  assert.deepEqual(parseImageId(capsuleId({ ...capsule, label: "" })), { kind: "capsule", ...capsule, label: "" });
  assert.deepEqual(parseImageId(hollowId(capsule)), { kind: "hollow", ...capsule });
  const nose = { fill: "#FFD700", edge: "#E9E3D8", distance: 11.5 };
  assert.equal(noseId(nose), "nose|%23FFD700|%23E9E3D8|11.5");
  assert.deepEqual(parseImageId(noseId(nose)), { kind: "nose", ...nose, scale: 1 });
  assert.deepEqual(parseImageId(noseId({ ...nose, scale: 0.6 })), { kind: "nose", ...nose, scale: 0.6 });
});

test("any other image id is not ours", () => {
  const bad = ["", "capsule", "capsule|a|b|c", "hollow|a|b|c", "nose|a|b", "nose|a|b|0", "nose|a|b|x", "nose|a|b|3|0", "nose|a|b|3|x"];
  for (const id of [...bad, "nose|a|b|3|1|2", "pin|a|b|c|d", "capsule|%E0%A4%A|b|c|d"]) {
    assert.equal(parseImageId(id), null, id);
  }
});

test("each real vehicle becomes a point with its capsule, and a nose when it has a bearing", () => {
  const joined = joinVehicles(VEHICLES, ROUTES);
  const collection = vehicleCollection(joined, THEMES.light, measure, NOW);
  assert.equal(collection.type, "FeatureCollection");
  assert.equal(collection.features.length, 906);
  // 310 have a bearing; 3 of those positions are old.
  assert.equal(collection.features.filter((f) => f.properties.nose).length, 307);
  const g1 = collection.features.find((f) => f.properties.vehicle_id === "2326");
  assert.deepEqual(g1, {
    type: "Feature",
    geometry: { type: "Point", coordinates: [-75.21453857421875, 39.972991943359375] },
    properties: {
      vehicle_id: "2326",
      capsule: "capsule|G1|%23FFD700|%231A1818|%23FFFFFF",
      nose: "nose|%23FFD700|%23FFFFFF|15",
      rotate: 172.75,
    },
  });
  const noTrip = collection.features.find((f) => f.properties.vehicle_id === "3648");
  assert.deepEqual(noTrip.properties, { vehicle_id: "3648", capsule: "capsule||%23A5A29C|%23A5A29C|%23FFFFFF" });
  const t1 = collection.features.find((f) => f.properties.vehicle_id === "9006");
  assert.deepEqual(t1.properties, { vehicle_id: "9006", capsule: "capsule|T1|%235A960A|%23FFFFFF|%23FFFFFF" });
});

test("real old positions are hollow, in the route's colour on the sheet, or grey with no trip", () => {
  const collection = vehicleCollection(joinVehicles(VEHICLES, ROUTES), THEMES.light, measure, NOW);
  const hollow = collection.features.filter((f) => f.properties.capsule.startsWith("hollow|"));
  assert.equal(hollow.length, 16);
  const t2 = collection.features.find((f) => f.properties.vehicle_id === "9032");
  assert.deepEqual(t2.properties, { vehicle_id: "9032", capsule: "hollow|T2|%23FDFCFA|%235A960A|%23FFFFFF" });
  // 515 s old, with a bearing but no trip: no nose.
  const noTrip = collection.features.find((f) => f.properties.vehicle_id === "1067");
  assert.deepEqual(noTrip.properties, { vehicle_id: "1067", capsule: "hollow||%23FDFCFA|%23A5A29C|%23FFFFFF" });
});

test("a capsule's look takes the page and edge it sits on: hollow in the page's colour when old", () => {
  const route = { label: "47", color: "#E6007E", text_color: "#FFFFFF" };
  const on = { page: "#FDFCFA", edge: "#11100E" };
  const at = (timestamp, changes = {}) => capsuleSpec({ timestamp, route, ...changes }, THEMES.light, on, NOW);
  assert.deepEqual(at(NOW - 29), { kind: "capsule", label: "47", fill: "#E6007E", ink: "#FFFFFF", edge: "#11100E" });
  // Aging: faded over the land, edge and all.
  assert.deepEqual(at(NOW - 119), { kind: "capsule", label: "47", fill: "#EC6BAB", ink: "#FAF7F2", edge: "#77746E" });
  assert.deepEqual(at(NOW - 120), { kind: "hollow", label: "47", fill: "#FDFCFA", ink: "#E6007E", edge: "#11100E" });
  // Gone from the feed, however recent its last position.
  assert.deepEqual(at(NOW - 5, { gone: true }), { kind: "hollow", label: "47", fill: "#FDFCFA", ink: "#E6007E", edge: "#11100E" });
  assert.deepEqual(at(NOW, { route: null }), { kind: "capsule", label: "", fill: "#A5A29C", ink: "#A5A29C", edge: "#11100E" });
});

test("a position fades in steps from 30 s until it turns hollow at 2 minutes", () => {
  const now = 1797111000;
  const alphas = [0, 29, 30, 59, 60, 89, 90, 119].map((age) => agingAlpha(now - age, now));
  assert.deepEqual(alphas, [1, 1, 0.85, 0.85, 0.7, 0.7, 0.55, 0.55]);
  // A time ahead of the clock is fresh; an unknown one is left to isOld.
  assert.equal(agingAlpha(now + 5, now), 1);
  assert.equal(agingAlpha(null, now), 1);
});

test("in the real feed a few positions are aging, between the fresh and the hollow", () => {
  const joined = joinVehicles(VEHICLES, ROUTES);
  const props = new Map(vehicleCollection(joined, THEMES.light, measure, NOW).features.map((f) => [f.properties.vehicle_id, f.properties]));
  // 28 of 906: 13 at each of the first two steps, 2 at the last.
  const steps = joined.filter((v) => Number.isFinite(v.lon) && !isOld(v.timestamp, NOW)).map((v) => agingAlpha(v.timestamp, NOW));
  assert.deepEqual([0.85, 0.7, 0.55].map((a) => steps.filter((s) => s === a).length), [13, 13, 2]);
  // Trolleys in one green: 9005 (T3) 51 s old, 9010 (T1) 65 s old, each a step paler, nose and all.
  assert.deepEqual(props.get("9005"), { vehicle_id: "9005", capsule: "capsule|T3|%2371A32B|%23FDFCFB|%23FDFCFB", nose: "nose|%2371A32B|%23FDFCFB|11.5", rotate: 135 });
  assert.deepEqual(props.get("9010"), { vehicle_id: "9010", capsule: "capsule|T1|%2388B04B|%23FBFAF7|%23FBFAF7", nose: "nose|%2388B04B|%23FBFAF7|11.5", rotate: 135 });
});

test("the feed's age reads as the panels' does, and is stale when its positions would all be hollow", () => {
  const at = (age) => feedAge(HEADER.timestamp, HEADER.timestamp + age);
  assert.deepEqual([8, 59, 60, 119, 120, 1000].map(at), [
    { label: "Updated 8 s ago", stale: false },
    { label: "Updated 59 s ago", stale: false },
    { label: "Updated 1 min ago", stale: false },
    { label: "Updated 1 min ago", stale: false },
    { label: "Updated 2 min ago", stale: true },
    { label: "Updated 16 min ago", stale: true },
  ]);
  // A feed time ahead of the clock is fresh; none at all gives no chip.
  assert.deepEqual(at(-5), { label: "Updated 0 s ago", stale: false });
  assert.equal(feedAge(null, HEADER.timestamp), null);
});

test("a position is old from 2 minutes, or when its time is unknown", () => {
  const now = 1797111000;
  assert.equal(isOld(now - 119, now), false);
  assert.equal(isOld(now - 120, now), true);
  assert.equal(isOld(now + 5, now), false);
  assert.equal(isOld(null, now), true);
  assert.equal(isOld(undefined, now), true);
});

test("an old position loses its nose, whatever its bearing", () => {
  const route = { label: "47", color: "#E6007E", text_color: "#FFFFFF" };
  const v = { vehicle_id: "1", lon: -75.16, lat: 39.95, bearing: 90, timestamp: NOW - 119, route };
  const out = vehicleCollection([v, { ...v, vehicle_id: "2", timestamp: NOW - 120 }, { ...v, vehicle_id: "3", timestamp: null }], THEMES.light, measure, NOW);
  assert.deepEqual(out.features.map((f) => f.properties), [
    // Aging, it keeps its nose, faded as it is.
    { vehicle_id: "1", capsule: "capsule|47|%23EC6BAB|%23FAF7F2|%23FAF7F2", nose: "nose|%23EC6BAB|%23FAF7F2|15", rotate: 0 },
    { vehicle_id: "2", capsule: "hollow|47|%23FDFCFA|%23E6007E|%23FFFFFF" },
    { vehicle_id: "3", capsule: "hollow|47|%23FDFCFA|%23E6007E|%23FFFFFF" },
  ]);
});

test("a long number widens the capsule and moves the nose out", () => {
  const v = { vehicle_id: "1", lon: -75.16, lat: 39.95, bearing: 90, timestamp: NOW, route: { label: "L1 OWL", color: "#0097D6", text_color: "#FFFFFF" } };
  // 6 characters at 6 px = 36 px, + 16 = 52 px wide: the rim is 26 px east.
  assert.equal(vehicleCollection([v], THEMES.light, measure, NOW).features[0].properties.nose, "nose|%230097D6|%23FFFFFF|26");
});

test("dark mode edges the capsules in cream and greys the unknown in its own grey", () => {
  const joined = joinVehicles(VEHICLES, ROUTES);
  const collection = vehicleCollection(joined, THEMES.dark, measure, NOW);
  const noTrip = collection.features.find((f) => f.properties.vehicle_id === "3648");
  assert.equal(noTrip.properties.capsule, "capsule||%235E5A52|%235E5A52|%23E9E3D8");
  // A hollow capsule takes the land's colour, since the dark sheet is darker than the land.
  const t2 = collection.features.find((f) => f.properties.vehicle_id === "9032");
  assert.equal(t2.properties.capsule, "hollow|T2|%23171614|%235A960A|%23E9E3D8");
});

test("with a direction on view, a vehicle known to run the other way is paler, nose and all; an unknown direction is not", () => {
  const route = { label: "47", color: "#E6007E", text_color: "#FFFFFF" };
  const v = { vehicle_id: "1", lon: -75.16, lat: 39.95, bearing: 90, timestamp: NOW, direction_id: 1, route };
  const vehicles = [
    v,
    { ...v, vehicle_id: "2", lon: -75.17, direction_id: 0 },
    { ...v, vehicle_id: "3", lon: -75.18, direction_id: null },
    { ...v, vehicle_id: "4", lon: -75.19, direction_id: 0, timestamp: NOW - 120 },
  ];
  // #E6007E at 0.6 over the land #F3EEE3 is #EB5FA6; white is #FAF8F4; the sheet #FDFCFA is #F9F6F1.
  assert.deepEqual(vehicleCollection(vehicles, THEMES.light, measure, NOW, 1).features.map((f) => f.properties), [
    { vehicle_id: "1", capsule: "capsule|47|%23E6007E|%23FFFFFF|%23FFFFFF", nose: "nose|%23E6007E|%23FFFFFF|15", rotate: 0 },
    {
      vehicle_id: "2",
      capsule: "capsule|47|%23EB5FA6|%23FAF8F4|%23FAF8F4",
      paler: true,
      nose: "nose|%23EB5FA6|%23FAF8F4|15",
      rotate: 0,
    },
    { vehicle_id: "3", capsule: "capsule|47|%23E6007E|%23FFFFFF|%23FFFFFF", nose: "nose|%23E6007E|%23FFFFFF|15", rotate: 0 },
    { vehicle_id: "4", capsule: "hollow|47|%23F9F6F1|%23EB5FA6|%23FAF8F4", paler: true },
  ]);
  // direction_id 0 on view fades direction 1; with none on view, nothing fades.
  assert.deepEqual(
    vehicleCollection(vehicles, THEMES.light, measure, NOW, 0).features.map((f) => "paler" in f.properties),
    [true, false, false, false],
  );
  assert.deepEqual(vehicleCollection(vehicles, THEMES.light, measure, NOW, null), vehicleCollection(vehicles, THEMES.light, measure, NOW));
  assert.ok(vehicleCollection(vehicles, THEMES.light, measure, NOW).features.every((f) => !("paler" in f.properties)));
});

test("with a vehicle leading, it is ringed, its nose on the ring, and every other is a dot, whatever its direction", () => {
  const route = { label: "47", color: "#E6007E", text_color: "#FFFFFF" };
  const v = { vehicle_id: "1", lon: -75.16, lat: 39.95, bearing: 90, timestamp: NOW, direction_id: 1, route };
  const vehicles = [
    v,
    { ...v, vehicle_id: "2", lon: -75.17 },
    { ...v, vehicle_id: "3", lon: -75.18, direction_id: 0, timestamp: NOW - 300 },
    { ...v, vehicle_id: "4", direction_id: null, route: null },
  ];
  // The disc's rim is 30 * 1.3 / 2 + 4.5 + 1.2 + 2 = 27.2 from the centre, east: 27 to the half pixel.
  // Its nose is 1.3 times a capsule's, as the capsule is, and in the ring's ink, edged as the ring's disc.
  // A dot's nose is 0.6 of a capsule's, on the rim of its fill, 4.5 + 1 from the centre; an old dot has none.
  assert.deepEqual(vehicleCollection(vehicles, THEMES.light, measure, NOW, 0, "2").features.map((f) => f.properties), [
    { vehicle_id: "1", capsule: "dot|%23E6007E|%23E6007E|%23FFFFFF", paler: true, nose: "nose|%23E6007E|%23FFFFFF|5.5|0.6", rotate: 0 },
    {
      vehicle_id: "2",
      capsule: "ringed|capsule|47|%23E6007E|%23FFFFFF|%23FFFFFF|%23201E1C|%23FFFFFF",
      nose: "nose|%23201E1C|%23FFFFFF|27|1.3",
      rotate: 0,
    },
    { vehicle_id: "3", capsule: "dot|%23FDFCFA|%23E6007E|%23FFFFFF", paler: true },
    { vehicle_id: "4", capsule: "dot|%23A5A29C|%23A5A29C|%23FFFFFF", paler: true, nose: "nose|%23A5A29C|%23FFFFFF|5.5|0.6", rotate: 0 },
  ]);
  // An old lead is hollow in its ring, without a nose; in dark mode the ring sits on the land.
  assert.deepEqual(vehicleCollection(vehicles, THEMES.dark, measure, NOW, null, "3").features[2].properties, {
    vehicle_id: "3",
    capsule: "ringed|hollow|47|%23171614|%23E6007E|%23E9E3D8|%23F1ECE2|%23171614",
  });
  // In dark mode the nose's edge is the land's colour, as the ring's disc is.
  assert.equal(vehicleCollection(vehicles, THEMES.dark, measure, NOW, null, "2").features[1].properties.nose, "nose|%23F1ECE2|%23171614|27|1.3");
});

test("as following starts, the followed mark grows from a capsule's height into its ring's and the others shrink to dots, easing out", () => {
  // Images 19 px high for a capsule, 22.1 + 9 + 2.4 + 4 = 37.5 ringed, 13 for a dot.
  const at = (elapsed, opening) => takeoverSize(elapsed, opening, "3237");
  const near = (expression, [lead, others]) => {
    assert.deepEqual(expression.slice(0, 2), ["case", ["==", ["get", "vehicle_id"], "3237"]]);
    assert.ok(Math.abs(expression[2] - lead) < 1e-9, `${expression[2]} is not ${lead}`);
    assert.ok(Math.abs(expression[3] - others) < 1e-9, `${expression[3]} is not ${others}`);
  };
  near(at(0, true), [19 / 37.5, 19 / 13]);
  near(at(0, false), [37.5 / 19, 13 / 19]);
  // Half-way through, eased out: 1 - 0.5 ** 3 = 0.875 of the way.
  near(at(125, true), [19 / 37.5 + (1 - 19 / 37.5) * 0.875, 19 / 13 + (1 - 19 / 13) * 0.875]);
  assert.equal(at(250, true), 1);
  assert.equal(at(4000, false), 1);
  assert.equal(at(Number.NaN, true), 1);
});

test("ringed and dot ids read back", () => {
  const ringed = { inner: "hollow", label: "L1|x", fill: "#171614", ink: "#E6007E", edge: "#E9E3D8", ring: "#F1ECE2", disc: "#171614" };
  assert.deepEqual(parseImageId(ringedId(ringed)), { kind: "ringed", ...ringed });
  const dot = { fill: "#FDFCFA", rim: "#E6007E", edge: "#FFFFFF" };
  assert.deepEqual(parseImageId(dotId(dot)), { kind: "dot", ...dot });
  assert.equal(parseImageId(ringedId({ ...ringed, inner: "nose" })), null);
  assert.equal(parseImageId("dot|%23FFFFFF|%23E6007E"), null);
});

test("a vehicle without a position is left off, and a bad bearing gives no nose", () => {
  const v = { vehicle_id: "1", lon: -75.16, lat: 39.95, bearing: null, timestamp: NOW, route: null };
  const out = vehicleCollection(
    [v, { ...v, vehicle_id: "2", lon: null }, { ...v, vehicle_id: "3", lat: Number.NaN }, { ...v, vehicle_id: "4", bearing: "90" }],
    THEMES.light,
    measure,
    NOW,
  );
  assert.deepEqual(out.features.map((f) => [f.properties.vehicle_id, "nose" in f.properties]), [["1", false], ["4", false]]);
});

/** A stand-in for the map's projection: 10,000 px a degree, west and north at the origin. */
const project = ([lon, lat]) => ({ x: (lon + 75.3) * 10000, y: (40.1 - lat) * 10000 });

test("a tap opens the topmost capsule under it, else the nearest within its square", () => {
  const features = vehicleCollection(joinVehicles(VEHICLES, ROUTES), THEMES.light, measure, NOW).features.slice(0, 3);
  const [a, b, c] = features;
  const at = (f) => project(f.geometry.coordinates);
  assert.equal(tappedVehicle([b, a], features, at(a), project), b.properties.vehicle_id);
  const nearC = { x: at(c).x + 3, y: at(c).y - 4 };
  assert.equal(tappedVehicle([], [a, c, b], nearC, project), c.properties.vehicle_id);
  assert.equal(tappedVehicle([], [c, a, b], at(b), project), b.properties.vehicle_id);
});

test("a tap near no capsule, or only on features without a vehicle id, opens nothing", () => {
  const point = { lon: -75.16, lat: 39.95 };
  const blank = (vehicle_id) => ({ geometry: { coordinates: [point.lon, point.lat] }, properties: { vehicle_id } });
  assert.equal(tappedVehicle([], [], project([point.lon, point.lat]), project), null);
  assert.equal(tappedVehicle([blank(""), blank(null)], [blank(7)], project([point.lon, point.lat]), project), null);
  assert.equal(tappedVehicle([blank("")], [blank("3150")], project([point.lon, point.lat]), project), "3150");
});

test("noses go under the capsules; every vehicle shows, from the given zoom", () => {
  assert.deepEqual(vehicleLayers(13.5), [
    {
      id: "vehicle-noses",
      type: "symbol",
      source: "vehicles",
      minzoom: 13.5,
      filter: ["has", "nose"],
      layout: {
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-image": ["get", "nose"],
        "icon-rotate": ["get", "rotate"],
        "icon-rotation-alignment": "map",
      },
    },
    {
      id: "vehicle-capsules",
      type: "symbol",
      source: "vehicles",
      minzoom: 13.5,
      layout: {
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-image": ["get", "capsule"],
        "icon-rotation-alignment": "viewport",
        "symbol-sort-key": ["case", ["has", "paler"], 0, 1],
      },
    },
  ]);
});
