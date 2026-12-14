import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { feetLabel, metresBetween, nearbyStops } from "../../web/nearby.js";
import { stopEntries } from "../../web/stop.js";

const fixture = (path) => new URL(`../fixtures/${path}`, import.meta.url);
const ENTRIES = stopEntries(JSON.parse(readFileSync(fixture("detours-stops/20261214T143904Z.geojson"), "utf8")));

const ERIE_AND_BROAD = [-75.151, 40.0095];
const rounded = (list) => list.map(({ metres, ...rest }) => ({ ...rest, metres: Math.round(metres * 10) / 10 }));

test("metresBetween measures a block in Philadelphia", () => {
  // City Hall to Broad & Spring Garden, checked with an independent haversine.
  assert.equal(Math.round(metresBetween([-75.1636, 39.9526], [-75.1608, 39.9625])), 1126);
  assert.equal(metresBetween([-75.15, 40.0], [-75.15, 40.0]), 0);
});

test("nearbyStops lists the nearest 8, keyed A to H, when many are within 400 m", () => {
  // 36 stops are within 400 m of this point; distances checked with an independent haversine.
  assert.deepEqual(rounded(nearbyStops(ENTRIES, ERIE_AND_BROAD)), [
    { stop_id: "31613", key: "A", metres: 11.5 },
    { stop_id: "30285", key: "B", metres: 14.8 },
    { stop_id: "29964", key: "C", metres: 26.6 },
    { stop_id: "32152", key: "D", metres: 32.4 },
    { stop_id: "140", key: "E", metres: 36.4 },
    { stop_id: "21261", key: "F", metres: 40.8 },
    { stop_id: "21260", key: "G", metres: 49.5 },
    { stop_id: "1188", key: "H", metres: 60.8 },
  ]);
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
    ["9", { stop_id: "9", position: [-75.1501, 40.0] }],
    ["10", { stop_id: "10", position: [-75.1501, 40.0] }],
    ["11", { stop_id: "11", position: null }],
    ["12", { stop_id: "12", position: [-75.1, 40.0] }],
  ]);
  assert.deepEqual(
    nearbyStops(entries, [-75.15, 40.0]).map(({ stop_id, key }) => ({ stop_id, key })),
    [
      { stop_id: "10", key: "A" },
      { stop_id: "9", key: "B" },
    ],
  );
});

test("feetLabel rounds to 10 ft, then to 50 ft from 1,000 ft, and never says 0", () => {
  assert.deepEqual(
    [0, 1, 11.5, 49.5, 302.9, 303.5, 399, 1600].map(feetLabel),
    ["10 ft", "10 ft", "40 ft", "160 ft", "990 ft", "1,000 ft", "1,300 ft", "5,250 ft"],
  );
});
