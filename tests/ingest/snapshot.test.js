process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { fetchSource, snapshot, stampOf } from "../../ingest/snapshot.js";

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
