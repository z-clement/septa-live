process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { SOURCE_SETS, fetchSource, parseArgs, snapshot, stampOf } from "../../ingest/snapshot.js";

const SOURCES = [
  { name: "feed-a", url: "https://example.test/a.pb", ext: "pb" },
  { name: "feed-b", url: "https://example.test/b.json", ext: "json" },
];

// Bytes that aren't valid UTF-8, so any text decoding along the way shows.
const PB = new Uint8Array([0x0a, 0xff, 0x00, 0xc3, 0x28, 0x12]);
const JSON_BODY = new TextEncoder().encode('{"routes":[1,2,3]}');

function fakeFetch(responses) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const r = responses[url];
    return new Response(r.body, { status: r.status ?? 200, headers: r.headers ?? {} });
  };
  fn.calls = calls;
  return fn;
}

const NOW = new Date(Date.UTC(2026, 11, 12, 21, 5, 3, 456));

test("stampOf is UTC whatever the local time zone", () => {
  assert.equal(stampOf(NOW), "20261212T210503Z");
});

test("parseArgs defaults to the feeds and the fixtures folder", () => {
  assert.deepEqual(parseArgs([]), { sources: SOURCE_SETS.feeds, outDir: "tests/fixtures" });
});

test("parseArgs picks the named set and folder", () => {
  assert.deepEqual(parseArgs(["detours", "/tmp/out"]), { sources: SOURCE_SETS.detours, outDir: "/tmp/out" });
  assert.deepEqual(
    SOURCE_SETS.detours.map((s) => [s.name, s.url, s.ext]),
    [
      ["detours-status", "https://phldetours.fyi/data/status.json", "json"],
      ["detours-routes", "https://phldetours.fyi/data/routes.json", "json"],
      ["detours-starts", "https://phldetours.fyi/data/starts.geojson", "geojson"],
      ["detours-paths", "https://phldetours.fyi/data/paths.geojson", "geojson"],
      ["detours-stops", "https://phldetours.fyi/data/stops.geojson", "geojson"],
      ["detours-route-bus-47", "https://phldetours.fyi/data/routes/bus-47.json", "json"],
      ["detours-route-bus-G1", "https://phldetours.fyi/data/routes/bus-G1.json", "json"],
      ["detours-route-bus-D1_BUS", "https://phldetours.fyi/data/routes/bus-D1_BUS.json", "json"],
      ["detours-route-bus-23", "https://phldetours.fyi/data/routes/bus-23.json", "json"],
      ["detours-route-bus-53", "https://phldetours.fyi/data/routes/bus-53.json", "json"],
      ["detours-route-bus-56", "https://phldetours.fyi/data/routes/bus-56.json", "json"],
      ["detours-route-bus-B1", "https://phldetours.fyi/data/routes/bus-B1.json", "json"],
      ["detours-route-bus-B2", "https://phldetours.fyi/data/routes/bus-B2.json", "json"],
      ["detours-route-bus-B3", "https://phldetours.fyi/data/routes/bus-B3.json", "json"],
      ["detours-route-bus-16", "https://phldetours.fyi/data/routes/bus-16.json", "json"],
    ],
  );
});

test("parseArgs builds the timetables for the date in Philadelphia, with status.json and the feeds", () => {
  // 03:30Z on the 17th: still the 16th in Philadelphia, already the 17th in Tokyo.
  const late = new Date(Date.UTC(2026, 11, 17, 3, 30));
  const { sources, outDir } = parseArgs(["timetables"], late);
  assert.equal(outDir, "tests/fixtures");
  assert.deepEqual(
    sources.map((s) => [s.name, s.url, s.ext]),
    [
      ["detours-status", "https://phldetours.fyi/data/status.json", "json"],
      ["detours-timetable-bus-L1", "https://phldetours.fyi/data/timetable/bus-L1/2026-12-16.json", "json"],
      ["detours-timetable-bus-53", "https://phldetours.fyi/data/timetable/bus-53/2026-12-16.json", "json"],
      ["vehicle-positions", SOURCE_SETS.feeds[0].url, "pb"],
      ["trip-updates", SOURCE_SETS.feeds[1].url, "pb"],
    ],
  );
});

