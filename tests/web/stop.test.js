process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/lib/directions.js";
import { listedOnce, routeBadge } from "../../web/lib/routes.js";
import { buildBody } from "../../worker/api.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";

// Imported after TZ is set: times.js makes its clock format on load.
const { NO_LIVE_DATA, routeNote, rowDisplay, stopEntries, stopParam, stopNotices, stopRouteKeys, stopRows, withStop } = await import("../../web/lib/stop.js");
const { ROW_TIMES, lastTimedStops, readTimetable } = await import("../../web/lib/timetable.js");
const { clockTime } = await import("../../web/lib/times.js");

const fixture = (path) => new URL(`../fixtures/${path}`, import.meta.url);
const json = (path) => JSON.parse(readFileSync(fixture(path), "utf8"));
const RUN = "20261214T143904Z";

const tripFeed = decodeTripUpdates(new Uint8Array(readFileSync(fixture("trip-updates/20261212T213011Z.pb"))));
const vehicleFeed = decodeVehiclePositions(new Uint8Array(readFileSync(fixture("vehicle-positions/20261212T213011Z.pb"))));
const NOW = tripFeed.header.timestamp;
const POSITIONED = new Set(vehicleFeed.vehicles.filter((v) => v.lon !== null && v.lat !== null).map((v) => v.vehicle_id));
const ROUTES = json(`detours-routes/${RUN}.json`);
const ENTRIES = stopEntries(json(`detours-stops/${RUN}.geojson`));
const FILES = new Map([
  ...["bus-23", "bus-53", "bus-56", "bus-B1", "bus-B2", "bus-B3"].map((key) => [key, json(`detours-route-${key}/${RUN}.json`)]),
  ["bus-47", json("detours-route-bus-47/20261214T041848Z.json")],
  ["bus-16", json("detours-route-bus-16/20261214T151158Z.json")],
]);
const DIRECTIONS = new Map([...FILES].map(([key, file]) => [key, routeDirections(file)]));
const DETOURS = new Map([...FILES].map(([key, file]) => [key, file.detours]));
// Route 47's southbound detour past 6th St & Venango St is in effect.
const AT = new Date(NOW * 1000);
// After that detour ends.
const AFTER = new Date("2027-02-01T12:00:00-05:00");

const arrivalsAt = (stopId) => buildBody({ kind: "arrivals", feed: "trips", stopIds: [stopId] }, tripFeed).body.arrivals;

/** stopRows() over the fixtures, the stop placed as stops.geojson has it, with any argument replaced. */
const rowsWith = (args) =>
  stopRows({
    position: ENTRIES.get(args.stopId)?.position ?? null,
    routes: ROUTES,
    directions: DIRECTIONS,
    detours: DETOURS,
    positioned: POSITIONED,
    now: AT,
    ...args,
  });

/** The panel's rows at a fixture stop, each as [key, direction_id, name, destination, state, times as "<seconds ahead>/<vehicle>" with "*" for a dot, "sched " before a scheduled one]. */
function rowsAt(stopId, { directions = DIRECTIONS, arrivals = arrivalsAt(stopId) } = {}) {
  const keys = stopRouteKeys({ stopId, entry: ENTRIES.get(stopId), arrivals, routes: ROUTES });
  return rowsWith({ stopId, keys, directions, arrivals }).map((r) => [
    r.key,
    r.direction_id,
    r.name,
    r.destination,
    r.state,
    r.times.map((t) => `${t.scheduled ? "sched " : ""}${t.at - NOW}/${t.vehicle_id}${t.dot ? "*" : ""}`),
  ]);
}

test("the stop in the panel is read from and written to the address, beside the route and direction", () => {
  assert.equal(stopParam("?route=bus-47&dir=1&stop=16260"), "16260");
  assert.equal(stopParam("?route=bus-47"), null);
  assert.equal(stopParam("?stop="), null);
  assert.equal(withStop("?route=bus-47&dir=1", "16260"), "?route=bus-47&dir=1&stop=16260");
  assert.equal(withStop("?route=bus-47&dir=1&stop=16260", null), "?route=bus-47&dir=1");
  assert.equal(withStop("?stop=16260", "21260"), "?stop=21260");
  assert.equal(withStop("?stop=16260", null), "");
});

test("the bus feed's stops are read from stops.geojson, by id", () => {
  assert.equal(ENTRIES.size, 13_424);
  assert.deepEqual(ENTRIES.get("21260"), {
    stop_id: "21260",
    name: "Erie Av & Broad St",
    wheelchair: true,
    position: [-75.151439, 40.009208],
    routes: ["bus-53", "bus-56"],
  });
  assert.deepEqual(ENTRIES.get("140"), {
    stop_id: "140",
    name: "Erie",
    wheelchair: false,
    position: [-75.15125, 40.009234],
    routes: ["bus-B1", "bus-B2", "bus-B3"],
  });
});

