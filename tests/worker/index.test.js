import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { buildBody, parseRequest } from "../../worker/api.js";
import { FEEDS, UpstreamError } from "../../worker/feeds.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";
import worker, { BROWSER_MAX_AGE, handle } from "../../worker/index.js";

const fixture = (kind) => readFile(new URL(`../fixtures/${kind}/20261212T213011Z.pb`, import.meta.url));
const vehicleBytes = await fixture("vehicle-positions");
const tripBytes = await fixture("trip-updates");
const DECODED = { vehicles: decodeVehiclePositions(vehicleBytes), trips: decodeTripUpdates(tripBytes) };

const BASE = "https://live-api.example";
const request = (path, method = "GET") => new Request(BASE + path, { method });

/** A getFeed serving the decoded fixtures, recording what it was asked for. */
function fixtureFeeds() {
  const asked = [];
  const getFeed = async (name) => {
    asked.push(name);
    return DECODED[name];
  };
  return { asked, getFeed };
}

async function expectResponse(response, status, cacheControl, body) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(response.headers.get("cache-control"), cacheControl);
  assert.deepEqual(await response.json(), body);
}

const CACHEABLE = `public, max-age=${BROWSER_MAX_AGE}`;

test("a feed's response is the built body, with CORS and a short cache", async () => {
  const { asked, getFeed } = fixtureFeeds();
  const path = "/bus/arrivals?stops=5909";
  const expected = buildBody(parseRequest("GET", new URL(BASE + path)), DECODED.trips).body;
  await expectResponse(await handle(request(path), getFeed), 200, CACHEABLE, expected);
  assert.equal(expected.arrivals.length, 3);
  assert.deepEqual(asked, ["trips"]);
});

test("each path asks only for the feed it needs", async () => {
  const { asked, getFeed } = fixtureFeeds();
  const response = await handle(request("/bus/vehicles"), getFeed);
  assert.equal((await response.json()).vehicles.length, 906);
  assert.deepEqual(asked, ["vehicles"]);
});

test("a route's trips come from the trip feed, and may be cached like it", async () => {
  const { asked, getFeed } = fixtureFeeds();
  const response = await handle(request("/bus/routes/G1"), getFeed);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), CACHEABLE);
  assert.equal((await response.json()).trips.length, 15);
  assert.deepEqual(asked, ["trips"]);
});

test("a trip the feed lacks is a 404 that may be cached like the feed", async () => {
  const { getFeed } = fixtureFeeds();
  await expectResponse(await handle(request("/bus/trips/no-such-trip"), getFeed), 404, CACHEABLE, {
    feed_timestamp: 1797110990,
    error: "no trip update for trip no-such-trip",
  });
});

test("HEAD has the headers and no body", async () => {
  const { getFeed } = fixtureFeeds();
  const response = await handle(request("/bus/vehicles", "HEAD"), getFeed);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), CACHEABLE);
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.equal(await response.text(), "");
});

test("a bad request is answered without fetching a feed", async () => {
  const { asked, getFeed } = fixtureFeeds();
  await expectResponse(await handle(request("/bus/arrivals"), getFeed), 400, "no-store", {
    error: "stops is required: ?stops=<id>,<id>",
  });
  await expectResponse(await handle(request("/nowhere"), getFeed), 404, "no-store", {
    error: "no such path: /nowhere",
  });
  const post = await handle(request("/bus/vehicles", "POST"), getFeed);
  assert.equal(post.headers.get("allow"), "GET, HEAD");
  await expectResponse(post, 405, "no-store", { error: "method POST is not allowed" });
  assert.deepEqual(asked, []);
});

test("a feed that can't be had is a 502 that isn't cached", async () => {
  const getFeed = async () => {
    throw new UpstreamError("the trips feed returned HTTP 503");
  };
  await expectResponse(await handle(request("/bus/trips/869397"), getFeed), 502, "no-store", {
    error: "the trips feed returned HTTP 503",
  });
});

test("any other failure is a 500 that says no more, and is logged", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const bug = new TypeError("a bug");
  const getFeed = async () => {
    throw bug;
  };
  await expectResponse(await handle(request("/bus/vehicles"), getFeed), 500, "no-store", { error: "internal error" });
  assert.deepEqual(logged.mock.calls.map((c) => c.arguments), [[bug]]);
});

test("the Worker fetches through the global fetch and keeps the fetch alive", async (t) => {
  const fetched = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, FEEDS.vehicles.url);
    return new Response(vehicleBytes);
  });
  const waited = [];
  const ctx = { waitUntil: (p) => waited.push(p) };
  const response = await worker.fetch(request("/bus/vehicles"), {}, ctx);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).feed_timestamp, 1797111000);
  assert.equal(fetched.mock.callCount(), 1);
  assert.equal(waited.length, 1);
  await waited[0];
});
