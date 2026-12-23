// The timetable files Near you's opened route and the stop and vehicle
// panels read, each loaded once and kept by route and date.

import { NO_LIVE_DATA } from "../lib/stop.js";
import { lastTimedStops, timetableDates } from "../lib/timetable.js";
import { keptFiles, loadStatus, loadTimetable } from "./data.js";
import { state } from "./state.js";

/** The files by fileId(). */
const files = keptFiles();
/** Those loaded: readTimetable()'s, by fileId(). */
const loaded = new Map();
/** `status.json`'s `timetables`, once loaded; null until then. */
let published = null;

/** A date's file is another one once phldetours.fyi publishes it from another release. */
const fileId = (key, { date, version }) => `${key} ${date} ${version}`;

/**
 * Load the files the routes `keys` need now (timetableDates) that aren't
 * loaded yet, and call `onLoad` as each comes. One that failed is tried
 * again when this is called after its wait.
 */
export function loadTimetables(keys, onLoad) {
  loadStatus().then(
    (status) => {
      published = status.timetables ?? null;
      for (const { date, version } of timetableDates(published, Date.now() / 1000)) {
        for (const key of keys) {
          const id = fileId(key, { date, version });
          files.ask(id, () => loadTimetable(key, date, version))?.then(
            (timetable) => {
              loaded.set(id, timetable);
              onLoad();
            },
            // Its route goes without timetable times, as while it loads.
            () => {},
          );
        }
      }
    },
    // The routes' notice says that phldetours.fyi can't be read.
    () => {},
  );
}

/** The `route_id`s of those of the routes `keys` that the live feed carries, whose trips loadArrivals() is asked for; none until routes.json is loaded. */
export const feedRouteIds = (keys) =>
  keys
    .filter((key) => !NO_LIVE_DATA.has(key))
    .map((key) => state.routes?.find((r) => r.key === key)?.route_id)
    .filter((id) => typeof id === "string");

/** stopRows()'s `feed` from loadArrivals()'s body; null when it has no trips. */
export function feedTrips({ feed_timestamp, trips }) {
  if (trips === null) return null;
  return { time: Number.isFinite(feed_timestamp) ? feed_timestamp : Date.now() / 1000, last: lastTimedStops(trips) };
}

/**
 * The timetables for the routes `keys` (stopRows()'s and vehicleDiagram()'s `timetables`): those whose every file
 * for `now` (POSIX seconds) is loaded and read. A route missing one adds
 * no times, since the times it has might not be the next ones.
 */
export function loadedTimetables(keys, now) {
  const ready = new Map();
  const dates = timetableDates(published, now);
  if (dates.length === 0) return ready;
  for (const key of keys) {
    const list = dates.map((dated) => loaded.get(fileId(key, dated)));
    if (list.every((timetable) => timetable !== undefined)) ready.set(key, list);
  }
  return ready;
}
