process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  CLOSURE_SIDE,
  DIAMOND_SPAN,
  MARKS_SOURCE,
  METRES_PER_DEGREE_LAT,
  METRES_PER_DEGREE_LON_AT_EQUATOR,
  PATHS_SOURCE,
  SAME_PLACE_METRES,
  SKIP_MATCH_METRES,
  detourInEffect,
  detourNotices,
  detourRoutes,
  diagramSpans,
  inEffect,
  markCollection,
  markLayers,
  markPlaces,
  noticeWords,
  ofRoutes,
  parseMarkId,
  pathCollection,
  pathLayers,
  skippedPieces,
  stopClosurePlaces,
  stopDetourNotices,
} from "../../web/lib/detours.js";
import { routeDirections } from "../../web/lib/directions.js";
import { routeLines } from "../../web/lib/route.js";
import { DETOUR, THEMES } from "../../web/lib/theme.js";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}/20261214T034112Z.geojson`, import.meta.url), "utf8")).features;
const STARTS = fixture("detours-starts");
const PATHS = fixture("detours-paths");

/** The fixture's marks not in effect at `now`, as "key kind start". */
function leftOff(now) {
  return STARTS.filter((f) => !inEffect(f.properties, now)).map(
    ({ properties: p }) => `${p.key} ${p.kind} ${p.start}`,
  );
}

/** A detour in effect through 2027 every day, all day; `changes` override it. */
function detour(changes = {}) {
  return {
    key: "bus-47",
    kind: "detour",
    start: "2026-11-28T01:32:00-05:00",
    end: "2027-12-31T23:59:00-05:00",
    hours_days: null,
    hours_start: null,
    hours_end: null,
    ...changes,
  };
}

test("on a Sunday night the real weekday-only detours, and those not begun, are left off", () => {
  assert.deepEqual(leftOff(new Date("2026-12-14T03:41:12Z")), [
    "bus-2 detour 2026-12-02T06:55:00-05:00",
    "bus-4 detour 2026-11-30T08:17:00-05:00",
    "bus-25 detour 2026-12-09T15:49:00-05:00",
    "bus-30 detour 2026-11-23T11:06:00-05:00",
    "bus-38 detour 2026-12-14T09:00:00-05:00",
    "bus-40 detour 2026-12-03T09:00:00-05:00",
    "bus-40 detour 2026-12-14T07:00:00-05:00",
    "bus-56 detour 2026-12-07T10:07:00-05:00",
    "bus-65 detour 2026-11-20T16:00:00-05:00",
    "bus-73 detour 2026-12-01T19:17:00-05:00",
    "bus-97 detour 2026-09-04T09:41:00-04:00",
    "bus-97 detour 2026-09-04T09:42:00-04:00",
    "bus-108 detour 2026-12-14T07:00:00-05:00",
    "bus-108 detour 2026-12-14T07:00:00-05:00",
    "bus-114 detour 2026-09-14T16:21:00-04:00",
    "bus-128 detour 2026-10-27T08:16:00-04:00",
    "bus-128 detour 2026-10-27T08:18:00-04:00",
  ]);
});

test("at Monday noon only the real evening detours are left off", () => {
  assert.deepEqual(leftOff(new Date("2026-12-14T17:00:00Z")), [
    "bus-29 detour 2026-12-05T18:09:00-05:00",
    "bus-29 detour 2026-12-05T18:34:00-05:00",
    "bus-73 detour 2026-12-01T19:17:00-05:00",
  ]);
});

test("a detour is in effect from its start through its end", () => {
  const p = detour({ start: "2026-12-14T07:00:00-05:00", end: "2026-12-15T15:00:00-05:00" });
  assert.equal(inEffect(p, new Date("2026-12-14T11:59:59Z")), false);
  assert.equal(inEffect(p, new Date("2026-12-14T12:00:00Z")), true);
  assert.equal(inEffect(p, new Date("2026-12-15T20:00:00Z")), true);
  assert.equal(inEffect(p, new Date("2026-12-15T20:00:01Z")), false);
});

test("daily hours run from their start up to their end, on their weekdays, in Philadelphia", () => {
  const p = detour({ hours_days: "01234", hours_start: "07:00", hours_end: "16:00" });
  const cases = [
    ["2026-12-14T11:59:00Z", false], // Monday 06:59 in Philadelphia, Monday 20:59 in Tokyo
    ["2026-12-14T12:00:00Z", true], // Monday 07:00
    ["2026-12-14T20:59:00Z", true], // Monday 15:59
    ["2026-12-14T21:00:00Z", false], // Monday 16:00
    ["2026-12-18T15:00:00Z", true], // Friday 10:00, Saturday in Tokyo
    ["2026-12-19T15:00:00Z", false], // Saturday 10:00
    ["2027-07-12T11:00:00Z", true], // Monday 07:00 in summer time
    ["2027-07-12T10:59:00Z", false], // Monday 06:59 in summer time
  ];
  for (const [at, expected] of cases) assert.equal(inEffect(p, new Date(at)), expected, at);
});

test("overnight hours count on the day they start, through the next morning", () => {
  const p = detour({ hours_days: "01234", hours_start: "19:00", hours_end: "06:00" });
  const cases = [
    ["2026-12-14T23:59:00Z", false], // Monday 18:59
    ["2026-12-15T00:00:00Z", true], // Monday 19:00
    ["2026-12-15T10:59:00Z", true], // Tuesday 05:59, from Monday
    ["2026-12-15T11:00:00Z", false], // Tuesday 06:00
    ["2026-12-19T10:00:00Z", true], // Saturday 05:00, from Friday
    ["2026-12-20T00:00:00Z", false], // Saturday 19:00
    ["2026-12-15T05:00:00Z", true], // Tuesday 00:00, from Monday
    ["2026-12-14T10:00:00Z", false], // Monday 05:00: Sunday night isn't listed
  ];
  for (const [at, expected] of cases) assert.equal(inEffect(p, new Date(at)), expected, at);
});

test("hours ending at 00:00 run until midnight", () => {
  const p = detour({ hours_days: "01234", hours_start: "08:00", hours_end: "00:00" });
  assert.equal(inEffect(p, new Date("2026-12-15T04:59:00Z")), true); // Monday 23:59
  assert.equal(inEffect(p, new Date("2026-12-15T05:00:00Z")), false); // Tuesday 00:00
  assert.equal(inEffect(p, new Date("2026-12-15T12:59:00Z")), false); // Tuesday 07:59
});

test("a detour whose dates can't be read is left off", () => {
  const now = new Date("2026-12-14T17:00:00Z");
  const cases = [
    { start: null },
    { end: null },
    { start: undefined },
    { start: "2026-11-28" },
    { start: "2026-11-28Z" },
    { start: "2026-11-28T01:32:00" },
    { end: "Dec 31, 2027" },
    { end: 1830315540000 },
    { start: "2026-12-14T12:00:00-05:00", end: "2026-12-14T11:00:00-05:00" },
  ];
  assert.equal(inEffect(detour(), now), true);
  for (const changes of cases) assert.equal(inEffect(detour(changes), now), false, JSON.stringify(changes));
});

test("a detour whose daily hours can't be read is left off", () => {
  const now = new Date("2026-12-14T17:00:00Z"); // Monday 12:00
  const hours = { hours_days: "01234", hours_start: "07:00", hours_end: "16:00" };
  const cases = [
    { hours_days: null },
    { hours_start: null },
    { hours_end: null },
    { hours_days: "" },
    { hours_days: "0127" },
    { hours_days: [0, 1, 2] },
    { hours_start: "7:00" },
    { hours_start: "07:00:00" },
    { hours_end: "24:00" },
    { hours_end: "16:60" },
    { hours_start: "12:00", hours_end: "12:00" },
  ];
  assert.equal(inEffect(detour(hours), now), true);
  for (const changes of cases) {
    assert.equal(inEffect(detour({ ...hours, ...changes }), now), false, JSON.stringify(changes));
  }
});

const MONDAY_NOON = new Date("2026-12-14T17:00:00Z");

/** A mark in effect at MONDAY_NOON, at `[lon, lat]`. */
function mark(kind, coordinates, changes = {}) {
  return { type: "Feature", geometry: { type: "Point", coordinates }, properties: detour({ kind, ...changes }) };
}

/** A collection's marks as "kind lon lat". */
function drawn(collection) {
  assert.equal(collection.type, "FeatureCollection");
  return collection.features.map((f) => {
    assert.equal(f.type, "Feature");
    assert.equal(f.geometry.type, "Point");
    assert.deepEqual(Object.keys(f.properties), ["kind", "id", "open"]);
    assert.equal(f.properties.open, false);
    return `${f.properties.kind} ${f.geometry.coordinates.join(" ")}`;
  });
}

test("the real marks in effect at Monday noon draw once per kind and place", () => {
  assert.equal(SAME_PLACE_METRES, 30);
  assert.deepEqual(drawn(markCollection(STARTS, MONDAY_NOON)), [
    "detour -75.1715984 39.9384641",
    "detour -75.1626971 39.979311",
    "detour -75.158144 39.992771",
    "detour -75.139304 40.031288",
    "detour -75.098979 39.999688",
    "detour -75.0918265 40.0060086",
    "stop_closure -75.1501265 40.0456642",
    "stop_closure -75.1964641 39.9392436", // six: routes 12, 64 and 79
    "stop_closure -75.1512698 40.0092562",
    "stop_closure -75.1489338 39.950563", // six: routes 17, 44, 48 and L1 OWL
    "detour -75.06304 40.066143",
    "detour -75.049676 40.082518", // two of route 19
    "detour -75.067355 40.068727",
    "stop_closure -75.1508093 40.0091993", // 39 m from route 16's
    "detour -75.1479851 39.9905065",
    "detour -75.075756 40.0056421",
    "detour -75.0703847 40.0130523",
    "stop_closure -75.0640131 40.02817", // routes 26 and 88
    "detour -75.2051877 39.9589307",
    "detour -75.1834272 39.9548603", // routes 31 and L1 OWL
    "detour -75.1778439 39.9541554",
    "detour -75.1914774 39.9557399",
    "detour -75.2489574 39.88451",
    "detour -75.2450172 39.8904781",
    "detour -75.2480467 39.8854871", // 39 m from routes 108 and 115's
    "detour -75.2491255 39.8862469",
    "detour -75.2153994 40.0011101",
    "detour -75.147604 39.9414299",
    "detour -75.2054848 39.9651039",
    "detour -75.1388773 39.9604155",
    "detour -75.1916074 39.9640714",
    "detour -75.1388252 40.0076553",
    "stop_closure -75.1813217 39.9545988", // two of route 49
    "detour -75.1415333 40.0534583",
    "detour -75.0837792 40.0085064",
    "stop_closure -75.147273 39.9338636",
    "detour -75.216805 39.9674586",
    "detour -75.2510789 39.9816029",
    "detour -75.1713882 39.9168832",
    "detour -75.1969243 39.9291678",
    "detour -75.0698376 40.0116667",
    "detour -75.2882803 40.0923773",
    "detour -75.2659639 40.0887281",
    "detour -75.2476231 39.8856257", // routes 108 and 115
    "detour -75.2449395 39.9238756",
    "detour -75.2397413 39.923733",
    "detour -75.3535826 39.855357",
    "detour -75.1837392 39.9533382", // routes 124 and 125
    "detour -74.841695 40.104048",
    "detour -74.846951 40.099544",
    "stop_closure -74.8942531 40.1180535",
    "detour -75.180694 39.9557786",
    "detour -75.165217 39.9525756", // two of route B1 OWL
  ]);
});

test("marks join under 30 m apart, measured in metres east and north", () => {
  const at = (dLon, dLat) => [-75.16 + dLon, 40 + dLat];
  const cases = [
    [at(0.0003, 0), 1], // 25.6 m east (33.4 m if degrees of longitude were taken as latitude's)
    [at(0.00035, 0), 1], // 29.8 m east
    [at(0.00036, 0), 2], // 30.7 m east
    [at(0, 0.00027), 1], // 29.9 m north
    [at(0, 0.00028), 2], // 31.0 m north
    [at(0.0002, 0.0002), 1], // 27.1 m north-east
    [at(0.00025, 0.00025), 2], // 33.9 m north-east
  ];
  for (const [point, count] of cases) {
    const marks = drawn(markCollection([mark("detour", at(0, 0)), mark("detour", point)], MONDAY_NOON));
    assert.equal(marks.length, count, point.join(" "));
    assert.equal(marks[0], "detour -75.16 40");
  }
});

test("a detour and a closure at one place draw apart", () => {
  const marks = [mark("stop_closure", [-75.16, 40]), mark("detour", [-75.16, 40]), mark("stop_closure", [-75.1601, 40])];
  assert.deepEqual(drawn(markCollection(marks, MONDAY_NOON)), ["stop_closure -75.16 40", "detour -75.16 40"]);
});

test("a mark between two places joins them, at the earlier place's first point", () => {
  const far = mark("detour", [-75.2, 39.95]);
  const west = mark("detour", [-75.16, 40]);
  const east = mark("detour", [-75.1594, 40]); // 51 m from west
  const middle = mark("detour", [-75.1597, 40]); // 26 m from each
  const after = mark("stop_closure", [-75.13, 40.01]);
  assert.deepEqual(drawn(markCollection([far, west, east, middle, after], MONDAY_NOON)), [
    "detour -75.2 39.95",
    "detour -75.16 40",
    "stop_closure -75.13 40.01",
  ]);
  assert.deepEqual(drawn(markCollection([far, east, west, middle, after], MONDAY_NOON)), [
    "detour -75.2 39.95",
    "detour -75.1594 40",
    "stop_closure -75.13 40.01",
  ]);
  // A chain joins mark by mark, though its ends are 51 m apart.
  assert.deepEqual(drawn(markCollection([west, middle, east], MONDAY_NOON)), ["detour -75.16 40"]);
  // The joined place has every mark of both.
  const points = markPlaces([west, east, middle], MONDAY_NOON, true).map((marks) => marks.map((m) => m.point[0]).sort());
  assert.deepEqual(points, [[-75.1594, -75.1597, -75.16]]);
});

test("a mark is named by its detour, and a detour's second mark apart from its first", () => {
  const source = (source_key) => ({ source_key });
  const starts = [
    mark("detour", [-75.2, 39.95], source("a")),
    mark("detour", [-75.16, 40], source(null)),
    mark("detour", [-75.1601, 40], source("b")), // 9 m from the last
    mark("detour", [-75.1948, 39.95], source("a")), // 444 m from the first
    mark("stop_closure", [-75.2, 39.95], source("c")),
    mark("detour", [-75.1, 39.9], source(" ")),
  ];
  const named = (open) => markCollection(starts, MONDAY_NOON, open).features.map((f) => [f.properties.id, f.properties.open]);
  assert.deepEqual(named(), [["a", false], ["b", false], ["a.2", false], ["c", false], [null, false]]);
  assert.deepEqual(named(new Set(["b", "c"])), [["a", false], ["b", true], ["a.2", false], ["c", true], [null, false]]);
  // The map joins marks of one kind; a place has both.
  const ids = (sameKind) => markPlaces(starts, MONDAY_NOON, sameKind).map((marks) => marks.map((m) => m.id));
  assert.deepEqual(ids(true), [["a"], [null, "b"], ["a.2"], ["c"], [null]]);
  assert.deepEqual(ids(false), [["a", "c"], [null, "b"], ["a.2"], [null]]);
});

test("a mark not in effect, of another kind, or without a readable point is left off", () => {
  const point = (coordinates) => ({ type: "Point", coordinates });
  const cases = [
    mark("detour", [-75.16, 40], { hours_days: "56", hours_start: "07:00", hours_end: "16:00" }),
    mark("closure", [-75.16, 40]),
    mark(undefined, [-75.16, 40]),
    { ...mark("detour", null), geometry: null },
    { ...mark("detour", null), geometry: { type: "LineString", coordinates: [[-75.16, 40], [-75.15, 40]] } },
    { ...mark("detour", null), geometry: point([-75.16]) },
    { ...mark("detour", null), geometry: point([-75.16, NaN]) },
    { ...mark("detour", null), geometry: point(["-75.16", "40"]) },
    { ...mark("detour", null), geometry: point([-75.16, "40"]) },
    { ...mark("detour", null), geometry: { type: "MultiPoint", coordinates: [-75.16, 40] } },
    { ...mark("detour", null), geometry: point([-181, 40]) },
    { ...mark("detour", null), geometry: point([-75.16, 91]) },
    { ...mark("detour", null), geometry: point(null) },
  ];
  const kept = mark("detour", [-75.1, 40.05]);
  for (const left of cases) {
    // Left off entirely: it doesn't pull a later mark into its place either.
    const near = mark("detour", [-75.16, 40.0001]);
    assert.deepEqual(drawn(markCollection([left, near, kept], MONDAY_NOON)), ["detour -75.16 40.0001", "detour -75.1 40.05"], JSON.stringify(left));
  }
});

test("on a Sunday night the real paths of weekday-only detours, and of those not begun, are left off", () => {
  const leftOff = new Set([
    "bus-2 2026-12-02T06:55:00-05:00",
    "bus-4 2026-11-30T08:17:00-05:00",
    "bus-25 2026-12-09T15:49:00-05:00",
    "bus-30 2026-11-23T11:06:00-05:00",
    "bus-38 2026-12-14T09:00:00-05:00",
    "bus-40 2026-12-14T07:00:00-05:00",
    "bus-65 2026-11-20T16:00:00-05:00", // both, one of them with no start
    "bus-97 2026-09-04T09:41:00-04:00",
    "bus-97 2026-09-04T09:42:00-04:00",
    "bus-108 2026-12-14T07:00:00-05:00", // both
  ]);
  const expected = PATHS.filter(({ properties: p }) => !leftOff.has(`${p.key} ${p.start}`));
  assert.equal(expected.length, 24);
  assert.deepEqual(pathCollection(PATHS, new Date("2026-12-14T03:41:12Z")), {
    type: "FeatureCollection",
    features: expected.map(({ geometry }) => ({ type: "Feature", geometry, properties: { open: false } })),
  });
});

test("the map draws the detours of the vehicle's route, else of the stop's routes, else of the route on view, else all", () => {
  // Germantown Av & Erie Av: routes 23 and 53, 53 both ways.
  const rows = [{ key: "bus-53", direction_id: 1 }, { key: "bus-23", direction_id: 0 }, { key: "bus-53", direction_id: 0 }];
  assert.deepEqual(detourRoutes("bus-47", rows, "bus-23"), new Set(["bus-47"]));
  assert.deepEqual(detourRoutes(null, rows, "bus-47"), new Set(["bus-53", "bus-23"]));
  // A stop with no routes has no detours, rather than everyone's.
  assert.deepEqual(detourRoutes(null, [], null), new Set());
  assert.deepEqual(detourRoutes(null, null, "bus-47"), new Set(["bus-47"]));
  assert.equal(detourRoutes(null, null, null), null);

  const drawn = (features, keys) => ofRoutes(features, keys).map((f) => f.properties.key);
  assert.deepEqual(drawn(STARTS, new Set(["bus-53", "bus-23"])), ["bus-23", "bus-23"]);
  assert.deepEqual(drawn(PATHS, new Set(["bus-53", "bus-23", "bus-47"])).sort(), ["bus-23", "bus-47"]);
  assert.deepEqual(drawn(STARTS, new Set()), []);
  assert.equal(ofRoutes(STARTS, null), STARTS);
  assert.deepEqual(ofRoutes([{ type: "Feature", geometry: null, properties: null }], new Set(["bus-23"])), []);
});

test("a path not in effect, of a closure, or without a readable line is left off", () => {
  const line = (coordinates) => ({ type: "LineString", coordinates });
  const path = (geometry, changes = {}) => ({ type: "Feature", geometry, properties: detour(changes) });
  const good = line([[-75.16, 40], [-75.159, 40.001], [-75.158, 40]]);
  const cases = [
    path(good, { hours_days: "56", hours_start: "07:00", hours_end: "16:00" }),
    path(good, { kind: "stop_closure" }),
    path(null),
    path({ type: "Point", coordinates: [-75.16, 40] }),
    path({ type: "MultiLineString", coordinates: [good.coordinates] }),
    path(line([[-75.16, 40]])),
    path(line([])),
    path(line(null)),
    path(line([[-75.16, 40], [-75.159, NaN]])),
    path(line([[-75.16, 40], [-75.159, 91]])),
    path(line([[-75.16, 40], [-181, 40]])),
    path(line([[-75.16, 40], "-75.159,40.001"])),
  ];
  const [kept, opened] = [path(good, { source_key: "a" }), path(good, { source_key: "b" })];
  assert.deepEqual(pathCollection([...cases, kept, opened], MONDAY_NOON, new Set(["b"])), {
    type: "FeatureCollection",
    features: [
      { type: "Feature", geometry: good, properties: { open: false } },
      { type: "Feature", geometry: good, properties: { open: true } },
    ],
  });
});

test("paths draw from the given zoom, magenta over a land casing, and the open place's at every zoom", () => {
  const t = THEMES.light;
  const layout = { "line-cap": "round", "line-join": "round" };
  const byZoom = (...stops) => ["interpolate", ["linear"], ["zoom"], ...stops.flat()];
  const casing = { "line-color": "#F3EEE3", "line-width": byZoom([13.5, 5], [18, 7]) };
  const path = { "line-color": "#D500F9", "line-width": byZoom([13.5, 3], [18, 5]) };
  const line = { type: "line", source: PATHS_SOURCE, layout };
  assert.deepEqual(pathLayers(t, 13.5), [
    { ...line, id: "detour-path-casings", minzoom: 13.5, paint: casing },
    { ...line, id: "detour-paths", minzoom: 13.5, paint: path },
    { ...line, id: "open-detour-path-casings", filter: ["get", "open"], paint: casing },
    { ...line, id: "open-detour-paths", filter: ["get", "open"], paint: path },
  ]);
  assert.equal(pathLayers(THEMES.dark, 14)[0].paint["line-color"], THEMES.dark.land);
  assert.equal(pathLayers(THEMES.dark, 14)[1].minzoom, 14);
});

test("marks draw a diamond per detour and stripes per closure, growing from 8 px to street scale, over the names; the open place's are large", () => {
  assert.equal(DETOUR, "#D500F9");
  assert.deepEqual([DIAMOND_SPAN, CLOSURE_SIDE], [12, 11]);
  assert.deepEqual(markLayers(THEMES.light), [
    {
      id: "detour-marks",
      type: "symbol",
      source: MARKS_SOURCE,
      layout: {
        "icon-image": [
          "case", ["get", "open"],
          ["match", ["get", "kind"], "detour", "diamond|#D500F9|#F3EEE3|large", "closure|#D500F9|#201E1C|#201E1C|large"],
          ["match", ["get", "kind"], "detour", "diamond|#D500F9|#F3EEE3", "closure|#D500F9|#201E1C|#201E1C"],
        ],
        "icon-size": ["interpolate", ["linear"], ["zoom"], 11, ["case", ["get", "open"], 1, 8 / 12], 15, 1],
        "symbol-sort-key": ["case", ["get", "open"], 1, 0],
        "icon-allow-overlap": true,
        "icon-ignore-placement": false,
        "icon-rotation-alignment": "viewport",
      },
    },
  ]);
});

test("in dark mode the marks are edged in cream, the closure's stripes still in ink", () => {
  const [layer] = markLayers(THEMES.dark);
  assert.deepEqual(layer.layout["icon-image"], [
    "case", ["get", "open"],
    ["match", ["get", "kind"], "detour", "diamond|#D500F9|#E9E3D8|large", "closure|#D500F9|#11100E|#E9E3D8|large"],
    ["match", ["get", "kind"], "detour", "diamond|#D500F9|#E9E3D8", "closure|#D500F9|#11100E|#E9E3D8"],
  ]);
  const { "icon-image": _, ...rest } = layer.layout;
  const { "icon-image": __, ...light } = markLayers(THEMES.light)[0].layout;
  assert.deepEqual(rest, light);
});

test("mark image ids read back, and any other id is not a mark", () => {
  const ids = (t) => markLayers(t)[0].layout["icon-image"].slice(2).flatMap((byKind) => byKind.slice(3));
  assert.deepEqual(ids(THEMES.light).map(parseMarkId), [
    { kind: "diamond", fill: "#D500F9", edge: "#F3EEE3", scale: 1.75 },
    { kind: "closure", fill: "#D500F9", ink: "#201E1C", edge: "#201E1C", scale: 1.75 },
    { kind: "diamond", fill: "#D500F9", edge: "#F3EEE3", scale: 1 },
    { kind: "closure", fill: "#D500F9", ink: "#201E1C", edge: "#201E1C", scale: 1 },
  ]);
  assert.deepEqual(ids(THEMES.dark).map(parseMarkId).slice(2), [
    { kind: "diamond", fill: "#D500F9", edge: "#E9E3D8", scale: 1 },
    { kind: "closure", fill: "#D500F9", ink: "#11100E", edge: "#E9E3D8", scale: 1 },
  ]);
  for (const id of ["diamond|#D500F9", "diamond|a|large", "diamond|a|b|c", "closure|a|b", "closure|a|b|large", "closure|a|b|c|d", "capsule|47|a|b|c", "nose|a|b|9", ""]) {
    assert.equal(parseMarkId(id), null, id);
  }
});

const ROUTE_47 = JSON.parse(
  readFileSync(new URL("../fixtures/detours-route-bus-47/20261214T041848Z.json", import.meta.url), "utf8"),
);
const [SOUTHBOUND, NORTHBOUND] = routeDirections(ROUTE_47);
const [ROUTE_47_DETOUR] = ROUTE_47.detours;
const ROUTE_47_TAKEN = new Date("2026-12-14T04:18:48Z");

/** A route file's detour in effect all day through 2027, bypassing `ids` of direction 0; `changes` override it. */
function routeDetour(ids, changes = {}) {
  return {
    kind: "detour",
    direction_id: 0,
    start: "2026-11-28T01:32:00-05:00",
    end: "2027-12-31T23:59:00-05:00",
    hours: null,
    bypassed_stops: ids,
    route_steps: [],
    ...changes,
  };
}

/** A direction 0 listing `ids` as its stops. */
const direction = (ids) => ({ direction_id: 0, stops: ids.map((stop_id) => ({ stop_id, name: null })) });

test("the real route 47 detour skips three southbound stops, between 6th St & Erie Av and 6th St & Glenwood Av", () => {
  const spans = diagramSpans(ROUTE_47.detours, SOUTHBOUND, ROUTE_47_TAKEN);
  assert.deepEqual(spans, [
    {
      first: 27,
      last: 29,
      labels: ["Detour via Erie Av, 2nd St and Glenwood Av"],
      paths: [
        [
          [-75.13883, 40.00766],
          [-75.13194, 40.00676],
          [-75.13161, 40.00677],
          [-75.13206, 40.00456],
          [-75.13316, 40.00454],
          [-75.14007, 40.00197],
        ],
      ],
    },
  ]);
  assert.deepEqual(
    SOUTHBOUND.stops.slice(26, 31).map((s) => s.name),
    ["6th St & Erie Av", "6th St & Venango St", "6th St & Tioga St", "6th St & Sedgley Av", "6th St & Glenwood Av"],
  );
  assert.deepEqual(diagramSpans(ROUTE_47.detours, NORTHBOUND, ROUTE_47_TAKEN), []);
});

test("a detour not in effect, of another direction or kind, or with no direction is left off", () => {
  const before = new Date("2026-11-28T06:31:00Z");
  assert.deepEqual(diagramSpans(ROUTE_47.detours, SOUTHBOUND, before), []);
  const cases = [{ direction_id: 1 }, { direction_id: null }, { direction_id: "0" }, { kind: "stop_closure" }];
  for (const changes of cases) {
    const spans = diagramSpans([{ ...ROUTE_47_DETOUR, ...changes }], SOUTHBOUND, ROUTE_47_TAKEN);
    assert.deepEqual(spans, [], JSON.stringify(changes));
  }
});

test("a route file's daily hours decide whether its detour is in effect", () => {
  const hours = { days: [0, 1, 2, 3, 4], start: "19:00", end: "06:00" };
  const cases = [
    ["2026-12-14T23:59:00Z", false], // Monday 18:59
    ["2026-12-15T00:00:00Z", true], // Monday 19:00
    ["2026-12-19T10:00:00Z", true], // Saturday 05:00, from Friday
    ["2026-12-14T10:00:00Z", false], // Monday 05:00: Sunday night isn't listed
  ];
  for (const [at, expected] of cases) assert.equal(detourInEffect(routeDetour([], { hours }), new Date(at)), expected, at);
  assert.equal(detourInEffect(routeDetour([]), new Date("2026-12-14T10:00:00Z")), true);
});

test("a route file's detour whose dates or daily hours can't be read is not in effect", () => {
  const now = new Date("2026-12-14T17:00:00Z"); // Monday 12:00
  const hours = { days: [0], start: "07:00", end: "16:00" };
  const cases = [
    { start: null },
    { end: "2027-12-31" },
    { hours: undefined },
    { hours: { ...hours, days: [] } },
    { hours: { ...hours, days: [0, 7] } },
    { hours: { ...hours, days: [10] } },
    { hours: { ...hours, days: [0.5] } },
    { hours: { ...hours, days: "0" } },
    { hours: { ...hours, start: null } },
    { hours: { ...hours, end: "16:00:00" } },
    { hours: { ...hours, end: "07:00" } },
    { hours: "all day" },
  ];
  assert.equal(detourInEffect(routeDetour([], { hours }), now), true);
  for (const changes of cases) assert.equal(detourInEffect(routeDetour([], changes), now), false, JSON.stringify(changes));
});

test("a detour is drawn only where its bypassed stops run unbroken, once, through the direction", () => {
  const now = new Date("2026-12-14T17:00:00Z");
  const stops = direction(["10", "11", "12", "13", "14", "11", "15"]);
  assert.deepEqual(diagramSpans([routeDetour(["12", "13"])], stops, now), [{ first: 2, last: 3, labels: ["Detour"], paths: [] }]);
  assert.deepEqual(diagramSpans([routeDetour(["10"])], stops, now), [{ first: 0, last: 0, labels: ["Detour"], paths: [] }]);
  assert.deepEqual(diagramSpans([routeDetour(["14", "11", "15"])], stops, now), [{ first: 4, last: 6, labels: ["Detour"], paths: [] }]);
  const cases = [null, undefined, [], ["11"], ["12", "14"], ["13", "12"], ["99"], [12], "12"];
  for (const ids of cases) assert.deepEqual(diagramSpans([routeDetour(ids)], stops, now), [], JSON.stringify(ids));
  assert.deepEqual(diagramSpans(null, stops, now), []);
  assert.deepEqual(diagramSpans([routeDetour(["12"])], { direction_id: 0, stops: null }, now), []);
});

test("detours whose stretches overlap or touch join, in stop order, and others stay apart", () => {
  const now = new Date("2026-12-14T17:00:00Z");
  const stops = direction(["10", "11", "12", "13", "14", "15", "16", "17", "18"]);
  const via = (street) => [{ turn: "left", street }];
  const spans = diagramSpans(
    [
      routeDetour(["17"], { route_steps: via("D St") }),
      routeDetour(["13", "14"], { route_steps: via("B St") }),
      routeDetour(["11", "12"], { route_steps: via("A St") }),
      routeDetour(["14", "15"], { route_steps: via("C St") }),
    ],
    stops,
    now,
  );
  assert.deepEqual(spans, [
    { first: 1, last: 5, labels: ["Detour via A St", "Detour via B St", "Detour via C St"], paths: [] },
    { first: 7, last: 7, labels: ["Detour via D St"], paths: [] },
  ]);
});

const ROUTE_16 = JSON.parse(
  readFileSync(new URL("../fixtures/detours-route-bus-16/20261214T151158Z.json", import.meta.url), "utf8"),
);
const ROUTE_16_TAKEN = new Date("2026-12-14T15:11:58Z");
const positionIn = (detail, directionId, stopId) =>
  routeDirections(detail).find((d) => d.direction_id === directionId).stops.find((s) => s.stop_id === stopId).position;

test("the real route 16 closure at Broad & Erie is near the northbound stop there, and only for northbound", () => {
  const northbound = positionIn(ROUTE_16, 1, "30285");
  const southbound = positionIn(ROUTE_16, 0, "29964");
  assert.deepEqual(stopClosurePlaces(ROUTE_16.detours, 1, northbound, ROUTE_16_TAKEN), ["Broad & Erie"]);
  // 12 m from the closure, but the closure is northbound's.
  assert.deepEqual(stopClosurePlaces(ROUTE_16.detours, 0, southbound, ROUTE_16_TAKEN), []);
  assert.deepEqual(stopClosurePlaces(ROUTE_16.detours, 1, northbound, new Date("2027-05-01T12:00:00Z")), []);
  assert.deepEqual(stopClosurePlaces(ROUTE_16.detours, 1, null, ROUTE_16_TAKEN), []);
});

test("a closure is near a stop within 40 m, in its own direction, in effect, at a readable point", () => {
  const now = new Date("2026-12-14T17:00:00Z");
  const stop = [-75.16, 40.0];
  // Metres north of the stop, as a closure's start_point.
  const north = (m) => ({ lon: -75.16, lat: 40.0 + m / METRES_PER_DEGREE_LAT });
  const closure = (changes = {}) => routeDetour(null, { kind: "stop_closure", location_start: "Broad & Erie", start_point: north(30), ...changes });
  const places = (detours, directionId = 0) => stopClosurePlaces(detours, directionId, stop, now);
  assert.deepEqual(places([closure()]), ["Broad & Erie"]);
  assert.deepEqual(places([closure({ start_point: north(39.5) })]), ["Broad & Erie"]);
  assert.deepEqual(places([closure({ start_point: north(40.5) })]), []);
  // East, where a degree of longitude is shorter.
  assert.deepEqual(places([closure({ start_point: { lon: -75.16 + 39.5 / (METRES_PER_DEGREE_LON_AT_EQUATOR * Math.cos((40 * Math.PI) / 180)), lat: 40 } })]), ["Broad & Erie"]);
  const leftOff = [
    { kind: "detour" },
    { direction_id: 1 },
    { direction_id: null },
    { start_point: null },
    { start_point: { lon: -75.16, lat: null } },
    { start_point: { lon: "-75.16", lat: 40 } },
    { end: "2026-12-01T00:00:00-05:00" },
    { hours: { days: [5], start: "07:00", end: "09:00" } },
  ];
  for (const changes of leftOff) assert.deepEqual(places([closure(changes)]), [], JSON.stringify(changes));
  assert.deepEqual(places([closure()], null), []);
  // A closure with no direction says nothing of a row with none.
  assert.deepEqual(places([closure({ direction_id: null })], null), []);
  assert.deepEqual(
    places([closure(), closure({ location_start: " Broad & Erie " }), closure({ location_start: "Germantown & Erie" }), closure({ location_start: " " }), closure({ location_start: null })]),
    ["Broad & Erie", "Germantown & Erie", null],
  );
  assert.deepEqual(places(null), []);
});

test("a stop's detours are those whose own stretch skips it, one notice each", () => {
  const directions = routeDirections(ROUTE_47);
  const real = (dir, id, now = ROUTE_47_TAKEN) => stopDetourNotices(ROUTE_47.detours, directions, dir.direction_id, id, now);
  const [notice] = detourNotices(ROUTE_47.detours, directions, ROUTE_47_TAKEN);
  // 6th St & Venango St and 6th St & Glenwood Av, then 6th St & Erie Av, where the branch leaves.
  assert.deepEqual(real(SOUTHBOUND, "16260"), [notice]);
  assert.deepEqual(real(SOUTHBOUND, SOUTHBOUND.stops[29].stop_id), [notice]);
  assert.deepEqual(real(SOUTHBOUND, SOUTHBOUND.stops[26].stop_id), []);
  assert.deepEqual(real(NORTHBOUND, "16260"), []);
  assert.deepEqual(real(SOUTHBOUND, "16260", new Date("2027-02-01T17:00:00Z")), []);

  const now = new Date("2026-12-14T17:00:00Z");
  const stops = [direction(["10", "11", "12", "13", "14", "15", "16", "17", "18"])];
  const via = (street) => [{ turn: "left", street }];
  const detours = [
    routeDetour(["17"], { route_steps: via("D St") }),
    routeDetour(["13", "14"], { route_steps: via("B St") }),
    routeDetour(["11", "12"], { route_steps: via("A St") }),
    routeDetour(["14", "15"], { route_steps: via("C St") }),
    routeDetour(["17", "18"], { route_steps: via("D St") }),
  ];
  const cases = [
    ["10", []],
    ["12", ["via A St"]],
    ["13", ["via B St"]],
    ["14", ["via B St", "via C St"]],
    ["16", []],
    ["17", ["via D St", "via D St"]],
    ["99", []],
  ];
  const vias = (...args) => stopDetourNotices(...args).map((n) => n.via);
  for (const [id, labels] of cases) assert.deepEqual(vias(detours, stops, 0, id, now), labels, id);
  assert.deepEqual(vias(detours, stops, 1, "12", now), []);
  assert.deepEqual(vias(undefined, stops, 0, "12", now), []);
  assert.deepEqual(vias(detours, null, 0, "12", now), []);
  assert.deepEqual(vias(detours, [{ direction_id: 0, stops: null }], 0, "12", now), []);
});

test("a span keeps each of its detours' readable paths, in stop order", () => {
  const now = new Date("2026-12-14T17:00:00Z");
  const stops = direction(["10", "11", "12", "13", "14", "15"]);
  const a = [[-75.1388, 40.0077], [-75.1319, 40.0068], [-75.1401, 40.002]];
  const b = [[-75.1321, 40.0046], [-75.1332, 40.0045]];
  const spans = diagramSpans(
    [
      routeDetour(["13"], { path: b }),
      routeDetour(["11", "12"], { path: a }),
      routeDetour(["14"], { path: [[-75.1321, 40.0046]] }),
      routeDetour(["14"], { path: [[-75.1321, 40.0046], [-75.1332, null]] }),
      routeDetour(["14"], { path: [[-75.1321, 40.0046], [-75.1332, 91]] }),
      routeDetour(["14"], { path: { type: "LineString", coordinates: b } }),
    ],
    stops,
    now,
  );
  assert.deepEqual(spans.map((s) => s.paths), [[a, b]]);
  assert.equal(spans[0].labels.length, 6);
});

test("a detour's label names the streets it takes off its route", () => {
  const now = new Date("2026-12-14T17:00:00Z");
  const label = (route_steps) => diagramSpans([routeDetour(["11"], { route_steps })], direction(["10", "11"]), now)[0].labels[0];
  const step = (turn, street) => ({ turn, street });
  const cases = [
    [[step("via", "Broad St"), step("left", "Erie Ave"), step("right", "Broad St")], "Detour via Erie Av"],
    [[step("via", "Broad St"), step("left", "Erie Ave"), step("right", "17th St")], "Detour via Erie Av and 17th St"],
    [[step("left", "Erie Ave"), step("right", "2nd St"), step("right", "Avenue of the Arts")], "Detour via Erie Av, 2nd St and Avenue of the Arts"],
    [[step("via", "Broad St"), step("left", "Erie Ave"), step("left", "Erie Ave")], "Detour via Erie Av"],
    [[step("via", "Broad St"), step("right", "Broad St")], "Detour"],
    [[step("via", "Broad St")], "Detour"],
    [[step("left", "Erie Ave"), step("right", "  ")], "Detour"],
    [[step("left", "Erie Ave"), { turn: "right" }], "Detour"],
    [[], "Detour"],
    [null, "Detour"],
  ];
  for (const [steps, expected] of cases) assert.equal(label(steps), expected, JSON.stringify(steps));
});

const ROUTE_23 = JSON.parse(readFileSync(new URL("../fixtures/detours-route-bus-23/20261214T143904Z.json", import.meta.url), "utf8"));
/** skippedPieces()'s features as `[direction_id, skipped, how many points]`. */
const pieces = (collection) => collection.features.map((f) => [f.properties.direction_id, f.properties.skipped, f.geometry.coordinates.length]);

test("skippedPieces cuts out the stretch each detour in effect skips, in its own direction only", () => {
  const lines = routeLines(ROUTE_23);
  // 10:00 in Philadelphia: only the 8th and Susquehanna detour; 16:00: the Germantown Av one too.
  const morning = skippedPieces(lines, ROUTE_23.detours, new Date("2026-12-14T15:00:00Z"));
  assert.deepEqual(pieces(morning), [[0, false, 60], [0, true, 4], [0, false, 12], [1, false, 63]]);
  assert.deepEqual(morning.features[1].geometry.coordinates, [
    [-75.14823279673293, 39.990528982216105],
    [-75.14824, 39.99048],
    [-75.14934, 39.98539],
    [-75.14934603979117, 39.985390827105164],
  ]);
  assert.deepEqual(pieces(skippedPieces(lines, ROUTE_23.detours, new Date("2026-12-14T21:00:00Z"))), [
    [0, false, 19], [0, true, 7], [0, false, 38], [0, true, 4], [0, false, 12], [1, false, 63],
  ]);
  // After the long one ends, nothing is cut.
  assert.deepEqual(pieces(skippedPieces(lines, ROUTE_23.detours, new Date("2027-01-02T15:00:00Z"))), [[0, false, 72], [1, false, 63]]);
});

test(`skippedPieces leaves the line solid when an end is more than ${SKIP_MATCH_METRES} m off it, or the ends run backwards`, () => {
  const lines = routeLines(ROUTE_23);
  const now = new Date("2026-12-14T15:00:00Z");
  const [long] = ROUTE_23.detours;
  const metresEast = (m) => m / (METRES_PER_DEGREE_LON_AT_EQUATOR * Math.cos((39.99 * Math.PI) / 180));
  const moved = (m) => [{ ...long, skipped: [[long.skipped[0][0] + metresEast(m), long.skipped[0][1]], ...long.skipped.slice(1)] }];
  // 10th St runs a little west of north here, so 25 m east is under 30 m from it and 40 m east is over.
  assert.deepEqual(pieces(skippedPieces(lines, moved(25), now)), [[0, false, 60], [0, true, 4], [0, false, 12], [1, false, 63]]);
  assert.deepEqual(pieces(skippedPieces(lines, moved(40), now)), [[0, false, 72], [1, false, 63]]);
  assert.deepEqual(pieces(skippedPieces(lines, [{ ...long, skipped: [...long.skipped].reverse() }], now)), [[0, false, 72], [1, false, 63]]);
  assert.deepEqual(pieces(skippedPieces(lines, [{ ...long, direction_id: null }], now)), [[0, false, 72], [1, false, 63]]);
  assert.deepEqual(pieces(skippedPieces(lines, null, now)), [[0, false, 72], [1, false, 63]]);
});

const ROUTE_56 = JSON.parse(readFileSync(new URL("../fixtures/detours-route-bus-56/20261214T143904Z.json", import.meta.url), "utf8"));
/** Monday 14 December, 3 pm in Philadelphia: route 23's evening detours and route 56's weekday ones are on. */
const MONDAY_3PM = new Date("2026-12-14T20:00:00Z");

test("the real route 47 detour's notice: its direction, streets, end, SEPTA's words and the stops it bypasses", () => {
  assert.deepEqual(detourNotices(ROUTE_47.detours, routeDirections(ROUTE_47), ROUTE_47_TAKEN), [
    {
      key: "fc49fb2c86c67bb5",
      direction_id: 0,
      title: "Southbound detour",
      via: "via Erie Av, 2nd St and Glenwood Av",
      when: "Until Jan 31, 2027",
      reason: "Construction",
      message: "24/7 until 1/31/2027, SB via 6th St, Left on Erie Ave, Right on 2nd St, Right on Glenwood Ave, Left on 6th St, Reg Rt",
      bypassed: ["16260", "16261", "26045"],
    },
  ]);
});

test("route 56's weekday detours aren't placed: daily hours in words, and no streets for the one that lists none", () => {
  assert.deepEqual(detourNotices(ROUTE_56.detours, routeDirections(ROUTE_56), MONDAY_3PM), [
    {
      key: "8d4620cf25a026e0",
      direction_id: 0,
      title: "Westbound detour",
      via: "via Harbison and Church",
      when: "Weekdays 8 am to midnight, until Dec 21, 5 pm",
      reason: "PECO",
      message: "Mon -Fri 8am -12am, 12/21/26, WB via Torresdale, Left on Harbison, Right on Church, Left on Torresdale, Reg Rt",
      bypassed: null,
    },
    {
      key: "0b0b7f39a56ec92a",
      direction_id: 1,
      title: "Eastbound detour",
      via: null,
      when: "Weekdays 8 am to midnight, until Dec 21, 5 pm",
      reason: "PECO",
      message: "Mon -Fri 8am -12am, 12/21/26, EB via Torresdale, Right on Church, Left on Aramingo/Harbison, Right on Torresdale, Reg Rt",
      bypassed: null,
    },
  ]);
  // Sunday: neither runs.
  assert.deepEqual(detourNotices(ROUTE_56.detours, routeDirections(ROUTE_56), new Date("2026-12-13T20:00:00Z")), []);
});

test("route 23 on Monday afternoon: each detour its own notice, in the file's order; a closure gives none", () => {
  const notices = detourNotices(ROUTE_23.detours, routeDirections(ROUTE_23), MONDAY_3PM);
  assert.deepEqual(
    notices.map((n) => [n.title, n.when, n.bypassed?.length ?? null]),
    [
      ["Southbound detour", "Until Dec 31, 4 pm", 3],
      ["Southbound detour", "Until Dec 14, 11 pm", 3],
      ["Northbound detour", "Until Dec 14, 11 pm", null],
    ],
  );
  // The evening's detours have ended by midnight.
  assert.deepEqual(detourNotices(ROUTE_23.detours, routeDirections(ROUTE_23), new Date("2026-12-15T05:00:00Z")).map((n) => n.key), ["28fed854562ddd38"]);
  assert.deepEqual(detourNotices(ROUTE_16.detours, routeDirections(ROUTE_16), ROUTE_16_TAKEN), []);
});

test("a notice's hours and end read in Philadelphia's words", () => {
  // Monday 3 pm unless given: a notice is made only while its detour runs.
  const when = (changes, at = "2026-12-14T20:00:00Z") => detourNotices([routeDetour(["a"], changes)], null, new Date(at))[0]?.when ?? "not in effect";
  // Monday 11 pm, Monday 3 pm, Saturday 10 am.
  assert.equal(when({ hours: { days: [5, 6, 0], start: "19:00", end: "06:00" } }, "2026-12-15T04:00:00Z"), "Mon, Sat, Sun 7 pm to 6 am, until Dec 31, 2027");
  assert.equal(when({ hours: { days: [0, 1, 2, 3, 4, 5, 6], start: "12:00", end: "17:30" } }), "Daily noon to 5:30 pm, until Dec 31, 2027");
  assert.equal(when({ hours: { days: [5, 6], start: "00:30", end: "12:30" } }, "2026-12-19T15:00:00Z"), "Weekends 12:30 am to 12:30 pm, until Dec 31, 2027");
  // All day, ending this year at the day's last minute, or at 5 am.
  assert.equal(when({ end: "2026-12-20T23:59:00-05:00" }), "Until Dec 20");
  assert.equal(when({ end: "2026-12-24T05:00:00-05:00" }), "Until Dec 24, 5 am");
  // Read in Philadelphia, not the device's zone: 11:30 pm on the 20th there is the 21st in Tokyo.
  assert.equal(when({ end: "2026-12-21T04:30:00Z" }), "Until Dec 20, 11:30 pm");
});

test("a notice's folded line is its streets, else its hours; unfolded, its reason, then its hours when the streets took the line", () => {
  const [westbound, eastbound] = detourNotices(ROUTE_56.detours, routeDirections(ROUTE_56), MONDAY_3PM);
  assert.deepEqual(noticeWords(westbound), { under: "via Harbison and Church", about: "PECO · Weekdays 8 am to midnight, until Dec 21, 5 pm" });
  assert.deepEqual(noticeWords(eastbound), { under: "Weekdays 8 am to midnight, until Dec 21, 5 pm", about: "PECO" });
  assert.deepEqual(noticeWords({ ...eastbound, reason: null }), { under: "Weekdays 8 am to midnight, until Dec 21, 5 pm", about: null });
  assert.deepEqual(noticeWords({ via: null, when: null, reason: null }), { under: null, about: null });
});

test("a detour with no direction listed, unreadable words, or not in effect", () => {
  const now = new Date("2026-12-14T20:00:00Z");
  const [unknown] = detourNotices([routeDetour(["a"], { direction_id: 5, source_key: "  ", reason: "", message: 7 })], [direction(["a"])], now);
  assert.deepEqual(unknown, { key: "0", direction_id: null, title: "Detour", via: null, when: "Until Dec 31, 2027", reason: null, message: null, bypassed: null });
  // A direction with no name still gives no direction word.
  assert.equal(detourNotices([routeDetour(["a"])], [{ ...direction(["a"]), name: null }], now)[0].title, "Detour");
  // Bypassed stops that don't run through the direction once aren't placed.
  assert.equal(detourNotices([routeDetour(["a", "c"])], [{ ...direction(["a", "b", "c"]), name: "Westbound" }], now)[0].bypassed, null);
  assert.deepEqual(detourNotices([routeDetour(["b", "c"])], [{ ...direction(["a", "b", "c"]), name: "Westbound" }], now)[0].bypassed, ["b", "c"]);
  // A closure, or a detour ended, gives none.
  assert.deepEqual(detourNotices([routeDetour(["a"], { kind: "stop_closure" }), routeDetour(["a"], { end: "2026-12-01T00:00:00-05:00" })], null, now), []);
  assert.deepEqual(detourNotices(null, null, now), []);
});
