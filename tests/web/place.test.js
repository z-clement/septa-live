import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { MAX_PLACE_STOPS, placeCollection, placeFrame, placeParam, placeSigns, placeTitle, withPlace } from "../../web/lib/place.js";
import { STREET_ZOOM, letterKeyId } from "../../web/lib/stopmap.js";
import { stopEntries } from "../../web/lib/stop.js";
import { THEMES } from "../../web/lib/theme.js";

const fixture = (path) => JSON.parse(readFileSync(new URL(`../fixtures/${path}`, import.meta.url), "utf8"));
const ENTRIES = stopEntries(fixture("detours-stops/20261214T143904Z.geojson"));
// Broad St & Erie Av: five stops, named in either street order.
const BROAD_ERIE = ["1343", "21260", "29964", "30285", "32424"];
const RIDER = [-75.1512, 40.0089];

const keyed = (signs) => signs.map((s) => [s.letter, s.stop_id, s.name, s.metres === null ? null : Math.round(s.metres)]);

test("the place's stops come from the address, each once, and a list too long to show opens nothing", () => {
  assert.deepEqual(placeParam("?place=1343,21260,,1343&route=bus-56"), ["1343", "21260"]);
  assert.equal(placeParam("?route=bus-56"), null);
  assert.equal(placeParam("?place=,"), null);
  const many = Array.from({ length: MAX_PLACE_STOPS + 1 }, (_, i) => String(1000 + i));
  assert.equal(placeParam(`?place=${many.join(",")}`), null);
  assert.equal(placeParam(`?place=${many.slice(1).join(",")}`).length, MAX_PLACE_STOPS);
});

test("setting the place keeps the other parameters, and null removes it", () => {
  assert.equal(withPlace("?route=bus-56", ["1343", "21260"]), "?route=bus-56&place=1343%2C21260");
  assert.equal(withPlace("?place=1343&stop=1343", null), "?stop=1343");
  assert.equal(withPlace("?place=1343", null), "");
});

test("with the rider's location the stops are keyed nearest first", () => {
  assert.deepEqual(keyed(placeSigns(BROAD_ERIE, ENTRIES, RIDER)), [
    ["A", "21260", "Erie Av & Broad St", 40],
    ["B", "29964", "Broad St & Erie Av", 52],
    ["C", "30285", "Broad St & Erie Av", 56],
    ["D", "32424", "Erie Av & Broad St", 68],
    ["E", "1343", "Erie Av & Broad St", 92],
  ]);
});

test("without it they are keyed by name, then stop_id, with no distance", () => {
  assert.deepEqual(keyed(placeSigns(BROAD_ERIE, ENTRIES, null)), [
    ["A", "29964", "Broad St & Erie Av", null],
    ["B", "30285", "Broad St & Erie Av", null],
    ["C", "1343", "Erie Av & Broad St", null],
    ["D", "21260", "Erie Av & Broad St", null],
    ["E", "32424", "Erie Av & Broad St", null],
  ]);
});

test("a stop not listed or with no position is left out, and an unnamed one keys last", () => {
  const entries = new Map([
    ["7", { stop_id: "7", name: null, wheelchair: null, position: [-75.1513, 40.0094], routes: [] }],
    ["8", { stop_id: "8", name: "Erie Av & Broad St", wheelchair: null, position: null, routes: [] }],
    ["9", { stop_id: "9", name: "Erie Av & Broad St", wheelchair: null, position: [-75.1519, 40.0093], routes: [] }],
  ]);
  assert.deepEqual(keyed(placeSigns(["7", "8", "9", "404"], entries, null)), [
    ["A", "9", "Erie Av & Broad St", null],
    ["B", "7", null, null],
  ]);
});

test("the place is named for the streets in the order most of its stops use, without what follows them", () => {
  assert.equal(placeTitle(placeSigns(BROAD_ERIE, ENTRIES, RIDER)), "Erie Av & Broad St");
  const sign = (stop_id, name) => ({ stop_id, name, position: [-75.15, 40.0], metres: null, letter: "A" });
  assert.equal(placeTitle([sign("12", "Bustleton Av & Cottman Av"), sign("11", "Cottman Av & Bustleton Av - 2")]), "Cottman Av & Bustleton Av");
  // Most of its stops name Cheltenham Av first, though its first stop by id doesn't.
  assert.deepEqual(
    ["1003", "32884", "32886"].map((id) => ENTRIES.get(id).name),
    ["Oak Lane Rd & Cheltenham Av", "Cheltenham Av & Oak Lane Rd", "Cheltenham Av & Oak Lane Rd"],
  );
  assert.equal(placeTitle(placeSigns(["1003", "32884", "32886"], ENTRIES, null)), "Cheltenham Av & Oak Lane Rd");
  // Ids ordered as text, as search orders a place's stops: "103" before "98".
  assert.equal(placeTitle([sign("98", "Broad St & Oregon Av"), sign("103", "Oregon Av & Broad St")]), "Oregon Av & Broad St");
  assert.equal(placeTitle([sign("11", null), sign("12", "Wawa")]), "Wawa");
  assert.equal(placeTitle([sign("11", null)]), null);
  assert.equal(placeTitle([]), null);
});

test("each stop is a point carrying its lettered key", () => {
  const t = THEMES.light;
  const signs = placeSigns(BROAD_ERIE, ENTRIES, RIDER).slice(0, 2);
  assert.deepEqual(placeCollection(t, signs), {
    type: "FeatureCollection",
    features: [
      { type: "Feature", geometry: { type: "Point", coordinates: [-75.151439, 40.009208] }, properties: { image: letterKeyId(t, "A") } },
      { type: "Feature", geometry: { type: "Point", coordinates: [-75.151261, 40.009368] }, properties: { image: letterKeyId(t, "B") } },
    ],
  });
});

test("the map frames all the stops at no closer than street scale, or centres on one", () => {
  const signs = placeSigns(BROAD_ERIE, ENTRIES, null);
  assert.deepEqual(placeFrame(signs), {
    bounds: [
      [-75.152053, 40.009208],
      [-75.151107, 40.009406],
    ],
    maxZoom: STREET_ZOOM,
  });
  assert.deepEqual(placeFrame(signs.slice(2, 3)), { center: [-75.152053, 40.009406], zoom: STREET_ZOOM });
  assert.equal(placeFrame([]), null);
});