test("a stop listed twice is left out, and a missing field is null or empty", () => {
  const point = (properties, coordinates = [-75.15, 40.01]) => ({ type: "Feature", geometry: { type: "Point", coordinates }, properties });
  const entries = stopEntries({
    features: [
      point({ feed: "bus", stop_id: "21260", name: "Erie Av & Broad St - FS", routes: "bus-53" }),
      point({ feed: "bus", stop_id: "21260", name: "Erie Av & Broad St - NS", routes: "bus-56" }),
      point({ feed: "rail", stop_id: "90001", name: "Erie", routes: "rail-CHE" }),
      point({ feed: "bus", stop_id: "16260", name: "", wheelchair: "yes", routes: " bus-47 ,,bus-4" }, [-75.14, 95]),
      point({ feed: "bus", stop_id: "", name: "No id" }),
      { type: "Feature", geometry: null, properties: { feed: "bus", stop_id: "31613" } },
      null,
    ],
  });
  assert.deepEqual(
    [...entries],
    [
      ["16260", { stop_id: "16260", name: null, wheelchair: null, position: null, routes: ["bus-47", "bus-4"] }],
      ["31613", { stop_id: "31613", name: null, wheelchair: null, position: null, routes: [] }],
    ],
  );
  assert.equal(stopEntries(null).size, 0);
});

test("a stop's routes are those it lists, then any other with a running trip's visit there", () => {
  const keysAt = (stopId, entry, arrivals) => stopRouteKeys({ stopId, entry, arrivals, routes: ROUTES });
  // stops.geojson leaves route 81 out at Wissahickon Av & Kroc Center, though its trips serve it.
  assert.deepEqual(keysAt("31242", ENTRIES.get("31242"), arrivalsAt("31242")), ["bus-71", "bus-81"]);
  assert.deepEqual(keysAt("21260", null, arrivalsAt("21260")), ["bus-56", "bus-53"]);
  const visit = (fields) => ({ stop_id: "140", route_id: "47", direction_id: 0, trip_status: "SCHEDULED", ...fields });
  const arrivals = [
    visit({ route_id: "NOPE" }),
    visit({ trip_status: "CANCELED" }),
    visit({ stop_id: "141" }),
    visit({ direction_id: null }),
    null,
    visit({ route_id: "23", status: "SKIPPED" }),
  ];
  assert.deepEqual(keysAt("140", ENTRIES.get("140"), arrivals), ["bus-B1", "bus-B2", "bus-B3", "bus-23"]);
  assert.deepEqual(keysAt("140", null, null), []);
  // A route_id is joined in the bus feed only, and only when routes.json lists it, and its key, once.
  const copy = (from, key, route_id) => ({ ...ROUTES.find((r) => r.key === from), key, route_id });
  const routes = [...ROUTES, copy("bus-23", "bus-23-again", "23"), copy("bus-56", "bus-56", "56X")];
  const rail = ROUTES.find((r) => r.feed === "rail").route_id;
  const elsewhere = [rail, "23", "56", "56X", "47"].map((route_id) => visit({ route_id }));
  assert.deepEqual(stopRouteKeys({ stopId: "140", entry: null, arrivals: elsewhere, routes }), ["bus-47"]);
});

test("the routes with no live data are in neither feed, and every metro and trolley line in neither feed is listed", () => {
  const inFeeds = new Set([...tripFeed.trips, ...vehicleFeed.vehicles].map((x) => x.route_id));
  const busFeed = ROUTES.filter((r) => r.feed === "bus");
  for (const key of NO_LIVE_DATA) {
    const route = busFeed.find((r) => r.key === key);
    assert.ok(route && !inFeeds.has(route.route_id), key);
  }
  const railLike = busFeed.filter((r) => (r.mode === "metro" || r.mode === "trolley") && !inFeeds.has(r.route_id)).map((r) => r.key);
  assert.deepEqual(railLike.sort(), [...NO_LIVE_DATA].sort());
});

test("Erie Av & Broad St: a row per route serving it eastbound, soonest first, each time with its vehicle's dot", () => {
  assert.deepEqual(rowsAt("21260"), [
    ["bus-56", 1, "Eastbound", "Torresdale-Cottman", "times", ["272/3237*", "1490/3794*"]],
    ["bus-53", 1, "Eastbound", "Richmond-Westmoreland", "times", ["1260/3335*"]],
  ]);
});

