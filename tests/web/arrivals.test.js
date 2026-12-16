import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { MAX_STOPS, chunked, joinArrivals } from "../../web/lib/arrivals.js";
import { metresBetween } from "../../web/lib/nearby.js";
import { stopEntries } from "../../web/lib/stop.js";
import * as worker from "../../worker/api.js";
import { decodeTripUpdates } from "../../worker/gtfsrt.js";

const fixture = (path) => new URL(`../fixtures/${path}`, import.meta.url);
const trips = decodeTripUpdates(readFileSync(fixture("trip-updates/20261212T213011Z.pb")));
const ENTRIES = stopEntries(JSON.parse(readFileSync(fixture("detours-stops/20261214T143904Z.geojson"), "utf8")));

const CITY_HALL = [-75.1635, 39.9526];
const nearest = (n) =>
  [...ENTRIES.values()]
    .filter((e) => e.position)
    .sort((a, b) => metresBetween(a.position, CITY_HALL) - metresBetween(b.position, CITY_HALL))
    .slice(0, n)
    .map((e) => e.stop_id);

const arrivalsBody = (stopIds) => worker.buildBody({ kind: "arrivals", feed: "trips", stopIds }, trips).body;

test("MAX_STOPS is the Worker's", () => {
  assert.equal(MAX_STOPS, worker.MAX_STOPS);
});

test("chunked drops repeats and splits into runs of at most the size", () => {
  assert.deepEqual(chunked(["5909", "23431", "5909", "21260", "16", "17"], 2), [["5909", "23431"], ["21260", "16"], ["17"]]);
  assert.deepEqual(chunked(["5909"]), [["5909"]]);
  assert.deepEqual(chunked([]), []);
});

test("joinArrivals over chunks of the 24 stops nearest City Hall matches one request for all 24", () => {
  const ids = nearest(24);
  const chunks = chunked(ids);
  assert.deepEqual(chunks.map((c) => c.length), [20, 4]);
  const joined = joinArrivals(chunks.map(arrivalsBody));
  const whole = arrivalsBody(ids);
  assert.ok(joined.arrivals.length > 100);
  assert.equal(joined.feed_timestamp, whole.feed_timestamp);
  const times = joined.arrivals.map((a) => a.arrival ?? a.departure ?? Infinity);
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  // Visits at the same second are in feed order in one request but in
  // chunk order once joined, so compare with ties broken the same way.
  assert.deepEqual(byTimeThenVisit(joined.arrivals), byTimeThenVisit(whole.arrivals));
});

const byTimeThenVisit = (list) =>
  list
    .map((a) => [a.arrival ?? a.departure ?? Infinity, `${a.stop_id} ${a.trip_id} ${a.stop_sequence}`, a])
    .sort(([ta, ka], [tb, kb]) => ta - tb || ka.localeCompare(kb))
    .map(([, , a]) => a);

test("joinArrivals keeps the oldest feed time, and none when any is unknown", () => {
  const visit = (stop_id, arrival) => ({ stop_id, arrival, departure: null });
  const a = { feed_timestamp: 1765575011, arrivals: [visit("5909", 1765575300), visit("5909", null)] };
  const b = { feed_timestamp: 1765574981, arrivals: [visit("21260", 1765575100)] };
  assert.deepEqual(joinArrivals([a, b]), {
    feed_timestamp: 1765574981,
    arrivals: [visit("21260", 1765575100), visit("5909", 1765575300), visit("5909", null)],
  });
  assert.equal(joinArrivals([a, { ...b, feed_timestamp: null }]).feed_timestamp, null);
  assert.deepEqual(joinArrivals([]), { feed_timestamp: null, arrivals: [] });
});
