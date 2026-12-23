process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/lib/directions.js";
import { buildBody } from "../../worker/api.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";

// Imported after TZ is set: times.js makes its clock format on load.
const { framedStops, nearbyItemStops, nearbyItems, nearbyPlates, nearbyRoutes, parsePlateId } = await import("../../web/lib/nearby.js");
const { THEMES } = await import("../../web/lib/theme.js");
const { stopEntries } = await import("../../web/lib/stop.js");
const { lastTimedStops, readTimetable } = await import("../../web/lib/timetable.js");

const fixture = (path) => new URL(`../fixtures/${path}`, import.meta.url);
const json = (path) => JSON.parse(readFileSync(fixture(path), "utf8"));
const RUN = "20261214T143904Z";

const tripFeed = decodeTripUpdates(new Uint8Array(readFileSync(fixture("trip-updates/20261212T213011Z.pb"))));
const vehicleFeed = decodeVehiclePositions(new Uint8Array(readFileSync(fixture("vehicle-positions/20261212T213011Z.pb"))));
const NOW = new Date(tripFeed.header.timestamp * 1000);
const POSITIONED = new Set(vehicleFeed.vehicles.filter((v) => v.lon !== null && v.lat !== null).map((v) => v.vehicle_id));
const ROUTES = json(`detours-routes/${RUN}.json`);
const ENTRIES = stopEntries(json(`detours-stops/${RUN}.geojson`));
const FILES = new Map([
  ...["bus-23", "bus-53", "bus-56", "bus-B1"].map((key) => [key, json(`detours-route-${key}/${RUN}.json`)]),
  ["bus-16", json("detours-route-bus-16/20261214T151158Z.json")],
]);
const DETOURS = new Map([...FILES].map(([key, file]) => [key, file.detours]));
const ERIE_AND_BROAD = [-75.151, 40.0095];

const arrivalsAt = (stopIds) => buildBody({ kind: "arrivals", feed: "trips", stopIds }, tripFeed).body.arrivals;

/** The items at Erie & Broad, with the 81 loading and the 71 failed. */
function itemsAtErie({ timesKnown = true } = {}) {
  const listed = nearbyRoutes(ENTRIES, ERIE_AND_BROAD).filter((r) => ["bus-23", "bus-16", "bus-56", "bus-81", "bus-71", "bus-B1"].includes(r.key));
  const directions = new Map([...[...FILES].map(([key, file]) => [key, routeDirections(file)]), ["bus-71", null]]);
  const ids = nearbyItemStops(listed, directions, ERIE_AND_BROAD).map((s) => s.stop_id);
  return nearbyItems({
    listed,
    position: ERIE_AND_BROAD,
    routes: ROUTES,
    directions,
    detours: DETOURS,
    arrivals: timesKnown ? arrivalsAt(ids) : [],
    timesKnown,
    positioned: POSITIONED,
    now: NOW,
  });
}

/** An item as [key, badge label, state, lines], each line as [direction_id, destination, compass, stop_id, distance, next, reason, closed]. */
const compact = (items) =>
  items.map((item) => [
    item.key,
    item.badge.label,
    item.state,
    item.lines.map((l) => [
      l.direction_id,
      l.destination,
      l.compass,
      l.stop_id,
      l.distance,
      l.display.next === null ? null : `${l.display.next.value}${l.display.next.unit ? ` ${l.display.next.unit}` : ""}${l.display.next.follow ? ` /${l.display.next.follow}` : ""}`,
      l.display.reason?.text ?? null,
      l.closed,
    ]),
  ]);

test("nearbyItems gives each route a line per direction at its nearest stop, with its next time there", () => {
  // Times as stop.test.js has them at 21260 and 21261: 272 s is 4 min, 346 s is 5 min and 3819 has no position.
  assert.deepEqual(compact(itemsAtErie()), [
    ["bus-23", "23", "ready", [
      [0, "11th-Market", "south", "31613", "40 ft", "25 min /3323", null, false],
      [1, "Chestnut Hill", "north", "1188", "200 ft", "13 min /3303", null, false],
    ]],
    ["bus-16", "16", "ready", [
      [0, "City Hall", "south", "29964", "90 ft", "Due /3251", null, false],
      [1, "Cheltenham-Ogontz", "north", "30285", "50 ft", "Due /3308", null, true],
    ]],
    ["bus-56", "56", "ready", [
      [0, "23rd-Venango & Bakers Centre", "west", "21261", "130 ft", "5 min", null, false],
      [1, "Torresdale-Cottman", "east", "21260", "160 ft", "4 min /3237", null, false],
    ]],
    ["bus-81", "81", "loading", []],
    ["bus-71", "71", "failed", []],
    ["bus-B1", "B1", "ready", [
      [0, "NRG Station", "south", "140", "120 ft", null, "No times", false],
      [1, "Fern Rock TC", "north", "32152", "110 ft", null, "No times", false],
    ]],
  ]);
});