test("Erie Av & Germantown Av: a time already past stays, and a vehicle with no position has no dot", () => {
  assert.deepEqual(rowsAt("21261"), [
    ["bus-53", 0, "Westbound", "Carpenter Station", "times", ["-52/3336*", "1728/3796*"]],
    ["bus-56", 0, "Westbound", "23rd-Venango & Bakers Centre", "times", ["346/3819", "1945/3311*"]],
  ]);
});

test("Germantown Av & Erie Av: a placeholder vehicle's time is scheduled, after the live ones, with no dot", () => {
  const arrivals = arrivalsAt("31613").filter((a) => a.vehicle_id !== "3808");
  assert.deepEqual(rowsAt("31613", { arrivals }), [
    ["bus-23", 0, "Southbound", "11th-Market", "times", ["1500/3323*", "1804/3778*", "sched 5275/block_3171_schedBasedVehicle"]],
  ]);
  // Once its time has passed, nothing says the trip is late, so it is dropped.
  const rows = rowsOf("31613", arrivals, new Date((NOW + 5276) * 1000));
  assert.deepEqual(rows[0].times.map((t) => t.vehicle_id), ["3323", "3778"]);
});

test("a row shows every live time, and scheduled ones after the last only up to three in all", () => {
  assert.equal(ROW_TIMES, 3);
  // The feed has a scheduled time at 5275 too, after three live ones.
  assert.deepEqual(rowsAt("31613"), [["bus-23", 0, "Southbound", "11th-Market", "times", ["1500/3323*", "1804/3778*", "2643/3808*"]]]);
  const row = (...times) =>
    rowsOf("21260", times.map(([ahead, scheduled]) => arrival("53", 1, { arrival: NOW + ahead, vehicle_id: scheduled ? "block_1_schedBasedVehicle" : "3336" })))
      .find((r) => r.key === "bus-53" && r.direction_id === 1)
      .times.map((t) => t.at - NOW);
  const [live, sched] = [false, true];
  assert.deepEqual(row([400, live], [300, live], [200, live], [100, live]), [100, 200, 300, 400]);
  assert.deepEqual(row([100, sched], [200, sched], [300, sched], [400, live], [500, sched]), [100, 200, 300, 400]);
  assert.deepEqual(row([100, live], [200, sched], [300, sched], [400, sched]), [100, 200, 300]);
  assert.deepEqual(row([100, sched], [200, sched], [300, sched], [400, sched]), [100, 200, 300]);
});

test("Aramingo Av & Venango St: route 25's scheduled trip comes before its live bus, and the row keeps its place among the live rows", () => {
  // Route 25's file isn't among the fixtures, so its row takes its direction from the visits alone.
  assert.deepEqual(rowsAt("24019"), [
    ["bus-53", 1, "Eastbound", "Richmond-Westmoreland", "times", ["1199/3299*"]],
    ["bus-25", 1, null, null, "times", ["sched 1212/block_2183_schedBasedVehicle", "2120/3522*"]],
  ]);
});

test("a row whose times are all scheduled follows the rows with a live time, however soon, and leads the rows with none", () => {
  const arrivals = [
    arrival("53", 1, { arrival: NOW + 120, vehicle_id: "block_1_schedBasedVehicle" }),
    arrival("56", 1, { arrival: NOW + 1800 }),
    arrival("47", 0, { status: "SKIPPED" }),
  ];
  const rows = rowsWith({ stopId: "21260", keys: ["bus-47", "bus-53", "bus-56"], arrivals });
  assert.deepEqual(
    rows.map((r) => [r.key, r.direction_id, r.state, r.times.map((t) => [t.at - NOW, t.scheduled, t.dot])]),
    [
      ["bus-56", 1, "times", [[1800, false, true]]],
      ["bus-53", 1, "times", [[120, true, false]]],
      ["bus-47", 0, "not-served", []],
    ],
  );
});

test("the B1's Erie station: each line's row says it has no live data", () => {
  assert.deepEqual(rowsAt("140"), [
    ["bus-B1", 0, "Southbound", "NRG Station", "no-live-data", []],
    ["bus-B2", 0, "Southbound", "Walnut-Locust", "no-live-data", []],
    ["bus-B3", 0, "Southbound", "8th St Station", "no-live-data", []],
  ]);
});

test("6th St & Venango St: every trip skips it, so it is not served", () => {
  assert.equal(arrivalsAt("16260").length, 73);
  assert.deepEqual(rowsAt("16260"), [["bus-47", 0, "Southbound", "Whitman Plaza", "not-served", []]]);
});

const VIA = "via Erie Av, 2nd St and Glenwood Av";

