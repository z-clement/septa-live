import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { vehicleCollection } from "../../web/lib/capsule.js";
import { GLIDE_MS, glideCollection, glideEase, glideProgress, moved } from "../../web/lib/glide.js";
import { THEMES } from "../../web/lib/theme.js";
import { joinVehicles } from "../../web/lib/vehicles.js";
import { decodeVehiclePositions } from "../../worker/gtfsrt.js";

const FIXTURES = new URL("../fixtures/", import.meta.url);
const ROUTES = JSON.parse(readFileSync(new URL("detours-routes/20261213T144844Z.json", FIXTURES), "utf8"));
const measure = (label) => label.length * 6;
/** The vehicles of a snapshot as the map draws them. */
function drawn(stamp) {
  const { header, vehicles } = decodeVehiclePositions(new Uint8Array(readFileSync(new URL(`vehicle-positions/${stamp}.pb`, FIXTURES))));
  return vehicleCollection(joinVehicles(vehicles, ROUTES), THEMES.light, measure, header.timestamp);
}
// Saved 22 minutes apart.
const BEFORE = drawn("20261212T210815Z");
const AFTER = drawn("20261212T213011Z");
const find = (collection, id) => collection.features.find((f) => f.properties.vehicle_id === id);
const round = ([lon, lat]) => [Math.round(lon * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6];

test("a glide eases in and out over GLIDE_MS", () => {
  assert.deepEqual([0, 0.25, 0.5, 0.75, 1].map(glideEase), [0, 0.0625, 0.5, 0.9375, 1]);
  assert.deepEqual([-50, 0, GLIDE_MS / 4, GLIDE_MS / 2, GLIDE_MS, 2 * GLIDE_MS].map(glideProgress), [0, 0, 0.0625, 0.5, 1, 1]);
});

test("a glide is needed only when a vehicle in both readings has moved", () => {
  assert.equal(moved(BEFORE, AFTER), true);
  assert.equal(moved(AFTER, AFTER), false);
  // 9045 and 3576 didn't move; 3661 is new and 3631 gone, which jump rather than glide.
  const only = (collection, ids) => ({ ...collection, features: collection.features.filter((f) => ids.includes(f.properties.vehicle_id)) });
  assert.equal(moved(only(BEFORE, ["9045", "3576", "3631"]), only(AFTER, ["9045", "3576", "3661"])), false);
  assert.equal(moved(only(BEFORE, ["9045", "8601"]), only(AFTER, ["9045", "8601"])), true);
  // 9045 moved 55 m due north, or due east.
  const nudged = (d) => ({ ...AFTER, features: AFTER.features.map((f) => (f.properties.vehicle_id === "9045" ? { ...f, geometry: { ...f.geometry, coordinates: f.geometry.coordinates.map((x, i) => x + d[i]) } } : f)) });
  assert.deepEqual([moved(AFTER, nudged([0, 0.0005])), moved(AFTER, nudged([0.0006, 0]))], [true, true]);
});

test("part way through a glide each vehicle is between its readings, already in its new look", () => {
  assert.deepEqual(glideCollection(BEFORE, AFTER, 1), AFTER);
  const half = glideCollection(BEFORE, AFTER, 0.5);
  assert.equal(half.features.length, AFTER.features.length);
  // Route 47's 8601, half way down 5th St.
  assert.deepEqual(round(find(BEFORE, "8601").geometry.coordinates), [-75.143913, 40.042309]);
  assert.deepEqual(round(find(AFTER, "8601").geometry.coordinates), [-75.134018, 40.020493]);
  assert.deepEqual(round(find(half, "8601").geometry.coordinates), [-75.138966, 40.031401]);
  // 3331 had no trip and now runs the 47: it takes its new capsule from the start.
  assert.notEqual(find(BEFORE, "3331").properties.capsule, find(AFTER, "3331").properties.capsule);
  assert.deepEqual(find(half, "3331").properties, find(AFTER, "3331").properties);
  assert.deepEqual(round(find(half, "3331").geometry.coordinates), [-75.164795, 40.013281]);
  // New in the feed: at its position. Gone from it: left off.
  assert.deepEqual([find(BEFORE, "3661"), find(AFTER, "3631")], [undefined, undefined]);
  assert.notEqual(find(BEFORE, "3631"), undefined);
  assert.notEqual(find(AFTER, "3661"), undefined);
  assert.deepEqual(find(half, "3661"), find(AFTER, "3661"));
  assert.equal(find(half, "3631"), undefined);
});