test("nearbyItems gives the route's long name, and each direction's name and stop name, for the opened item", () => {
  const item = itemsAtErie().find((i) => i.key === "bus-56");
  assert.equal(item.long_name, "23rd-Venango to Torresdale-Cottman");
  assert.deepEqual(
    item.lines.map((l) => [l.name, l.stop_name]),
    [
      ["Westbound", "Erie Av & Germantown Av"],
      ["Eastbound", "Erie Av & Broad St"],
    ],
  );
  const blank = ROUTES.map((r) => (r.key === "bus-56" ? { ...r, long_name: "  " } : r));
  const items = nearbyItems({
    listed: [{ key: "bus-56" }],
    position: ERIE_AND_BROAD,
    routes: blank,
    directions: new Map(),
    detours: DETOURS,
    arrivals: [],
    timesKnown: false,
    positioned: POSITIONED,
    now: NOW,
  });
  assert.deepEqual(items.map((i) => [i.key, i.long_name, i.state]), [["bus-56", null, "loading"]]);
});

test("nearbyItems shows no time or reason before the arrivals come, but a route with no live data says so", () => {
  const lines = (items, key) => compact(items).find(([k]) => k === key)[3].map((l) => [l[5], l[6]]);
  const items = itemsAtErie({ timesKnown: false });
  assert.deepEqual(lines(items, "bus-56"), [[null, null], [null, null]]);
  assert.deepEqual(lines(items, "bus-B1"), [[null, "No times"], [null, "No times"]]);
});

test("nearbyItems adds a route's timetable times where it is given its timetable, and to no other route", () => {
  const run = "20261216T221628Z";
  const saved = decodeTripUpdates(new Uint8Array(readFileSync(fixture(`trip-updates/${run}.pb`))));
  const { arrivals, trips } = buildBody({ kind: "arrivals", feed: "trips", stopIds: ["21260", "21261"], routeIds: ["53"] }, saved).body;
  const now = saved.header.timestamp;
  const times = (extra) =>
    nearbyItems({
      listed: [{ key: "bus-53" }, { key: "bus-56" }],
      position: ERIE_AND_BROAD,
      routes: ROUTES,
      directions: new Map([...FILES].map(([key, file]) => [key, routeDirections(file)])),
      detours: DETOURS,
      arrivals,
      timesKnown: true,
      positioned: POSITIONED,
      now: new Date(now * 1000),
      ...extra,
    }).map((item) => [item.key, item.lines.map(({ display: { next, later } }) => [next, ...later].map((t) => `${t.value} ${t.unit}`))]);
  const R56 = ["bus-56", [["3 min", "17 min", "39 min"], ["3 min", "10 min", "16 min", "26 min", "37 min"]]];
  assert.deepEqual(times({}), [["bus-53", [["4 min", "37 min"], ["9 min", "29 min", "6:26 sched."]]], R56]);
  const timetables = new Map([["bus-53", [readTimetable(json(`detours-timetable-bus-53/${run}.json`), "2026-12-16", "v202611220")]]]);
  // Westbound without the 5:32, which the feed has as cancelled; eastbound with a bus before the feed's 6:26.
  assert.deepEqual(times({ timetables, feed: { time: now, last: lastTimedStops(trips) } }), [["bus-53", [["4 min", "37 min", "6:12 sched."], ["9 min", "29 min", "6:05 sched."]]], R56]);
});

test("nearbyItemStops lists each loaded direction's nearest stop once", () => {
  const listed = [{ key: "bus-56" }, { key: "bus-53" }, { key: "bus-81" }];
  const directions = new Map([...FILES].map(([key, file]) => [key, routeDirections(file)]));
  // The 53 and 56 share both stops at Erie & Broad; the 81 isn't loaded.
  const stops = nearbyItemStops(listed, directions, ERIE_AND_BROAD).map((s) => ({ ...s, metres: Math.round(s.metres * 10) / 10 }));
  assert.deepEqual(stops, [
    { stop_id: "21261", name: "Erie Av & Germantown Av", position: [-75.150671, 40.009233], metres: 40.8 },
    { stop_id: "21260", name: "Erie Av & Broad St", position: [-75.151439, 40.009208], metres: 49.5 },
  ]);
});

/** Plates as [stop_id, side, badge labels, more, faded, order]. */
const platesOf = (collection) =>
  collection.features.map(({ properties: p }) => {
    const spec = parsePlateId(p.image);
    return [p.stop_id, p.side, spec.badges.map((b) => b.label), spec.more, p.faded, p.order];
  });

function platesAtErie(open) {
  const listed = nearbyRoutes(ENTRIES, ERIE_AND_BROAD).filter((r) => ["bus-23", "bus-16", "bus-56", "bus-81", "bus-71", "bus-B1"].includes(r.key));
  const directions = new Map([...[...FILES].map(([key, file]) => [key, routeDirections(file)]), ["bus-71", null]]);
  return nearbyPlates(THEMES.light, itemsAtErie(), nearbyItemStops(listed, directions, ERIE_AND_BROAD), ERIE_AND_BROAD, open);
}

