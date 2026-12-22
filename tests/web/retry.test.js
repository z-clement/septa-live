import assert from "node:assert/strict";
import { test } from "node:test";
import { createKept, retryWait } from "../../web/lib/retry.js";

const SECOND = 1000;

/** A store with its clock in the test's hands, and a loader that gives what the test queues, in order. */
function harness() {
  const failures = [];
  const clock = { now: 1_800_000_000_000 };
  const kept = createKept({ now: () => clock.now, onFailure: (error) => failures.push(error.message) });
  const queue = [];
  const load = () => {
    const next = queue.shift();
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  return { kept, clock, failures, queue, load };
}

/** What a promise settles to: its value, or its error's message. */
const outcome = (promise) => promise.then((value) => ({ value }), (error) => ({ error: error.message }));

test("the wait doubles from 30 seconds, to at most 15 minutes", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 50].map((n) => retryWait(n) / SECOND), [30, 60, 120, 240, 480, 900, 900, 900]);
});

test("what loads is kept, and not asked for again", async () => {
  const { kept, clock, queue, load, failures } = harness();
  queue.push("routes");
  assert.deepEqual(await outcome(kept.ask("routes.json", load)), { value: "routes" });
  clock.now += 3600 * SECOND;
  assert.equal(kept.ask("routes.json", load), null);
  assert.deepEqual(await outcome(kept.get("routes.json", load)), { value: "routes" });
  assert.deepEqual([kept.failed(), failures], [[], []]);
});

test("a load under way is shared, not started again", async () => {
  const { kept, queue, load } = harness();
  queue.push("stops", "stops again");
  const loading = kept.ask("stops.geojson", load);
  assert.equal(kept.ask("stops.geojson", load), null);
  assert.equal(kept.get("stops.geojson", load), loading);
  assert.equal(kept.latest("stops.geojson"), loading);
  assert.equal(kept.latest("routes.json"), undefined);
  assert.deepEqual(await outcome(loading), { value: "stops" });
});

test("a failed load is tried again once its wait is over, then waits twice as long", async () => {
  const { kept, clock, queue, load, failures } = harness();
  queue.push(new Error("HTTP 503"), new Error("HTTP 502"), "stops");
  assert.deepEqual(await outcome(kept.ask("stops.geojson", load)), { error: "HTTP 503" });
  assert.deepEqual(kept.failed(), ["stops.geojson"]);

  clock.now += 30 * SECOND - 1;
  assert.equal(kept.ask("stops.geojson", load), null);
  assert.deepEqual(await outcome(kept.get("stops.geojson", load)), { error: "HTTP 503" });
  clock.now += 1;
  const second = kept.ask("stops.geojson", load);
  assert.deepEqual(kept.failed(), []);
  assert.deepEqual(await outcome(second), { error: "HTTP 502" });

  clock.now += 60 * SECOND - 1;
  assert.equal(kept.ask("stops.geojson", load), null);
  clock.now += 1;
  assert.deepEqual(await outcome(kept.ask("stops.geojson", load)), { value: "stops" });
  assert.deepEqual([kept.failed(), failures], [[], ["HTTP 503", "HTTP 502"]]);
});

test("each name waits on its own", async () => {
  const { kept, clock, queue, load } = harness();
  queue.push(new Error("HTTP 404"), "bus-56");
  await outcome(kept.ask("bus-53", load));
  assert.deepEqual(await outcome(kept.ask("bus-56", load)), { value: "bus-56" });
  clock.now += 10 * SECOND;
  assert.equal(kept.ask("bus-53", load), null);
  assert.deepEqual(kept.failed(), ["bus-53"]);
});

test("a load that fails for want of another file waits as long as that one, and is reported once", async () => {
  const { kept, clock, queue, load, failures } = harness();
  const routes = createKept({ now: () => clock.now, onFailure: (error) => failures.push(`again: ${error.message}`) });
  const loadRoute = async () => {
    await kept.get("status.json", load);
    return "bus-56";
  };
  queue.push(new Error("HTTP 503"), "status");
  await outcome(kept.get("status.json", load));
  clock.now += 20 * SECOND;
  assert.deepEqual(await outcome(routes.ask("bus-56", loadRoute)), { error: "HTTP 503" });
  clock.now += 10 * SECOND - 1;
  assert.equal(routes.ask("bus-56", loadRoute), null);
  clock.now += 1;
  assert.deepEqual(await outcome(routes.ask("bus-56", loadRoute)), { value: "bus-56" });
  assert.deepEqual(failures, ["HTTP 503"]);
});

test("hurry() ends the waits and their doubling, so a rider's tries don't put off the next", async () => {
  const { kept, clock, queue, load } = harness();
  queue.push(new Error("HTTP 503"), new Error("HTTP 503"), new Error("HTTP 503"), "stops");
  await outcome(kept.ask("stops.geojson", load));
  for (let i = 0; i < 2; i++) {
    kept.hurry();
    assert.deepEqual(await outcome(kept.ask("stops.geojson", load)), { error: "HTTP 503" });
  }
  clock.now += 30 * SECOND - 1;
  assert.equal(kept.ask("stops.geojson", load), null);
  clock.now += 1;
  assert.deepEqual(await outcome(kept.ask("stops.geojson", load)), { value: "stops" });
});

test("a value set is held, and forget() has everything loaded again", async () => {
  const { kept, queue, load } = harness();
  kept.set("status.json", "newer status");
  assert.deepEqual(await outcome(kept.get("status.json", load)), { value: "newer status" });
  kept.forget();
  queue.push("status");
  assert.equal(kept.latest("status.json"), undefined);
  assert.deepEqual(await outcome(kept.get("status.json", load)), { value: "status" });
});
