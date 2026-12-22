import assert from "node:assert/strict";
import { test } from "node:test";

import { isSaved, savedFrom, savedText, withToggled } from "../../web/lib/saved.js";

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
