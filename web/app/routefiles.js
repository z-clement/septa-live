// The route files the views read, each loaded once and kept by key.

import { keptFiles, loadRoute } from "./data.js";
import { showDetourListFile } from "./detourlist.js";
import { showDetourPlaceLive } from "./detourplace.js";
import { nearbyListed, refreshNearbyArrivals, showNearbyLive } from "./nearby.js";
import { DETOURS_MAY_BE_OLD, setNotice } from "./notices.js";
import { showPlaceLive } from "./place.js";
import { showFocusFile } from "./route.js";
import { state } from "./state.js";
import { showStopLive } from "./stop.js";
import { redraw } from "./style.js";
import { showVehicleLive } from "./vehicle.js";

/** The files by key: loadRoute()'s. */
const files = keptFiles();
/** The settled route files' directions by key, for stopRows and the vehicle panel: null when the file can't be read. */
export const fileDirections = new Map();
/** The settled route files' detours by key, for stopRows. */
export const fileDetours = new Map();
/** The settled route files' lines (routeLines) by key, for stopLines: null when the file can't be read. */
export const fileLines = new Map();
/** How many times the three above have changed. */
let changes = 0;
/** A number that differs once any route's file has given something new, for work done only when it has. */
export const routeFilesVersion = () => changes;
/** The keys whose file couldn't be read again, so what it gave before may be out of date. */
const unread = new Set();

/** What to call when a file settles (onRouteFile()). */
const listeners = [];

/** Have `run` called each time a route's file gives something new, or first can't be read. */
export const onRouteFile = (run) => listeners.push(run);

/**
 * Have each route's file read again the next time it is asked for; until
 * that settles, what it gave stays. One that had failed is read again now,
 * on view or not, since a notice may stand for it.
 */
export function forgetRouteFiles() {
  const again = [...files.failed(), ...unread];
  files.forget();
  loadRouteFiles(again);
}

/** Load the files that failed again, each once its wait is over. */
export const retryRouteFiles = () => loadRouteFiles(files.failed());

/** End the failed files' waits, for a rider who has just opened a route. */
export const hurryRouteFiles = files.hurry;

/**
 * Load the file of each route `keys` names, unless it is loaded, under way
 * or waiting after a failure, and draw the views again as each settles. One
 * read again that fails leaves what it gave before.
 */
export function loadRouteFiles(keys) {
  for (const key of keys) {
    const loading = files.ask(key, () => loadRoute(key));
    loading?.then(
      (loaded) => settle(key, loading, loaded),
      () => settle(key, loading, null),
    );
  }
}

/** Hold what the route `key`'s load `loading` gave, null when it failed, and draw the views that read it. */
function settle(key, loading, loaded) {
  // Forgotten while it loaded, so it may be older than what is held.
  if (files.latest(key) !== loading && fileDirections.has(key)) return;
  const first = !fileDirections.has(key);
  const had = !first && fileDirections.get(key) !== null;
  // A route that is no longer published has no file, nor any detours to be out of date.
  if (loaded === null && had && state.routes?.some((r) => r.key === key)) unread.add(key);
  else unread.delete(key);
  setNotice(DETOURS_MAY_BE_OLD, unread.size > 0);
  if (loaded === null && !first) return;
  fileDirections.set(key, loaded?.directions ?? null);
  fileLines.set(key, loaded?.lines ?? null);
  if (loaded !== null) fileDetours.set(key, loaded.routeDetours);
  changes++;
  showFocusFile();
  showStopLive();
  showPlaceLive();
  showVehicleLive();
  showNearbyLive();
  showDetourListFile(key);
  showDetourPlaceLive();
  for (const run of listeners) run();
  // The lines a stop, a place or Near you's open route shows are part of the map's style. A stop's and a place's first ones wait for every file, and draw themselves.
  const drawn = [...(state.stopLineRows ?? []), ...(state.placeLineRows ?? [])].some((row) => row.key === key);
  if (key === state.nearbyOpen || (drawn && !first)) redraw();
  // Near you waits for every file before its first times, and a file that comes late adds stops; else times come with each poll.
  if (!had && nearbyListed().some((r) => r.key === key)) refreshNearbyArrivals();
}
