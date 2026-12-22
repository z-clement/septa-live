process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { detourFrame, detourParam, detourPlace, detourPlaceName, placeFacts, placeRoutes, sourceKeys, withDetour } from "../../web/lib/detourplace.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8"));
const ROUTES = read("detours-routes/20261214T143904Z.json");
const STARTS = read("detours-starts/20261214T143904Z.geojson").features;
const PATHS = read("detours-paths/20261214T143904Z.geojson").features;
/** Wednesday 5:16 pm in Philadelphia, when the live fixtures were saved. */
const WEDNESDAY = new Date("2026-12-16T22:16:28Z");

/** The place of the first mark of the route `key` and `kind`. */
const placeOf = (key, kind) => {
  const id = STARTS.find((s) => s.properties.key === key && s.properties.kind === kind).properties.source_key;
  return detourPlace(STARTS, id, WEDNESDAY);
};
const start = (key, source_key, coordinates, kind = "detour") => ({
  geometry: { type: "Point", coordinates },
  properties: { key, source_key, kind, start: "2026-01-01T00:00:00-05:00", end: "2026-12-31T23:59:00-05:00", hours_days: null, hours_start: null, hours_end: null },
});

test("the address names the open mark, beside its other parameters", () => {
  assert.equal(detourParam("?detour=0b0b7f39a56ec92a&route=bus-56"), "0b0b7f39a56ec92a");
  assert.equal(detourParam("?detour=%20"), null);
  // The list's own parameter is another.
  assert.equal(detourParam("?detours=now"), null);
  assert.equal(withDetour("?detours=now", "0b0b7f39a56ec92a.2"), "?detours=now&detour=0b0b7f39a56ec92a.2");
  assert.equal(withDetour("?detour=0b0b7f39a56ec92a&detours=now", null), "?detours=now");
  assert.equal(withDetour("?detour=0b0b7f39a56ec92a", null), "");
});

test("5th St & Market's closed stop is one place for four routes, in number order", () => {
  const place = placeOf("bus-44", "stop_closure");
  assert.deepEqual([place.mark.key, place.mark.kind], ["bus-44", "stop_closure"]);
  const rows = placeRoutes(place.marks, ROUTES);
  assert.deepEqual(rows.map((r) => [r.key, r.badge.label, new Set(r.sourceKeys).size]), [["bus-17", "17", 1], ["bus-44", "44", 2], ["bus-48", "48", 1], ["bus-L1_OWL", "L1 OWL", 1]]);
  assert.equal(placeFacts(place.marks, rows), "Stop closed on 4 routes");
});

test("a place has the detours and the closed stops there, each counted by route", () => {
  const starts = [
    start("bus-23", "a", [-75.16, 40]),
    start("bus-23", "b", [-75.16, 40]),
    start("bus-9", "c", [-75.1601, 40], "stop_closure"), // 9 m
    start("bus-unlisted", "d", [-75.16, 40]),
    start("bus-47", "e", [-75.17, 40]), // 850 m
  ];
  const place = detourPlace(starts, "c", WEDNESDAY);
  assert.deepEqual(place.mark, { id: "c", key: "bus-9", source_key: "c", kind: "stop_closure", point: [-75.1601, 40] });
  const rows = placeRoutes(place.marks, ROUTES);
  assert.deepEqual(rows.map((r) => [r.key, r.sourceKeys]), [["bus-9", ["c"]], ["bus-23", ["a", "b"]]]);
  assert.equal(placeFacts(place.marks, rows), "1 route detours from here · Stop closed on 1 route");
  assert.equal(placeFacts(place.marks.filter((m) => m.kind === "detour"), [...rows, { key: "bus-unlisted" }]), "2 routes detour from here");
  // By number whatever their modes, which routes.json's groups go by.
  const trolleyFirst = [
    { key: "bus-T1", source_key: "a" },
    { key: "bus-9", source_key: "b" },
  ];
  assert.deepEqual(placeRoutes(trolleyFirst, ROUTES).map((r) => r.key), ["bus-9", "bus-T1"]);
});

test("a mark without a source_key opens no path", () => {
  assert.deepEqual(sourceKeys([{ source_key: "a" }, { source_key: null }, { source_key: "a" }]), new Set(["a"]));
});

test("a mark not in effect, or not published, has no place", () => {
  assert.equal(detourPlace(STARTS, "0000000000000000", WEDNESDAY), null);
  const id = STARTS.find((s) => s.properties.key === "bus-2").properties.source_key;
  assert.notEqual(detourPlace(STARTS, id, new Date("2026-12-16T17:00:00Z")), null);
  // Route 2's ends at 5 pm each day.
  assert.equal(detourPlace(STARTS, id, WEDNESDAY), null);
});

test("a place is named by SEPTA's words for where its detour starts", () => {
  const { detours } = read("detours-route-bus-56/20261214T143904Z.json");
  assert.equal(detourPlaceName(detours, "0b0b7f39a56ec92a"), "Torresdale & Church");
  assert.equal(detourPlaceName(detours, "0000000000000000"), null);
  assert.equal(detourPlaceName([{ source_key: "a", location_start: " " }], "a"), null);
  assert.equal(detourPlaceName([{ source_key: "a", location_start: " 5th & Market " }], "a"), "5th & Market");
  assert.equal(detourPlaceName(undefined, "a"), null);
});

test("a detour is framed with the whole of its path, and a closed stop at street scale", () => {
  const place = placeOf("bus-47", "detour");
  const path = PATHS.find((p) => p.properties.source_key === place.mark.source_key).geometry.coordinates;
  const frame = detourFrame(place, PATHS, WEDNESDAY);
  const [[west, south], [east, north]] = frame.bounds;
  assert.equal(frame.maxZoom, 16.6);
  for (const [lon, lat] of [place.mark.point, ...path]) assert.ok(lon >= west && lon <= east && lat >= south && lat <= north);
  assert.ok([place.mark.point, ...path].some(([lon]) => lon === west) && [place.mark.point, ...path].some(([, lat]) => lat === north));
  // A mark away from its path is framed with it.
  assert.deepEqual(detourFrame({ ...place, mark: { ...place.mark, point: [-75.3, 39.8] } }, PATHS, WEDNESDAY).bounds, [
    [-75.3, 39.8],
    [Math.max(...path.map((p) => p[0])), Math.max(...path.map((p) => p[1]))],
  ]);

  const closed = placeOf("bus-44", "stop_closure");
  assert.deepEqual(detourFrame(closed, PATHS, WEDNESDAY), { center: closed.mark.point, zoom: 16.6 });
});
