// Save one snapshot of SEPTA's live feeds, untouched, for use as fixtures.
//
// Usage: node ingest/snapshot.js [out_dir]   (default: tests/fixtures)
//
// Writes <out_dir>/<source>/<stamp>.<ext> (the body, byte for byte) and
// <stamp>.meta.json beside it. Nothing is written unless every source
// fetches cleanly, so the snapshots in one run are from the same moment.

import { createHash } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const SOURCES = [
  {
    name: "vehicle-positions",
    url: "https://www3.septa.org/gtfsrt/septa-pa-us/Vehicle/rtVehiclePosition.pb",
    ext: "pb",
  },
  {
    name: "trip-updates",
    url: "https://www3.septa.org/gtfsrt/septa-pa-us/Trip/rtTripUpdates.pb",
    ext: "pb",
  },
];

const KEPT_HEADERS = ["content-type", "last-modified", "date", "etag", "cache-control"];

/** A UTC timestamp safe for file names: `20261212T210503Z`. */
export function stampOf(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

/**
 * Fetch one source.
 *
 * @returns {Promise<{body: Uint8Array, meta: object}>} `meta` holds the URL,
 *   fetch time, status, the headers in KEPT_HEADERS (null when absent),
 *   the byte count and the body's sha256.
 * @throws {Error} on a non-2xx status or an empty body.
 */
export async function fetchSource(source, fetchFn, now) {
  const response = await fetchFn(source.url);
  if (!response.ok) {
    throw new Error(`${source.name}: HTTP ${response.status} from ${source.url}`);
  }
  const body = new Uint8Array(await response.arrayBuffer());
  if (body.length === 0) {
    throw new Error(`${source.name}: empty body from ${source.url}`);
  }
  const headers = Object.fromEntries(KEPT_HEADERS.map((h) => [h, response.headers.get(h)]));
  const meta = {
    source: source.name,
    url: source.url,
    fetched_at: now.toISOString(),
    status: response.status,
    headers,
    bytes: body.length,
    sha256: createHash("sha256").update(body).digest("hex"),
  };
  return { body, meta };
}

async function writeAtomic(path, data) {
  const tmp = `${path}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, path);
}

/**
 * Fetch every source, then write each body and its metadata.
 *
 * @returns {Promise<string[]>} the paths written.
 */
export async function snapshot(outDir, { fetchFn = fetch, now = new Date(), sources = SOURCES } = {}) {
  const results = await Promise.all(sources.map((s) => fetchSource(s, fetchFn, now)));
  const stamp = stampOf(now);
  const written = [];
  for (const [i, { body, meta }] of results.entries()) {
    const dir = join(outDir, sources[i].name);
    await mkdir(dir, { recursive: true });
    const bodyPath = join(dir, `${stamp}.${sources[i].ext}`);
    const metaPath = join(dir, `${stamp}.meta.json`);
    await writeAtomic(bodyPath, body);
    await writeAtomic(metaPath, `${JSON.stringify(meta, null, 2)}\n`);
    written.push(bodyPath, metaPath);
  }
  return written;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = process.argv[2] ?? "tests/fixtures";
  for (const path of await snapshot(outDir)) console.log(path);
}