test("6th St & Venango St: route 47's detour in effect names its streets, and makes the row not served with no skips", () => {
  const summary = (rows) => rows.map((r) => [r.key, r.direction_id, r.state, r.detours.map((n) => n.via)]);
  assert.deepEqual(summary(rowsOf("16260")), [["bus-47", 0, "not-served", [VIA]]]);
  assert.deepEqual(summary(rowsOf("16260", [])), [["bus-47", 0, "not-served", [VIA]]]);
  // Once the detour ends, only the feed's skips make it not served.
  assert.deepEqual(summary(rowsOf("16260", arrivalsAt("16260"), AFTER)), [["bus-47", 0, "not-served", []]]);
  assert.deepEqual(summary(rowsOf("16260", [], AFTER)), [["bus-47", 0, "no-live-time", []]]);
});

test("a stop a detour bypasses keeps the feed's live times, with the detour under them", () => {
  const timed = arrival("47", 0, { stop_id: "16260", arrival: NOW + 240, vehicle_id: "3335" });
  const [row] = rowsOf("16260", [timed]);
  assert.deepEqual([row.state, row.times.map((t) => t.at - NOW), row.detours.map((n) => n.via)], ["times", [240], [VIA]]);
});

test("6th St & Venango St's panel has one notice, route 47's detour, whose streets lead and whose reason and SEPTA's words unfold", () => {
  assert.deepEqual(stopNotices(rowsOf("16260")), [
    {
      key: `bus-47 ${DETOURS.get("bus-47")[0].source_key}`,
      badge: routeBadge(ROUTES.find((r) => r.key === "bus-47")),
      title: "doesn't stop here",
      under: "Detour via Erie Av, 2nd St and Glenwood Av",
      about: "Construction · Until Jan 31, 2027",
      message: "24/7 until 1/31/2027, SB via 6th St, Left on Erie Ave, Right on 2nd St, Right on Glenwood Ave, Left on 6th St, Reg Rt",
      action: null,
    },
  ]);
  assert.deepEqual(stopNotices(rowsOf("16260", [], AFTER)), []);
});

test("a stop's notices go by route number then direction, whatever the rows' order, and one with no streets gives its hours", () => {
  const notice = (key, via) => ({ key, direction_id: 0, title: "", via, when: "Daily 8 am to 6 pm", reason: null, message: null, bypassed: ["1"] });
  const row = (key, label, direction_id, detours) => ({ key, badge: { label }, direction_id, detours });
  const rows = [
    row("bus-124", "124", 0, [notice("x", "via A St")]),
    row("bus-21", "21", 1, [notice("y", null)]),
    row("bus-9", "9", 0, []),
    row("bus-21", "21", 0, [notice("z", "via B St"), notice("w", "via C St")]),
  ];
  assert.deepEqual(stopNotices(rows).map((n) => [n.key, n.under, n.about]), [
    ["bus-21 z", "Detour via B St", "Daily 8 am to 6 pm"],
    ["bus-21 w", "Detour via C St", "Daily 8 am to 6 pm"],
    ["bus-21 y", "Daily 8 am to 6 pm", null],
    ["bus-124 x", "Detour via A St", "Daily 8 am to 6 pm"],
  ]);
});

test("a detour on a route with no live data makes its row not served, said before the arrivals come", () => {
  const southbound = DIRECTIONS.get("bus-B1").find((d) => d.direction_id === 0);
  const detours = new Map([["bus-B1", [{ ...DETOURS.get("bus-47")[0], bypassed_stops: ["140"] }]]]);
  assert.ok(southbound.stops.some((s) => s.stop_id === "140"));
  const [row] = rowsWith({ stopId: "140", keys: ["bus-B1"], detours, arrivals: [] });
  assert.deepEqual([row.state, row.detours.map((n) => n.via)], ["not-served", [VIA]]);
  assert.deepEqual(rowDisplay(row, NOW, false).reason, { text: "Not served", quiet: false });
  assert.deepEqual(rowDisplay({ ...row, key: "bus-47" }, NOW, false).reason, null);
});

test("a route whose file can't be read has rows from its visits, or one row with no direction", () => {
  const directions = new Map([...DIRECTIONS, ["bus-56", null], ["bus-B1", null]]);
  assert.deepEqual(rowsAt("21260", { directions }), [
    ["bus-56", 1, null, null, "times", ["272/3237*", "1490/3794*"]],
    ["bus-53", 1, "Eastbound", "Richmond-Westmoreland", "times", ["1260/3335*"]],
  ]);
  assert.deepEqual(rowsAt("140", { directions }), [
    ["bus-B1", null, null, null, "no-live-data", []],
    ["bus-B2", 0, "Southbound", "Walnut-Locust", "no-live-data", []],
    ["bus-B3", 0, "Southbound", "8th St Station", "no-live-data", []],
  ]);
});

const arrival = (route_id, direction_id, fields = {}) => ({
  stop_id: "21260",
  arrival: null,
  departure: null,
  status: "SCHEDULED",
  route_id,
  direction_id,
  trip_id: `${route_id}-${direction_id}`,
  trip_status: "SCHEDULED",
  vehicle_id: "3237",
  stop_sequence: 12,
  ...fields,
});