test("nearbyPlates puts a plate at each listed stop, holding the routes whose nearest stop it is, nearest on top", () => {
  // Every stop is south of the rider; sides checked against the route files' coordinates.
  assert.deepEqual(platesOf(platesAtErie(null)), [
    ["31613", "se", ["23"], 0, false, 8],
    ["30285", "sw", ["16"], 0, false, 7],
    ["29964", "sw", ["16"], 0, false, 6],
    ["32152", "sw", ["B1"], 0, false, 5],
    ["140", "sw", ["B1"], 0, false, 4],
    ["21261", "se", ["56"], 0, false, 3],
    ["21260", "sw", ["56"], 0, false, 2],
    ["1188", "se", ["23"], 0, false, 1],
  ]);
  assert.deepEqual(platesAtErie(null).features[0].geometry, { type: "Point", coordinates: [-75.150954, 40.009403] });
});

test("nearbyPlates shows the opened route's badge alone at its stops, on top, and fades the rest", () => {
  assert.deepEqual(platesOf(platesAtErie("bus-56")), [
    ["31613", "se", ["23"], 0, true, 8],
    ["30285", "sw", ["16"], 0, true, 7],
    ["29964", "sw", ["16"], 0, true, 6],
    ["32152", "sw", ["B1"], 0, true, 5],
    ["140", "sw", ["B1"], 0, true, 4],
    ["21261", "se", ["56"], 0, false, 11],
    ["21260", "sw", ["56"], 0, false, 10],
    ["1188", "se", ["23"], 0, true, 1],
  ]);
});

test("nearbyPlates holds 3 badges then counts the rest, in the list's order, and leaves off a route it can't colour", () => {
  const badge = (label, color = "#1A1818") => ({ key: `bus-${label}`, label, color, text_color: color === null ? null : "#FFFFFF", faded: false });
  const item = (label, color) => ({ key: `bus-${label}`, badge: badge(label, color), lines: [{ stop_id: "9" }] });
  const items = [item("4"), item("16"), item("Q", null), item("71"), item("81"), item("53")];
  const stops = [{ stop_id: "9", position: [-75.1515, 40.0099], metres: 50 }];
  assert.deepEqual(platesOf(nearbyPlates(THEMES.light, items, stops, ERIE_AND_BROAD, null)), [["9", "nw", ["4", "16", "71"], 2, false, 1]]);
  // An opened route at a busy stop shows alone.
  assert.deepEqual(platesOf(nearbyPlates(THEMES.light, items, stops, ERIE_AND_BROAD, "bus-81")), [["9", "nw", ["81"], 0, false, 2]]);
  // A route whose two directions share the stop, as the 71 does at Broad-Erie, shows once.
  const both = { ...item("71"), lines: [{ stop_id: "9" }, { stop_id: "9" }] };
  assert.deepEqual(platesOf(nearbyPlates(THEMES.light, [both, item("4")], stops, ERIE_AND_BROAD, null)), [["9", "nw", ["71", "4"], 0, false, 1]]);
  // A stop whose only route has no colours has no plate.
  assert.deepEqual(nearbyPlates(THEMES.light, [item("Q", null)], stops, ERIE_AND_BROAD, null).features, []);
});

test("framedStops keeps the stops within 400 m, or all when none is", () => {
  const stop = (stop_id, metres) => ({ stop_id, metres });
  assert.deepEqual(framedStops([stop("1", 40), stop("2", 620), stop("3", 400)]), [stop("1", 40), stop("3", 400)]);
  assert.deepEqual(framedStops([stop("1", 1700), stop("2", 450)]), [stop("1", 1700), stop("2", 450)]);
  assert.deepEqual(framedStops([]), []);
});

test("nearbyItems takes the direction's own row where both directions share the nearest stop", () => {
  // Eastbound made to list Erie Av & Germantown Av, where only westbound trips have times.
  const [west, east] = routeDirections(FILES.get("bus-56"));
  const shared = west.stops.find((s) => s.stop_id === "21261");
  const directions = new Map([["bus-56", [west, { ...east, stops: [shared, ...east.stops] }]]]);
  const items = nearbyItems({
    listed: [{ key: "bus-56" }],
    position: ERIE_AND_BROAD,
    routes: ROUTES,
    directions,
    detours: DETOURS,
    arrivals: arrivalsAt(["21261"]),
    timesKnown: true,
    positioned: POSITIONED,
    now: NOW,
  });
  assert.deepEqual(compact(items)[0][3], [
    [0, "23rd-Venango & Bakers Centre", "west", "21261", "130 ft", "5 min", null, false],
    [1, "Torresdale-Cottman", "east", "21261", "130 ft", null, "No live time", false],
  ]);
});

test("nearbyItems leaves out a route routes.json doesn't list, and a direction with no placed stop", () => {
  const directions = new Map([["bus-56", routeDirections(FILES.get("bus-56")).map((d) => (d.direction_id === 0 ? { ...d, stops: [] } : d))]]);
  const items = nearbyItems({
    listed: [{ key: "bus-56" }, { key: "bus-99999" }],
    position: ERIE_AND_BROAD,
    routes: ROUTES,
    directions,
    detours: DETOURS,
    arrivals: [],
    timesKnown: true,
    positioned: POSITIONED,
    now: NOW,
  });
  assert.deepEqual(items.map((i) => [i.key, i.lines.map((l) => l.direction_id)]), [["bus-56", [1]]]);
});
