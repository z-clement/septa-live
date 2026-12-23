process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/lib/directions.js";
import { buildBody } from "../../worker/api.js";
import { decodeTripUpdates } from "../../worker/gtfsrt.js";

// Imported after TZ is set: times.js makes its clock format on load.
const { isSaved, savedFrom, savedRoutes, savedStopTimes, savedText, withToggled } = await import("../../web/lib/saved.js");
const { stopEntries, stopRouteKeys, stopRows } = await import("../../web/lib/stop.js");

const fixture = (path) => new URL(`../fixtures/${path}`, import.meta.url);
const json = (path) => JSON.parse(readFileSync(fixture(path), "utf8"));
const RUN = "20261214T143904Z";
const FEED = decodeTripUpdates(new Uint8Array(readFileSync(fixture("trip-updates/20261212T213011Z.pb"))));
const NOW = FEED.header.timestamp;
const ROUTES = json(`detours-routes/${RUN}.json`);
const ENTRIES = stopEntries(json(`detours-stops/${RUN}.geojson`));
const FILES = new Map([
  ...["bus-53", "bus-56", "bus-B1", "bus-B2", "bus-B3"].map((key) => [key, json(`detours-route-${key}/${RUN}.json`)]),
  ["bus-47", json("detours-route-bus-47/20261214T041848Z.json")],
]);

/** The stop panel's rows at a fixture stop. */
function rowsAt(stopId, arrivals = buildBody({ kind: "arrivals", feed: "trips", stopIds: [stopId] }, FEED).body.arrivals) {
  const entry = ENTRIES.get(stopId);
  return stopRows({
    stopId,
    position: entry.position,
    keys: stopRouteKeys({ stopId, entry, arrivals, routes: ROUTES }),
    routes: ROUTES,
    directions: new Map([...FILES].map(([key, file]) => [key, routeDirections(file)])),
    detours: new Map([...FILES].map(([key, file]) => [key, file.detours])),
    arrivals,
    // The 56's buses are on the map; the 53's aren't.
    positioned: new Set(arrivals.filter((a) => a.route_id === "56").map((a) => a.vehicle_id)),
    now: new Date(NOW * 1000),
  });
}

/** savedStopTimes(), each badge as its label. */
function times(rows, timesKnown = true) {
  const { way, routes, more } = savedStopTimes(rows, NOW, timesKnown);
  return { way, routes: routes.map(({ badges, ...route }) => ({ badges: badges.map((b) => b.label), ...route })), more };
}

const live = (label, destination, value, dot) => ({ badges: [label], destination, time: { value, unit: "min", dot, scheduled: false }, reason: null, detour: false });
const [LIVE_56, LIVE_53] = [live("56", "Torresdale-Cottman", "4", true), live("53", "Richmond-Westmoreland", "21", false)];

const [ERIE, MARKET, STATION] = [
  { id: "21260", name: "Erie Av & Broad St" },
  { id: "728", name: "8th St & Market St" },
  { id: "140", name: "Erie" },
];
const [R47, G1] = [{ id: "bus-47", name: "47" }, { id: "bus-G1", name: "G1" }];
const SAVED = { stops: [ERIE, MARKET, STATION], routes: [R47, G1] };

test("what is saved is read back as it was stored, in the order saved", () => {
  assert.deepEqual(savedFrom(savedText(SAVED)), SAVED);
});

test("nothing stored, or text that isn't what is saved, holds none", () => {
  const none = { stops: [], routes: [] };
  for (const text of [null, "", "{", "null", "7", '"21260"', "[]", "{}", '{"stops":"21260","routes":{"0":{"id":"bus-47"}}}']) {
    assert.deepEqual(savedFrom(text), none, String(text));
  }
});

test("an entry without an id is left out, an id counts once, and a name that can't be read is null", () => {
  const stored = {
    stops: [ERIE, "728", { id: 728, name: "8th St & Market St" }, null, { id: "", name: "Erie" }, { ...STATION, more: 1 }, { id: "21260", name: "Another" }],
    routes: [{ id: "bus-47", name: 47 }, { id: "bus-G1", name: "" }, { name: "23" }],
    more: 1,
  };
  assert.deepEqual(savedFrom(JSON.stringify(stored)), { stops: [ERIE, STATION], routes: [{ id: "bus-47", name: null }, { id: "bus-G1", name: null }] });
});

test("a stop and a route are looked for among their own kind, and neither when nothing can be saved", () => {
  assert.deepEqual([isSaved(SAVED, "stops", "728"), isSaved(SAVED, "routes", "728")], [true, false]);
  assert.deepEqual([isSaved(SAVED, "stops", "bus-G1"), isSaved(SAVED, "routes", "bus-G1")], [false, true]);
  assert.equal(isSaved(null, "stops", "728"), null);
});