test("rows with no time say why, ordered by route number then direction", () => {
  const arrivals = [
    // Skipped by one trip but visited, untimed, by another: no live time, not "not served".
    arrival("56", 1, { status: "SKIPPED", vehicle_id: null }),
    arrival("56", 1, { trip_id: "b" }),
    // Only skipped, by a trip whose direction is one route 53's file doesn't list at this stop.
    arrival("53", 0, { status: "SKIPPED" }),
    // A cancelled trip's visit, a visit to another stop and one with no direction make no row, even
    // for route 47, whose file is loaded.
    arrival("47", 0, { trip_status: "CANCELED", arrival: NOW + 60 }),
    arrival("47", 0, { stop_id: "21261", arrival: NOW + 60 }),
    arrival("47", null, { arrival: NOW + 60 }),
  ];
  assert.deepEqual(rowsAt("21260", { arrivals }), [
    ["bus-53", 0, "Westbound", "Carpenter Station", "not-served", []],
    ["bus-53", 1, "Eastbound", "Richmond-Westmoreland", "no-live-time", []],
    ["bus-56", 1, "Eastbound", "Torresdale-Cottman", "no-live-time", []],
  ]);
});

test("a time is taken by arrival, else departure, from a visit whose status is a visit; equal first times keep the routes' order", () => {
  const arrivals = [
    arrival("53", 1, { arrival: NOW + 300, departure: NOW + 360 }),
    arrival("53", 1, { departure: NOW + 120, vehicle_id: "9999" }),
    arrival("53", 1, { arrival: NOW + 30, status: "NO_DATA" }),
    arrival("53", 1, { arrival: NOW + 40, vehicle_id: "" }),
    arrival("56", 1, { arrival: NOW + 120, vehicle_id: "3794" }),
  ];
  assert.deepEqual(rowsAt("21260", { arrivals }), [
    ["bus-53", 1, "Eastbound", "Richmond-Westmoreland", "times", ["120/9999", "300/3237*"]],
    ["bus-56", 1, "Eastbound", "Torresdale-Cottman", "times", ["120/3794*"]],
  ]);
});

test("rows with times come first; the rest go by route number, not by key", () => {
  // Routes 9 and 12 have no file loaded, so each gets one row with no direction.
  const arrivals = [arrival("53", 1, { arrival: NOW + 300 })];
  const rows = rowsWith({ stopId: "21260", keys: ["bus-12", "bus-9", "bus-53"], arrivals });
  assert.deepEqual(
    rows.map((r) => [r.key, r.direction_id, r.state]),
    [["bus-53", 1, "times"], ["bus-9", null, "no-live-time"], ["bus-12", null, "no-live-time"]],
  );
});

test("a route whose file is read but doesn't list the stop, with no visits there, has no row", () => {
  const rows = rowsWith({ stopId: "140", keys: ["bus-53", "bus-B1"], arrivals: [] });
  assert.deepEqual(rows.map((r) => [r.key, r.direction_id]), [["bus-B1", 0]]);
});

test("a route with no live data shows any live times the feed gives, and says no live data over not served", () => {
  const at140 = (fields) => arrival("B1", 0, { stop_id: "140", ...fields });
  const rows = (arrivals) =>
    rowsWith({ stopId: "140", keys: ["bus-B1"], arrivals }).map((r) => r.state);
  assert.deepEqual(rows([at140({ arrival: NOW + 60 })]), ["times"]);
  assert.deepEqual(rows([at140({ status: "SKIPPED" })]), ["no-live-data"]);
});

test("a route that routes.json doesn't list once is left out", () => {
  const routes = [...ROUTES, ROUTES.find((r) => r.key === "bus-56")];
  const arrivals = arrivalsAt("21260");
  const rows = rowsWith({ stopId: "21260", keys: ["bus-53", "bus-56", "bus-NOPE"], routes, arrivals });
  assert.deepEqual(rows.map((r) => [r.key, r.direction_id]), [["bus-53", 1]]);
});

test("a row carries its route's badge and its direction's compass", () => {
  const [row] = rowsWith({ stopId: "140", keys: ["bus-B1"], arrivals: [] });
  const { color, text_color } = ROUTES.find((r) => r.key === "bus-B1");
  assert.deepEqual(row, {
    key: "bus-B1",
    badge: { key: "bus-B1", label: "B1", color, text_color, faded: false },
    direction_id: 0,
    name: "Southbound",
    destination: "NRG Station",
    compass: "south",
    times: [],
    detours: [],
    closures: [],
    state: "no-live-data",
  });
});

