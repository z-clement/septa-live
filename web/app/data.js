// Fetching phldetours.fyi's files and the Worker's bodies, each checked for
// the shape the page reads. A failed or malformed fetch rejects, as does one
// that takes too long.

import { chunked, joinArrivals } from "../lib/arrivals.js";
import { isOld } from "../lib/capsule.js";
import { routeDirections } from "../lib/directions.js";
import { createKept } from "../lib/retry.js";
import { checkRouteDetail, routeLines } from "../lib/route.js";
import { checkStatus } from "../lib/status.js";
import { stopEntries } from "../lib/stop.js";
import { readTimetable } from "../lib/timetable.js";
import { DETOURS_DATA, FILE_LIMIT_MS, LIVE_LIMIT_MS, WORKER } from "./config.js";

async function getJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.json();
}

/** The Worker's body at `path`. */
const getLive = (path) => getJson(`${WORKER}${path}`, { signal: AbortSignal.timeout(LIVE_LIMIT_MS) });

/** fetch()'s options for phldetours.fyi's files: never the browser's copy unchecked, which can be from before the status just read. */
const publishedOptions = () => ({ cache: "no-cache", signal: AbortSignal.timeout(FILE_LIMIT_MS) });

/** One of phldetours.fyi's files. */
const getPublished = (name) => getJson(`${DETOURS_DATA}/${name}`, publishedOptions());

async function fetchStatus() {
  const status = await getPublished("status.json");
  checkStatus(status);
  return status;
}

/** A store of files (createKept) on the page's clock, each failure logged once. */
export const keptFiles = () => createKept({ now: () => Date.now(), onFailure: (error) => console.error(error) });

/** phldetours.fyi's files that are one for the whole page, by name. */
export const files = keptFiles();

/** phldetours.fyi's checked `status.json`, as last held: no other file of it is read under another schema. */
export const loadStatus = () => files.get("status.json", fetchStatus);

/** phldetours.fyi's `status.json` fetched again, when it was made at another time than the one held; else null. */
export async function newerStatus() {
  const held = await loadStatus();
  const status = await fetchStatus();
  return status.generated_at === held.generated_at ? null : status;
}

/** Hold newerStatus()'s, once the files that go with it are read. */
export const holdStatus = (status) => files.set("status.json", status);

/**
 * The route `key`'s timetable for a service date (readTimetable). A route
 * with no trips that date has no file: an empty Map.
 */
export async function loadTimetable(key, date, version) {
  await loadStatus();
  const url = `${DETOURS_DATA}/timetable/${encodeURIComponent(key)}/${date}.json`;
  const response = await fetch(url, publishedOptions());
  if (response.status === 404) return new Map();
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return readTimetable(await response.json(), date, version);
}

/** routes.json's list of routes. */
export async function loadRoutes() {
  await loadStatus();
  const list = await getPublished("routes.json");
  if (!Array.isArray(list)) throw new Error("routes.json is not a list");
  return list;
}

async function features(name) {
  const collection = await getPublished(name);
  if (!Array.isArray(collection?.features)) throw new Error(`${name} has no feature list`);
  return collection.features;
}

/**
 * The detours as `{starts, paths, unmatched, generated_at}`: the first two
 * each a list of GeoJSON features, the others the status's own.
 *
 * @param status the status they were published with, when it isn't yet the one held.
 */
export async function loadDetours(status = null) {
  const { unmatched, generated_at } = status ?? (await loadStatus());
  const [starts, paths] = await Promise.all([features("starts.geojson"), features("paths.geojson")]);
  return { starts, paths, unmatched, generated_at };
}

/** The route `key`'s file, as `{lines, directions, routeDetours}` (routeLines, routeDirections, and its `detours` unchecked). */
export async function loadRoute(key) {
  await loadStatus();
  const detail = await getPublished(`routes/${encodeURIComponent(key)}.json`);
  checkRouteDetail(detail, key);
  return { lines: routeLines(detail), directions: routeDirections(detail), routeDetours: detail.detours };
}

/** The bus stops by id (stopEntries). */
export async function loadStops() {
  await loadStatus();
  return stopEntries({ features: await features("stops.geojson") });
}

/**
 * Whether the Worker's last answer, which came at `received` (POSIX
 * seconds, or null or undefined for none), stays on view when a newer one
 * can't be had: until it is as old as a position drawn hollow.
 */
export const staysShown = (received) => !isOld(received, Date.now() / 1000);

const idList = (ids) => ids.map(encodeURIComponent).join(",");

async function arrivalsBody(query) {
  const path = `/bus/arrivals?${query}`;
  const body = await getLive(path);
  if (!Array.isArray(body?.arrivals)) throw new Error(`${path} has no arrival list`);
  return body;
}

/**
 * The Worker's arrivals at the stops `ids`, and the trips of the routes
 * `routeIds`, asked in as many requests as its MAX_STOPS needs; any failed
 * request fails the whole.
 *
 * @returns `{feed_timestamp, arrivals, trips}`: joinArrivals()'s, and
 *   `trips` null when no route is named or the Worker gives none.
 */
export async function loadArrivals(ids, routeIds = []) {
  const routes = routeIds.length === 0 ? "" : `&routes=${idList(routeIds)}`;
  const bodies = await Promise.all(chunked(ids).map((chunk, i) => arrivalsBody(`stops=${idList(chunk)}${i === 0 ? routes : ""}`)));
  return { ...joinArrivals(bodies), trips: Array.isArray(bodies[0]?.trips) ? bodies[0].trips : null };
}

/** Every vehicle in the Worker's feed, and the feed's time: `{vehicles, feedTime}`, `feedTime` POSIX seconds or null. */
export async function loadVehicles() {
  const body = await getLive("/bus/vehicles");
  if (!Array.isArray(body?.vehicles)) throw new Error("/bus/vehicles has no vehicle list");
  return { vehicles: body.vehicles, feedTime: Number.isFinite(body.feed_timestamp) ? body.feed_timestamp : null };
}

/** The Worker's body of trips naming the vehicle `id`: `{feed_timestamp, trips}`. */
export async function loadVehicleTrips(id) {
  const path = `/bus/vehicles/${encodeURIComponent(id)}/trips`;
  const body = await getLive(path);
  if (!Array.isArray(body?.trips)) throw new Error(`${path} has no trip list`);
  return body;
}

/** The Worker's body of the route `routeId`'s trips: `{feed_timestamp, trips}`. */
export async function loadRouteTrips(routeId) {
  const path = `/bus/routes/${encodeURIComponent(routeId)}`;
  const body = await getLive(path);
  if (!Array.isArray(body?.trips)) throw new Error(`${path} has no trip list`);
  return body;
}
