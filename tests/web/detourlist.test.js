process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { detourEntries, detourListParam, detourRows, unmatchedRows, withDetourList } from "../../web/lib/detourlist.js";
import { routeDirections } from "../../web/lib/directions.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8"));
const ROUTES = read("detours-routes/20261214T143904Z.json");
const STARTS = read("detours-starts/20261214T143904Z.geojson").features;
const { unmatched: UNMATCHED } = read("detours-status/20261216T221628Z.json");
/** Wednesday 5:16 pm in Philadelphia, when the live fixtures were saved. */
const WEDNESDAY = new Date("2026-12-16T22:16:28Z");

const entriesOf = (key, file) => {
  const detail = read(`detours-route-${key}/${file}.json`);
  return detourEntries(detail.detours, routeDirections(detail), STARTS, key, WEDNESDAY);
};

const ALL_YEAR = ["2026-01-01T00:00:00-05:00", "2026-12-31T23:59:00-05:00", null];
const route = (short_name, windows, changes = {}) => ({ key: `bus-${short_name}`, short_name, mode: "bus", color: "#1A1818", text_color: "#FFFFFF", has_shapes: true, detours: { windows }, ...changes });
const start = (key, source_key, changes = {}) => ({
  geometry: { type: "Point", coordinates: [-75.15, 39.95] },
  properties: { key, source_key, kind: "detour", start: ALL_YEAR[0], end: ALL_YEAR[1], hours_days: null, hours_start: null, hours_end: null, ...changes },
});
const counts = (rows) => rows.map((r) => `${r.badge.label} ${r.detours} ${r.closures} ${r.unplaced}`);

test("the address opens the list, beside its other parameters", () => {
  assert.equal(detourListParam("?detours=now&route=bus-56"), true);
  assert.equal(detourListParam("?detours="), false);
  assert.equal(detourListParam("?route=bus-56"), false);
  assert.equal(withDetourList("?route=bus-56", true), "?route=bus-56&detours=now");
  assert.equal(withDetourList("?detours=now&route=bus-56", false), "?route=bus-56");
  assert.equal(withDetourList("?detours=now", false), "");
});

test("the real routes with detours or closed stops, in number order, with how many the map marks and leaves out", () => {
  assert.deepEqual(counts(detourRows(ROUTES, STARTS, WEDNESDAY)), [
    "2 2 0 0", "4 0 0 1", "5 2 0 0", "6 0 1 0", "9 0 0 1", "12 0 2 0", "16 0 1 1", "17 0 1 0", "19 4 0 0", "22 0 0 1", "23 1 0 0",
    "24 0 0 2", "25 2 0 0", "26 0 1 0", "29 2 0 0", "31 3 0 0", "37 4 0 0", "43 1 0 0", "44 0 2 0", "47 1 0 0", "48 0 1 0", "49 0 2 2",
    "54 0 0 1", "55 1 0 0", "56 1 0 1", "64 2 3 2", "65 1 0 1", "68 1 0 2", "73 0 0 1", "79 0 2 0", "84 1 0 1", "88 0 1 0", "108 1 0 1",
    "110 0 0 2", "111 0 0 2", "114 1 0 3", "115 1 0 1", "117 0 0 2", "124 1 0 0", "125 1 0 0", "129 0 1 0", "B1 OWL 2 0 0", "L1 OWL 2 1 1",
  ]);
});

test("the modes are one list: numbers in order, then letters", () => {
  const routes = [route("T1", [ALL_YEAR], { key: "bus-T1", mode: "trolley" }), route("10", [ALL_YEAR]), route("L1", [ALL_YEAR], { mode: "metro" }), route("9", [ALL_YEAR])];
  assert.deepEqual(counts(detourRows(routes, [], WEDNESDAY)), ["9 0 0 1", "10 0 0 1", "L1 0 0 1", "T1 0 0 1"]);
});

test("a detour with two marks counts once, and one not in effect not at all", () => {
  const routes = [route("108", [ALL_YEAR, ALL_YEAR]), route("9", [["2026-01-01T00:00:00-05:00", "2026-02-01T00:00:00-05:00", null]]), route("21", [])];
  const starts = [start("bus-108", "a"), start("bus-108", "a"), start("bus-108", "b", { kind: "stop_closure" }), start("bus-9", "c", { end: "2026-02-01T00:00:00-05:00" })];
  assert.deepEqual(counts(detourRows(routes, starts, WEDNESDAY)), ["108 1 1 0"]);
});

test("windows that can't be read count for nothing, and never take from the marks", () => {
  const starts = [start("bus-1", "a"), start("bus-2", "b"), start("bus-3", "c")];
  const routes = [route("1", null), route("2", [["soon", "later", null], null]), route("3", undefined, { detours: undefined })];
  assert.deepEqual(counts(detourRows(routes, starts, WEDNESDAY)), ["1 1 0 0", "2 1 0 0", "3 1 0 0"]);
});