test("Broad St & Erie Av northbound: route 16's closure there is named under its row, which keeps its state", () => {
  const summary = (stopId, args = {}) =>
    rowsWith({ stopId, keys: ["bus-16"], arrivals: [], ...args }).map((r) => [r.direction_id, r.name, r.state, r.closures]);
  assert.deepEqual(summary("30285"), [[1, "Northbound", "no-live-time", ["Broad & Erie"]]]);
  // The southbound stop is nearer the closure, but the closure is northbound's.
  assert.deepEqual(summary("29964"), [[0, "Southbound", "no-live-time", []]]);
  // A stop with no known position matches no closure.
  assert.deepEqual(summary("30285", { position: null }), [[1, "Northbound", "no-live-time", []]]);
  // A row with no direction has no closures.
  assert.deepEqual(summary("30285", { directions: new Map([["bus-16", null]]) }), [[null, null, "no-live-time", []]]);
});

const rowsOf = (stopId, arrivals = arrivalsAt(stopId), now = AT) =>
  rowsWith({ stopId, keys: stopRouteKeys({ stopId, entry: ENTRIES.get(stopId), arrivals, routes: ROUTES }), arrivals, now });

test("a row shows its next time large and the rest after it, each dot following its vehicle", () => {
  assert.deepEqual(
    rowsOf("21261").map((row) => rowDisplay(row, NOW, true)),
    [
      {
        next: { value: "Due", unit: null, follow: "3336", scheduled: false },
        later: [{ value: "28", unit: "min", follow: "3796", scheduled: false }],
        reason: null,
      },
      {
        // 3819 has no position, so no dot to follow.
        next: { value: "5", unit: "min", follow: null, scheduled: false },
        later: [{ value: "32", unit: "min", follow: "3311", scheduled: false }],
        reason: null,
      },
    ],
  );
  // 4:30 pm in Philadelphia, plus an hour and a minute.
  const [late] = rowsOf("21260", [arrival("53", 1, { arrival: NOW + 3700 })]);
  assert.deepEqual(rowDisplay(late, NOW, true).next, { value: "5:31", unit: null, follow: "3237", scheduled: false });
});

test("a scheduled time shows as a marked clock time, however near, with nothing to follow", () => {
  const [aramingo] = rowsOf("24019").filter((r) => r.key === "bus-25");
  assert.deepEqual(rowDisplay(aramingo, NOW, true), {
    next: { value: "4:50", unit: "sched.", follow: null, scheduled: true },
    later: [{ value: "35", unit: "min", follow: "3522", scheduled: false }],
    reason: null,
  });
  const [soon] = rowsOf("21260", [arrival("53", 1, { arrival: NOW + 20, vehicle_id: "block_1_schedBasedVehicle" })]);
  assert.deepEqual(rowDisplay(soon, NOW, true).next, { value: "4:30", unit: "sched.", follow: null, scheduled: true });
});

test("a row with no times says why only once the arrivals are known, except for no live data", () => {
  const reasons = (stopId, known) => rowsOf(stopId).map((row) => rowDisplay(row, NOW, known));
  const none = { next: null, later: [] };
  assert.deepEqual(reasons("16260", true), [{ ...none, reason: { text: "Not served", quiet: false } }]);
  assert.deepEqual(reasons("16260", false), [{ ...none, reason: null }]);
  assert.deepEqual(reasons("140", false).map((r) => r.reason), Array(3).fill({ text: "No times", quiet: true }));
  const [quiet] = rowsOf("21260", []);
  assert.deepEqual(rowDisplay(quiet, NOW, true), { ...none, reason: { text: "No live time", quiet: true } });
  assert.deepEqual(rowDisplay(quiet, NOW, false), { ...none, reason: null });
});

test("a route's view notes a route with no line, and a line in neither live feed", () => {
  const note = (key) => {
    const badge = routeBadge(listedOnce(ROUTES).find((r) => r.key === key));
    return routeNote(key, badge.faded);
  };
  assert.equal(note("bus-D1_BUS"), "SEPTA publishes no line or stops for this route.");
  assert.equal(note("bus-B1"), "SEPTA's live feeds don't include this line, so no times are shown.");
  assert.equal(note("bus-D2"), "SEPTA's live feeds don't include this line, so no times are shown.");
  assert.equal(note("bus-56"), null);
  assert.equal(note("bus-B1_OWL"), null);
});

