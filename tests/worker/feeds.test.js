import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { ERROR_TTL_MS, FEEDS, TTL_MS, UpstreamError, createFeedCache } from "../../worker/feeds.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";

const fixture = (kind) => readFile(new URL(`../fixtures/${kind}/20261212T213011Z.pb`, import.meta.url));
const BODIES = {
  [FEEDS.vehicles.url]: await fixture("vehicle-positions"),
  [FEEDS.trips.url]: await fixture("trip-updates"),
};

/** A fake fetch serving the fixtures, or whatever `next` says for the next call. */
function fakeUpstream() {
  const fake = {
    calls: [],
    next: null,
    fetchFn: async (url, init) => {
      fake.calls.push(url);
      assert.ok(init.signal instanceof AbortSignal, "every fetch has a timeout");
      const next = fake.next;
      fake.next = null;
      if (next) return next();
      return new Response(BODIES[url]);
    },
  };
  return fake;
}

function clock(start = 1797111000_000) {
  const c = { t: start, now: () => c.t };
  return c;
}

test("each feed is fetched from its URL and decoded with its decoder", async () => {
  const up = fakeUpstream();
  const getFeed = createFeedCache({ fetchFn: up.fetchFn, now: clock().now });
  assert.deepEqual(await getFeed("vehicles"), decodeVehiclePositions(BODIES[FEEDS.vehicles.url]));
  assert.deepEqual(await getFeed("trips"), decodeTripUpdates(BODIES[FEEDS.trips.url]));
  assert.deepEqual(up.calls, [FEEDS.vehicles.url, FEEDS.trips.url]);
});

test("a feed is fetched once per TTL, dated from when the fetch settles", async () => {
  const up = fakeUpstream();
  const c = clock();
  const getFeed = createFeedCache({ fetchFn: up.fetchFn, now: c.now });
  const first = getFeed("vehicles");
  c.t += TTL_MS * 2; // a slow fetch: shared while under way, however long
  assert.equal(getFeed("vehicles"), first);
  await first; // its lifetime starts when it lands
  c.t += TTL_MS - 1;
  assert.equal(getFeed("vehicles"), first);
  assert.equal(up.calls.length, 1);
  c.t += 1;
  const second = getFeed("vehicles");
  assert.notEqual(second, first);
  await second;
  assert.equal(up.calls.length, 2);
});

test("callers during a fetch share it", async () => {
  const up = fakeUpstream();
  const getFeed = createFeedCache({ fetchFn: up.fetchFn, now: clock().now });
  const all = await Promise.all([getFeed("trips"), getFeed("trips"), getFeed("trips")]);
  assert.equal(up.calls.length, 1);
  assert.equal(all[0], all[2]);
});

async function rejectsWith(promise, message) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof UpstreamError);
    assert.equal(err.message, message);
    return true;
  });
}

test("a failure is kept for the error TTL, then retried", async () => {
  const up = fakeUpstream();
  const c = clock();
  const getFeed = createFeedCache({ fetchFn: up.fetchFn, now: c.now });
  up.next = () => new Response("busy", { status: 503 });
  await rejectsWith(getFeed("vehicles"), "the vehicles feed returned HTTP 503");
  c.t += ERROR_TTL_MS - 1;
  await rejectsWith(getFeed("vehicles"), "the vehicles feed returned HTTP 503");
  assert.equal(up.calls.length, 1);
  c.t += 1;
  assert.equal((await getFeed("vehicles")).vehicles.length, 906);
  assert.equal(up.calls.length, 2);
});

test("a failure is reported, not covered by the last good copy", async () => {
  const up = fakeUpstream();
  const c = clock();
  const getFeed = createFeedCache({ fetchFn: up.fetchFn, now: c.now });
  await getFeed("vehicles");
  c.t += TTL_MS;
  up.next = () => {
    throw new TypeError("network connection lost");
  };
  await rejectsWith(getFeed("vehicles"), "the vehicles feed could not be fetched: network connection lost");
});

test("a feed that doesn't decode is an upstream error", async () => {
  const up = fakeUpstream();
  const getFeed = createFeedCache({ fetchFn: up.fetchFn, now: clock().now });
  up.next = () => new Response("<html>maintenance</html>");
  await assert.rejects(getFeed("trips"), (err) => {
    assert.ok(err instanceof UpstreamError);
    assert.match(err.message, /^the trips feed could not be decoded: /);
    return true;
  });
});

test("an error that isn't the feed's fault is rethrown as is", async () => {
  const bug = new RangeError("a bug in the decoder");
  const feeds = {
    vehicles: {
      url: FEEDS.vehicles.url,
      decode: () => {
        throw bug;
      },
    },
  };
  const getFeed = createFeedCache({ fetchFn: fakeUpstream().fetchFn, now: clock().now, feeds });
  await assert.rejects(getFeed("vehicles"), (err) => err === bug);
});
