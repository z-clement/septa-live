// Save one snapshot of a set of sources, untouched, for use as fixtures.
//
// Usage: node ingest/snapshot.js [set] [out_dir]
//   set: feeds (SEPTA's live feeds, the default), detours
//   (phldetours.fyi's published data) or timetables (two routes'
//   timetables for today in Philadelphia, with status.json and the live
//   feeds, to join them); out_dir defaults to tests/fixtures.
//
// Writes <out_dir>/<source>/<stamp>.<ext> (the body, byte for byte) and
// <stamp>.meta.json beside it. Nothing is written unless every source
// fetches cleanly, so the snapshots in one run are from the same moment.

import { createHash } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { FEEDS } from "../worker/feeds.js";

const DETOURS_DATA = "https://phldetours.fyi/data";

export const SOURCE_SETS = {
  feeds: [
    { name: "vehicle-positions", url: FEEDS.vehicles.url, ext: "pb" },
    { name: "trip-updates", url: FEEDS.trips.url, ext: "pb" },
  ],
  detours: [
    { name: "detours-status", url: `${DETOURS_DATA}/status.json`, ext: "json" },
    { name: "detours-routes", url: `${DETOURS_DATA}/routes.json`, ext: "json" },
    { name: "detours-starts", url: `${DETOURS_DATA}/starts.geojson`, ext: "geojson" },
    { name: "detours-paths", url: `${DETOURS_DATA}/paths.geojson`, ext: "geojson" },
    { name: "detours-stops", url: `${DETOURS_DATA}/stops.geojson`, ext: "geojson" },
    // A bus route with a detour and a rare shape, a light-coloured trolley, and a shuttle with no shapes;
    // then the routes of the stops at Erie & Broad (23, 53, 56, and the metro, which has no live data).
    ...["bus-47", "bus-G1", "bus-D1_BUS", "bus-23", "bus-53", "bus-56", "bus-B1", "bus-B2", "bus-B3", "bus-16"].map((key) => ({
      name: `detours-route-${key}`,
      url: `${DETOURS_DATA}/routes/${key}.json`,
      ext: "json",
    })),
  ],
  // A metro line, and a bus route at Erie & Broad.
  timetables: (now) => {
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(now);
    return [
      { name: "detours-status", url: `${DETOURS_DATA}/status.json`, ext: "json" },
      ...["bus-L1", "bus-53"].map((key) => ({
        name: `detours-timetable-${key}`,
        url: `${DETOURS_DATA}/timetable/${key}/${date}.json`,
        ext: "json",
      })),
      ...SOURCE_SETS.feeds,
    ];
  },
};

/**
 * Read the command line's arguments (after the script's path).
 *
 * @param now the moment a set that depends on the date is built for.
 * @returns {{sources: object[], outDir: string}}
 * @throws {Error} when the set isn't one of SOURCE_SETS, so an out_dir
 *   given alone isn't taken for a set.
 */
export function parseArgs(args, now = new Date()) {
  const [set = "feeds", outDir = "tests/fixtures"] = args;
  if (!Object.hasOwn(SOURCE_SETS, set)) {
    throw new Error(`unknown set "${set}": use ${Object.keys(SOURCE_SETS).join(", ")}`);
  }
  const sources = SOURCE_SETS[set];
  return { sources: typeof sources === "function" ? sources(now) : sources, outDir };
}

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
export async function snapshot(outDir, { fetchFn = fetch, now = new Date(), sources = SOURCE_SETS.feeds } = {}) {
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
  const now = new Date();
  const { sources, outDir } = parseArgs(process.argv.slice(2), now);
  for (const path of await snapshot(outDir, { sources, now })) console.log(path);
}