// The timetables, with the live feed saved at the same moment: Wednesday, 5:15 pm.
const TT_RUN = "20261216T221628Z";
const ttFeed = decodeTripUpdates(new Uint8Array(readFileSync(fixture(`trip-updates/${TT_RUN}.pb`))));
const TT_NOW = ttFeed.header.timestamp;
const ttArrivalsAt = (stopId) => buildBody({ kind: "arrivals", stopIds: [stopId] }, ttFeed).body.arrivals;
const timetableOf = (key) => [readTimetable(json(`detours-timetable-${key}/${TT_RUN}.json`), "2026-12-16", "v202611220")];
const TIMETABLES = new Map([["bus-53", timetableOf("bus-53")], ["bus-L1", timetableOf("bus-L1")]]);
/** The 53's trips as the feed has them, cancelled ones too. */
const TRIPS_53 = buildBody({ kind: "arrivals", stopIds: ["16398"], routeIds: ["53"] }, ttFeed).body.trips;
const TT_FEED = { time: TT_NOW, last: lastTimedStops(TRIPS_53) };
// The L1's route file isn't among the fixtures: its eastbound trips start at 69th St (20845); westbound ones end at another stop id.
const L1_DIRECTIONS = [
  { direction_id: 0, name: "Westbound", destination: "69th St Transit Center", compass: "W", stops: [{ stop_id: "20846" }] },
  { direction_id: 1, name: "Eastbound", destination: "Frankford Transit Center", compass: "E", stops: [{ stop_id: "20845" }] },
];

/** The rows at a stop with the timetables, at the timetables' moment, as rowsAt() gives them with clock times. */
function timetableRowsAt(stopId, { arrivals = ttArrivalsAt(stopId), timetables = TIMETABLES, feed = TT_FEED, now = TT_NOW } = {}) {
  const keys = stopRouteKeys({ stopId, entry: ENTRIES.get(stopId), arrivals, routes: ROUTES });
  return rowsWith({
    stopId,
    keys,
    arrivals,
    timetables,
    feed,
    directions: new Map([...DIRECTIONS, ["bus-L1", L1_DIRECTIONS]]),
    positioned: new Set(),
    now: new Date(now * 1000),
  }).map((r) => [r.key, r.direction_id, r.state, r.times.map((t) => `${t.scheduled ? "sched " : ""}${clockTime(t.at)}/${t.vehicle_id ?? t.trip_id}`)]);
}

/** The rows at stop 16398 for routes 56 and 428, which the feed gives no times there, and which have no timetable here. */
const QUIET_16398 = [
  ["bus-56", 1, "no-live-time", []],
  ["bus-428", null, "no-live-time", []],
];

test("stop 16398: past the feed's last time the 53's timetable fills the row to three", () => {
  // Trip 974501 is in the feed, two stops along, with no time yet this far on: the timetable gives its time here.
  assert.ok(ttFeed.trips.some((t) => t.trip_id === "974501" && t.vehicle_id === "3328"));
  assert.deepEqual(timetableRowsAt("16398"), [
    ["bus-53", 0, "times", ["5:18/3790", "5:51/3800", "sched 6:09/974501"]],
    ...QUIET_16398,
  ]);
  // Without its timetable the row has the feed's two.
  assert.deepEqual(timetableRowsAt("16398", { timetables: new Map() }), [["bus-53", 0, "times", ["5:18/3790", "5:51/3800"]], ...QUIET_16398]);
});

/** The 53's row at a stop, by direction, as timetableRowsAt() gives its times. */
const row53 = (stopId, directionId, args) => timetableRowsAt(stopId, args).find((r) => r[0] === "bus-53" && r[1] === directionId)?.[3];

test("a running trip the feed doesn't time as far as the stop fills the gap it leaves, rather than a later scheduled one", () => {
  // Erie Av & Broad St: the feed times trip 974643 up to a stop eleven before.
  assert.deepEqual(row53("21260", 1, { timetables: new Map() }), ["5:25/8615", "5:45/3241", "sched 6:26/block_3445_schedBasedVehicle"]);
  assert.deepEqual(row53("21260", 1), ["5:25/8615", "5:45/3241", "sched 6:05/974643"]);
});

test("a late trip's scheduled time is left out where the feed has it at the stop before later than that", () => {
  // Clarissa St & Wayne Av: trip 974643 is scheduled at 5:59, and due at the stop before at 6:00.
  assert.equal(clockTime(TT_FEED.last.get("974643").time), "6:00");
  assert.deepEqual(row53("28551", 1), ["5:19/8615", "5:39/3241", "sched 6:20/block_3445_schedBasedVehicle"]);
});

test("a time the feed gives hours ahead hides none of the trips before it, however many", () => {
  const far = (vehicle_id) => ({ ...ttArrivalsAt("16398")[0], trip_id: "974507", vehicle_id, stop_sequence: null, arrival: TT_NOW + 7200, departure: null });
  const at = (vehicle_id) => row53("16398", 0, { arrivals: [...ttArrivalsAt("16398"), far(vehicle_id)] });
  assert.deepEqual(at("block_1_schedBasedVehicle"), ["5:18/3790", "5:51/3800", "sched 6:09/974501"]);
  assert.deepEqual(at("3999"), ["5:18/3790", "5:51/3800", "sched 6:09/974501", "sched 6:29/974502", "sched 6:49/974504", "7:15/3999"]);
});