test("a star adds after the others of its kind, or takes out, and leaves the rest", () => {
  const [other, R23] = [{ id: "10338", name: "Market St & 8th St" }, { id: "bus-23", name: "23" }];
  assert.deepEqual(withToggled(SAVED, "stops", other), { stops: [ERIE, MARKET, STATION, other], routes: [R47, G1] });
  // SEPTA may have renamed it since.
  assert.deepEqual(withToggled(SAVED, "stops", { id: "728", name: "8th St & Market St - FS" }), { stops: [ERIE, STATION], routes: [R47, G1] });
  assert.deepEqual(withToggled(SAVED, "routes", R23), { stops: [ERIE, MARKET, STATION], routes: [R47, G1, R23] });
  assert.deepEqual(withToggled(SAVED, "routes", R47), { stops: [ERIE, MARKET, STATION], routes: [G1] });
  assert.deepEqual(SAVED, { stops: [ERIE, MARKET, STATION], routes: [R47, G1] });
});

test("a saved stop gives each route's next time and where it goes, soonest first, and the way they all run", () => {
  assert.deepEqual(times(rowsAt("21260")), { way: "Eastbound", routes: [LIVE_56, LIVE_53], more: 0 });
});

test("a direction with no destination goes by its name, and one with neither by nothing", () => {
  const [row] = rowsAt("21260");
  const destination = (more) => times([{ ...row, ...more }]).routes[0].destination;
  assert.deepEqual([destination({ destination: null }), destination({ destination: null, name: null })], ["Eastbound", null]);
});

test("a scheduled time is marked", () => {
  const [row] = rowsAt("21260");
  const scheduled = { ...row, times: [{ at: NOW + 600, trip_id: "1", vehicle_id: null, dot: false, scheduled: true }] };
  assert.deepEqual(times([scheduled]).routes, [{ ...LIVE_56, time: { value: "4:39", unit: "sched.", dot: false, scheduled: true } }]);
});

test("a route a detour takes past the stop comes before the soonest, and the rest are counted", () => {
  const skipped = { badges: ["47"], destination: "Whitman Plaza", time: null, reason: "Not served", detour: true };
  assert.deepEqual(times(rowsAt("16260")), { way: "Southbound", routes: [skipped], more: 0 });
  // Its rows run another way than the other stop's, so no one way is given.
  assert.deepEqual(times([...rowsAt("21260"), ...rowsAt("16260")]), { way: null, routes: [skipped, LIVE_56], more: 1 });
});

test("routes with one reason between them give it once, with no destination", () => {
  const together = { badges: ["B1", "B2", "B3"], destination: null, time: null, reason: "No live time", detour: false };
  assert.deepEqual(times(rowsAt("140")), { way: "Southbound", routes: [together], more: 0 });
  const more = [...rowsAt("140"), ...rowsAt("21260", [])];
  assert.deepEqual(times(more), { way: null, routes: [{ ...together, badges: ["B1", "B2", "B3", "53"] }], more: 1 });
  // One a detour affects here says so, on its own.
  const [b1, b2] = rowsAt("140");
  const detoured = { ...b2, detours: rowsAt("16260").find((row) => row.state === "not-served").detours };
  const alone = ({ badge, destination }, detour) => ({ ...together, badges: [badge.label], destination, detour });
  assert.deepEqual(times([b1, detoured]), { way: "Southbound", routes: [alone(b1, false), alone(b2, true)], more: 0 });
});

test("until the times are known, a saved stop claims nothing about them", () => {
  assert.deepEqual(times(rowsAt("21260", []), false), { way: "Eastbound", routes: [{ badges: ["53", "56"], destination: null, time: null, reason: null, detour: false }], more: 0 });
});

test("a route that stops there both ways has one time, its soonest, and no one way", () => {
  const [row] = rowsAt("21260");
  const back = { ...row, direction_id: 0, name: "Westbound", destination: "23rd-Venango", times: row.times.slice(1) };
  assert.deepEqual(times([row, back]), { way: null, routes: [LIVE_56], more: 0 });
  // A direction whose name isn't known may run another way.
  assert.equal(times([row, { ...row, key: "bus-61", name: null }]).way, null);
  assert.deepEqual(times([]), { way: null, routes: [], more: 0 });
});

test("saved routes are badges in the order saved, and one routes.json doesn't list is gone", () => {
  const badge = (key, label, color, text_color) => ({ key, label, color, text_color, faded: false });
  const gone = { id: "bus-888", name: "888" };
  assert.deepEqual(savedRoutes([G1, gone, R47], ROUTES), { badges: [badge("bus-G1", "G1", "#FFD700", "#1A1818"), badge("bus-47", "47", "#EF3340", "#FFFFFF")], gone: [gone] });
  // Listed twice, it can't be told which is the rider's, but it isn't gone.
  assert.deepEqual(savedRoutes([R47], [...ROUTES, ROUTES.find((r) => r.key === "bus-47")]), { badges: [], gone: [] });
});

test("until routes.json is loaded, saved routes have their saved names, no colours, and none is gone", () => {
  const plain = (key, label) => ({ key, label, color: null, text_color: null, faded: false });
  assert.deepEqual(savedRoutes([R47, { id: "bus-88", name: null }], null), { badges: [plain("bus-47", "47"), plain("bus-88", "?")], gone: [] });
});
