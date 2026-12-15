process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/directions.js";
import { buildBody } from "../../worker/api.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";

// Imported after TZ is set: times.js makes its clock format on load.
const { framedStops, nearbyItemStops, nearbyItems, nearbyRoutes } = await import("../../web/nearby.js");
const { stopEntries } = await import("../../web/stop.js");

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
      [0, "NRG Station", "south", "140", "120 ft", null, "No live data", false],
      [1, "Fern Rock TC", "north", "32152", "110 ft", null, "No live data", false],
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
  assert.deepEqual(lines(items, "bus-B1"), [[null, "No live data"], [null, "No live data"]]);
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