test("until the routes' trips are known, a route in the feed gets no timetable times, and one in neither feed does", () => {
  assert.deepEqual(row53("16398", 0, { feed: null }), ["5:18/3790", "5:51/3800"]);
  assert.deepEqual(timetableRowsAt("20845", { feed: null }), timetableRowsAt("20845"));
});

test("a timetable that disagrees with the feed's visits adds nothing", () => {
  // The feed's two visits at another stop_sequence: neither joins.
  const moved = ttArrivalsAt("16398").map((a) => ({ ...a, stop_sequence: a.stop_sequence + 1 }));
  assert.deepEqual(timetableRowsAt("16398", { arrivals: moved }), [["bus-53", 0, "times", ["5:18/3790", "5:51/3800"]], ...QUIET_16398]);
});

test("a row with no direction takes no timetable times, even from trips whose direction can't be read", () => {
  const file = new Map([["1", { direction_id: null, stop_times: [["16398", 30, TT_NOW + 3600, TT_NOW + 3600, 0, 0, 1]] }]]);
  const rows = rowsWith({
    stopId: "16398",
    keys: ["bus-53"],
    arrivals: [],
    directions: new Map([["bus-53", null]]),
    timetables: new Map([["bus-53", [file]]]),
    feed: TT_FEED,
    now: new Date(TT_NOW * 1000),
  });
  assert.deepEqual(rows.map((r) => [r.direction_id, r.times]), [[null, []]]);
});

test("a stop every visit skips gets no timetable times", () => {
  const skipped = ttArrivalsAt("16398").map((a) => ({ ...a, status: "SKIPPED", arrival: null, departure: null }));
  assert.deepEqual(timetableRowsAt("16398", { arrivals: skipped }), [["bus-53", 0, "not-served", []], ...QUIET_16398]);
});

test("a stop a detour bypasses gets no timetable times", () => {
  const westbound = DIRECTIONS.get("bus-53").find((d) => d.direction_id === 0);
  const detours = new Map([["bus-53", [{ ...DETOURS.get("bus-47")[0], route: "bus-53", direction_id: 0, shape_ids: westbound.shape_ids ?? [], bypassed_stops: ["16398"] }]]]);
  const [row] = rowsWith({ stopId: "16398", keys: ["bus-53"], arrivals: [], timetables: TIMETABLES, feed: TT_FEED, detours, now: new Date(TT_NOW * 1000) });
  assert.deepEqual([row.state, row.times, row.detours.length], ["not-served", [], 1]);
  // Without the detour the same row has the timetable's three: trips the feed times only as far as earlier stops, then one it doesn't list.
  const [open] = rowsWith({ stopId: "16398", keys: ["bus-53"], arrivals: [], timetables: TIMETABLES, feed: TT_FEED, now: new Date(TT_NOW * 1000) });
  assert.deepEqual(open.times.map((t) => `${clockTime(t.at)}/${t.trip_id}`), ["6:09/974501", "6:29/974502", "6:49/974504"]);
});

test("a trip the feed cancels gets no timetable time, though a cancelled trip has no visits at the stop", () => {
  const cancelled = TRIPS_53.find((t) => t.trip_id === "974499");
  assert.equal(cancelled.schedule_relationship, "CANCELED");
  assert.ok(ttArrivalsAt("16398").every((a) => a.trip_id !== "974499"));
  assert.deepEqual(row53("16398", 0), ["5:18/3790", "5:51/3800", "sched 6:09/974501"]);
  // Were it running, timed only at its first stop, its 5:29 would fill the gap.
  const running = { ...cancelled, schedule_relationship: "SCHEDULED", last_time: TT_NOW, last_stop_sequence: 1 };
  const feed = { time: TT_NOW, last: lastTimedStops(TRIPS_53.map((t) => (t === cancelled ? running : t))) };
  assert.deepEqual(row53("16398", 0, { feed }), ["5:18/3790", "sched 5:29/974499", "5:51/3800"]);
});

test("69th St Transit Center: the L1, in neither live feed, gets its scheduled times from now", () => {
  assert.deepEqual(timetableRowsAt("20845"), [
    ["bus-L1", 1, "times", ["sched 5:16/980193", "sched 5:22/980194", "sched 5:28/980195"]],
  ]);
  // Before the timetable is read it says it has no live data.
  assert.deepEqual(timetableRowsAt("20845", { timetables: new Map() }), [["bus-L1", 1, "no-live-data", []]]);
});