test("parseArgs refuses an unknown set, so a folder alone isn't taken for one", () => {
  assert.throws(() => parseArgs(["tests/fixtures"]), /unknown set "tests\/fixtures": use feeds, detours, timetables/);
  assert.throws(() => parseArgs(["toString"]), /unknown set "toString"/);
});

test("fetchSource keeps the body and describes it", async () => {
  const fetchFn = fakeFetch({
    "https://example.test/a.pb": {
      body: PB,
      headers: { "content-type": "application/octet-stream", "last-modified": "Sat, 12 Dec 2026 21:04:58 GMT" },
    },
  });
  const { body, meta } = await fetchSource(SOURCES[0], fetchFn, NOW);
  assert.deepEqual(body, PB);
  assert.deepEqual(meta, {
    source: "feed-a",
    url: "https://example.test/a.pb",
    fetched_at: "2026-12-12T21:05:03.456Z",
    status: 200,
    headers: {
      "content-type": "application/octet-stream",
      "last-modified": "Sat, 12 Dec 2026 21:04:58 GMT",
      date: null,
      etag: null,
      "cache-control": null,
    },
    bytes: 6,
    sha256: "e0c560108c4d1546afb1be0fae776c93792fa0103e1f3f7dce9c11350fc4e30d",
  });
});

test("fetchSource rejects a non-2xx status", async () => {
  const fetchFn = fakeFetch({ "https://example.test/a.pb": { body: "busy", status: 503 } });
  await assert.rejects(fetchSource(SOURCES[0], fetchFn, NOW), /feed-a: HTTP 503/);
});

test("fetchSource rejects an empty body", async () => {
  const fetchFn = fakeFetch({ "https://example.test/a.pb": { body: new Uint8Array() } });
  await assert.rejects(fetchSource(SOURCES[0], fetchFn, NOW), /feed-a: empty body/);
});

test("snapshot writes each body untouched with its metadata", async () => {
  const out = await mkdtemp(join(tmpdir(), "snapshot-"));
  const fetchFn = fakeFetch({
    "https://example.test/a.pb": { body: PB },
    "https://example.test/b.json": { body: JSON_BODY },
  });
  const written = await snapshot(out, { fetchFn, now: NOW, sources: SOURCES });
  assert.deepEqual(written, [
    join(out, "feed-a", "20261212T210503Z.pb"),
    join(out, "feed-a", "20261212T210503Z.meta.json"),
    join(out, "feed-b", "20261212T210503Z.json"),
    join(out, "feed-b", "20261212T210503Z.meta.json"),
  ]);
  assert.deepEqual(new Uint8Array(await readFile(written[0])), PB);
  assert.deepEqual(new Uint8Array(await readFile(written[2])), JSON_BODY);
  const metaB = JSON.parse(await readFile(written[3], "utf8"));
  assert.equal(metaB.source, "feed-b");
  assert.equal(metaB.bytes, JSON_BODY.length);
  assert.deepEqual((await readdir(join(out, "feed-a"))).sort(), ["20261212T210503Z.meta.json", "20261212T210503Z.pb"]);
});

test("snapshot writes nothing when any source fails", async () => {
  const out = await mkdtemp(join(tmpdir(), "snapshot-"));
  const fetchFn = fakeFetch({
    "https://example.test/a.pb": { body: PB },
    "https://example.test/b.json": { body: "", status: 500 },
  });
  await assert.rejects(snapshot(out, { fetchFn, now: NOW, sources: SOURCES }), /feed-b: HTTP 500/);
  assert.deepEqual(await readdir(out), []);
});
