import assert from "node:assert/strict";
import { test } from "node:test";

import { isSaved, savedFrom, savedText, withToggled } from "../../web/lib/saved.js";

const SAVED = { stops: ["21260", "728", "140"], routes: ["bus-47", "bus-G1"] };

test("what is saved is read back as it was stored, in the order saved", () => {
  assert.deepEqual(savedFrom(savedText(SAVED)), SAVED);
});

test("nothing stored, or text that isn't what is saved, holds none", () => {
  const none = { stops: [], routes: [] };
  for (const text of [null, "", "{", "null", "7", '"21260"', "[]", "{}", '{"stops":"21260","routes":{"0":"bus-47"}}']) {
    assert.deepEqual(savedFrom(text), none, String(text));
  }
});

test("what can't be an id is left out, and an id counts once", () => {
  assert.deepEqual(savedFrom('{"stops":["21260",728,null,"","140","21260"],"routes":[["bus-47"],"bus-G1"],"more":1}'), { stops: ["21260", "140"], routes: ["bus-G1"] });
});

test("a stop and a route are looked for among their own kind, and neither when nothing can be saved", () => {
  assert.deepEqual([isSaved(SAVED, "stops", "728"), isSaved(SAVED, "routes", "728")], [true, false]);
  assert.deepEqual([isSaved(SAVED, "stops", "bus-G1"), isSaved(SAVED, "routes", "bus-G1")], [false, true]);
  assert.equal(isSaved(null, "stops", "728"), null);
});

test("a star adds after the others of its kind, or takes out, and leaves the rest", () => {
  assert.deepEqual(withToggled(SAVED, "stops", "10338"), { stops: ["21260", "728", "140", "10338"], routes: ["bus-47", "bus-G1"] });
  assert.deepEqual(withToggled(SAVED, "stops", "728"), { stops: ["21260", "140"], routes: ["bus-47", "bus-G1"] });
  assert.deepEqual(withToggled(SAVED, "routes", "bus-23"), { stops: ["21260", "728", "140"], routes: ["bus-47", "bus-G1", "bus-23"] });
  assert.deepEqual(withToggled(SAVED, "routes", "bus-47"), { stops: ["21260", "728", "140"], routes: ["bus-G1"] });
  assert.deepEqual(SAVED, { stops: ["21260", "728", "140"], routes: ["bus-47", "bus-G1"] });
});
