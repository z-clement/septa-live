// The browser test's server: web/ as it is published, with phldetours.fyi,
// the Worker and the map library answered by fixtures and a stand-in, so the
// page asks nothing of another machine.

import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";
import { DETOURS_DATA, WORKER } from "../../web/app/config.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";
import { handle } from "../../worker/index.js";

const WEB = new URL("../../web/", import.meta.url);
const FIXTURES = new URL("../fixtures/", import.meta.url);

/** The live feeds' snapshot, with the status and timetables saved beside it. */
const LIVE = "20261216T221628Z";
/** The snapshot of phldetours.fyi's other files. */
const DETOURS = "20261214T143904Z";
/** When the live feeds were saved, in ms: the page's clock starts here, so their times are minutes ahead. */
export const SAVED_AT = Date.parse("2026-12-16T22:16:28Z");

/** phldetours.fyi's files by path, each a file in tests/fixtures/. A view of a route with no file here fails the test. */
const DATA_FILES = {
  "/data/status.json": `detours-status/${LIVE}.json`,
  "/data/routes.json": `detours-routes/${DETOURS}.json`,
  "/data/starts.geojson": `detours-starts/${DETOURS}.geojson`,
  "/data/paths.geojson": `detours-paths/${DETOURS}.geojson`,
  "/data/stops.geojson": `detours-stops/${DETOURS}.geojson`,
  "/data/routes/bus-16.json": "detours-route-bus-16/20261214T151158Z.json",
  "/data/routes/bus-23.json": `detours-route-bus-23/${DETOURS}.json`,
  "/data/routes/bus-53.json": `detours-route-bus-53/${DETOURS}.json`,
  "/data/routes/bus-56.json": `detours-route-bus-56/${DETOURS}.json`,
  "/data/routes/bus-47.json": "detours-route-bus-47/20261214T041848Z.json",
  "/data/routes/bus-G1.json": "detours-route-bus-G1/20261214T041848Z.json",
  "/data/timetable/bus-53/2026-12-16.json": `detours-timetable-bus-53/${LIVE}.json`,
};

const TYPES = {
  ".css": "text/css",
  ".geojson": "application/json",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".mjs": "text/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};
/** A path's content type; one with no extension is the Worker's. */
const typeOf = (path) => TYPES[extname(path)] ?? "application/json";

/** web/app/config.js with phldetours.fyi and the Worker at `origin`; throws when it no longer holds their addresses. */
async function configAt(origin) {
  let text = await readFile(new URL("app/config.js", WEB), "utf8");
  for (const [address, local] of [[DETOURS_DATA, `${origin}/data`], [WORKER, origin]]) {
    if (!text.includes(`"${address}"`)) throw new Error(`web/app/config.js doesn't hold ${address} as written`);
    text = text.replace(`"${address}"`, `"${local}"`);
  }
  return text;
}

/**
 * Start the server on a free port of this machine.
 *
 * A path is an address's path alone, without its query: `/data/routes.json`
 * for phldetours.fyi, `/bus/vehicles` for the Worker, and any file of web/.
 *
 * @returns `{origin, port, unexpected, asked, fixture, fail, answer, restore, hold, reset, close}`:
 *   `unexpected` lists the requests nothing here answers;
 *   `asked(path)` counts the requests for a path since the last reset();
 *   `fixture(path)` resolves to one of phldetours.fyi's files as saved,
 *   parsed, for a test to change and answer() with;
 *   `fail(path, status)` makes a path fail (HTTP 503 by default);
 *   `answer(path, body, status)` gives it another body (a string, bytes, or
 *   an object sent as JSON); `restore(path)` undoes either; `hold(path)`
 *   keeps a path's answers back until the function it returns is called;
 *   `reset()` undoes them all, and empties `unexpected` and the counts.
 */
export async function startServer() {
  const feeds = {
    vehicles: decodeVehiclePositions(new Uint8Array(await readFile(new URL(`vehicle-positions/${LIVE}.pb`, FIXTURES)))),
    trips: decodeTripUpdates(new Uint8Array(await readFile(new URL(`trip-updates/${LIVE}.pb`, FIXTURES)))),
  };
  const changed = new Map();
  const held = new Map();
  const unexpected = [];
  const asked = new Map();
  let origin;

  const saved = (path) => readFile(new URL(DATA_FILES[path], FIXTURES));

  /** A path's `{status, body}`, or null when nothing answers it. */
  async function reply(url) {
    const path = decodeURIComponent(url.pathname);
    await held.get(path);
    if (changed.has(path)) return changed.get(path);
    if (path.startsWith("/bus/")) {
      const response = await handle(new Request(url), async (name) => feeds[name]);
      return { status: response.status, body: await response.text() };
    }
    if (Object.hasOwn(DATA_FILES, path)) return { status: 200, body: await saved(path) };
    // The page reads a missing timetable as a route with no trips that date.
    if (path.startsWith("/data/timetable/")) return { status: 404, body: "" };
    if (path === "/app/config.js") return { status: 200, body: await configAt(origin) };
    if (path.endsWith("/maplibre-gl.mjs")) return { status: 200, body: await readFile(new URL("map.mjs", import.meta.url)) };
    try {
      return { status: 200, body: await readFile(new URL(path === "/" ? "index.html" : `.${path}`, WEB)) };
    } catch {
      return null;
    }
  }

  const server = createServer(async (request, response) => {
    // Firefox's proxy is this server (firefox.mjs), so an address elsewhere arrives whole.
    if (!request.url.startsWith("/")) {
      response.writeHead(403).end();
      return;
    }
    const url = new URL(request.url, origin);
    asked.set(url.pathname, (asked.get(url.pathname) ?? 0) + 1);
    let found;
    try {
      found = await reply(url);
    } catch (error) {
      unexpected.push(`${request.url} (${error.message})`);
      response.writeHead(500).end();
      return;
    }
    if (found === null) unexpected.push(request.url);
    const { status, body } = found ?? { status: 404, body: "" };
    const type = url.pathname === "/" ? TYPES[".html"] : typeOf(url.pathname);
    // Never cached, not even for the Worker's 5 seconds: the browser's cache keeps real time, not the page's clock.
    response.writeHead(status, { "content-type": type, "cache-control": "no-store" }).end(body);
  });
  server.on("connect", (request, socket) => socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"));
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  origin = `http://127.0.0.1:${port}`;

  return {
    origin,
    port,
    unexpected,
    asked: (path) => asked.get(path) ?? 0,
    fixture: async (path) => JSON.parse(await saved(path)),
    fail(path, status = 503) {
      changed.set(path, { status, body: "" });
    },
    answer(path, body, status = 200) {
      const sent = typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body);
      changed.set(path, { status, body: sent });
    },
    restore(path) {
      changed.delete(path);
    },
    hold(path) {
      const { promise, resolve } = Promise.withResolvers();
      held.set(path, promise);
      return resolve;
    },
    reset() {
      changed.clear();
      held.clear();
      asked.clear();
      unexpected.length = 0;
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