test("a route the routes list leaves out is left out", () => {
  const routes = [route("1", [ALL_YEAR]), route("AIR", [ALL_YEAR], { mode: "rail" }), route("", [ALL_YEAR], { key: "bus-x" })];
  assert.deepEqual(counts(detourRows(routes, [start("bus-unlisted", "a")], WEDNESDAY)), ["1 0 0 1"]);
});

test("route 56's detours in words, the one on the map first though the file has it second", () => {
  assert.deepEqual(entriesOf("bus-56", "20261214T143904Z"), [
    {
      key: "0b0b7f39a56ec92a",
      kind: "detour",
      title: "Eastbound detour",
      under: "Weekdays 8 am to midnight, until Dec 21, 5 pm",
      about: "PECO",
      message: "Mon -Fri 8am -12am, 12/21/26, EB via Torresdale, Right on Church, Left on Aramingo/Harbison, Right on Torresdale, Reg Rt",
      onMap: true,
    },
    {
      key: "8d4620cf25a026e0",
      kind: "detour",
      title: "Westbound detour",
      under: "via Harbison and Church",
      about: "PECO · Weekdays 8 am to midnight, until Dec 21, 5 pm",
      message: "Mon -Fri 8am -12am, 12/21/26, WB via Torresdale, Left on Harbison, Right on Church, Left on Torresdale, Reg Rt",
      onMap: false,
    },
  ]);
});

test("route 16's closed stops in words: SEPTA's name for the place, and the direction", () => {
  assert.deepEqual(
    entriesOf("bus-16", "20261214T151158Z").map(({ message, ...entry }) => entry),
    [
      { key: "d50c8f121d60d683", kind: "stop_closure", title: "Closed stop", under: "Broad & Erie, northbound", about: "Construction · Until Apr 30, 2027", onMap: true },
      { key: "d4c69aa26bde37dd", kind: "stop_closure", title: "Closed stop", under: "Broad & West Moreland, southbound", about: "Construction · Until Dec 24, 5 am", onMap: false },
    ],
  );
});

test("a closed stop with no place, direction or reason says only what is known, and detours come before it", () => {
  const closure = { source_key: "a", kind: "stop_closure", direction_id: 0, location_start: null, start: ALL_YEAR[0], end: ALL_YEAR[1], hours: null, reason: "Construction", message: "Closed" };
  const directions = [{ direction_id: 0, name: "Eastbound", stops: [] }];
  const unders = (detours) => detourEntries(detours, directions, [], "bus-1", WEDNESDAY).map((e) => [e.title, e.under, e.about]);
  assert.deepEqual(unders([closure, { ...closure, location_start: " 5th & Market ", direction_id: null, reason: " " }, { ...closure, direction_id: 1, end: "2027-02-31" }, { ...closure, kind: "detour" }]), [
    ["Eastbound detour", "Until Dec 31", "Construction"],
    ["Closed stop", "Eastbound", "Construction · Until Dec 31"],
    ["Closed stop", "5th & Market", "Until Dec 31"],
  ]);
  assert.deepEqual(detourEntries(null, null, STARTS, "bus-1", WEDNESDAY), []);
});

test("SEPTA's detours for route names its schedules don't have, by name, with its own direction codes", () => {
  const rows = unmatchedRows(UNMATCHED, WEDNESDAY);
  assert.deepEqual(
    rows.map((r) => [r.name, r.entries.map((e) => `${e.title} ${e.under}`)]),
    [
      ["G", ["Northbound detour via Grays and 62nd", "Southbound detour via Grays and 63rd", "Northbound detour via 22nd and Passyunk"]],
      ["J", ["Westbound detour via Harbison Av, Bridge St, Frankford Av and Arrott St"]],
    ],
  );
  assert.equal(rows.flatMap((r) => r.entries).some((e) => e.onMap), false);
  // By 7 pm the first G's hours are over for the day.
  assert.deepEqual(unmatchedRows(UNMATCHED, new Date("2026-12-17T00:00:00Z")).map((r) => [r.name, r.entries.length]), [["G", 2], ["J", 1]]);
});

test("a name of another form is given as SEPTA has it, and one that is missing is left out", () => {
  const [detour] = UNMATCHED;
  const names = (routes) => unmatchedRows(routes.map((name) => ({ ...detour, route: name, direction: "??" })), WEDNESDAY);
  assert.deepEqual(names(["Owl 2", "bus_route_", null, " ", "trolley_route_T9"]).map((r) => [r.name, r.entries[0].title]), [["bus_route_", "Detour"], ["Owl 2", "Detour"], ["T9", "Detour"]]);
  assert.deepEqual(unmatchedRows(undefined, WEDNESDAY), []);
});
