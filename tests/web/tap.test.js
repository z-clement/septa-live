import assert from "node:assert/strict";
import { test } from "node:test";

import { tapped } from "../../web/lib/tap.js";

/** A stand-in for the map's projection: 10,000 px a degree, west and north at the origin. */
const project = ([lon, lat]) => ({ x: (lon + 75.3) * 10000, y: (40.1 - lat) * 10000 });
const feature = (properties, coordinates) => ({ geometry: { coordinates }, properties });
const [a, b, c] = [
  feature({ vehicle_id: "3150", id: "x" }, [-75.16, 39.95]),
  feature({ vehicle_id: "7350", id: "y" }, [-75.159, 39.951]),
  feature({ vehicle_id: "3813", id: "z" }, [-75.158, 39.949]),
];
const at = (f) => project(f.geometry.coordinates);

test("a tap lands on the topmost mark under it, else the nearest within its square", () => {
  assert.equal(tapped("vehicle_id", [b, a], [a, b, c], at(a), project), "7350");
  const nearC = { x: at(c).x + 3, y: at(c).y - 4 };
  assert.equal(tapped("vehicle_id", [], [a, c, b], nearC, project), "3813");
  assert.equal(tapped("vehicle_id", [], [c, a, b], at(b), project), "7350");
  assert.equal(tapped("id", [], [c, a, b], at(b), project), "y");
});

test("a tap near no mark, or only on marks without the name asked for, lands on none", () => {
  const blank = (vehicle_id) => feature({ vehicle_id }, a.geometry.coordinates);
  assert.equal(tapped("vehicle_id", [], [], at(a), project), null);
  assert.equal(tapped("vehicle_id", [blank(""), blank(null)], [blank(7)], at(a), project), null);
  assert.equal(tapped("vehicle_id", [blank("")], [blank("3150")], at(a), project), "3150");
});
