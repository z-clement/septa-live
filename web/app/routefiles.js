// The route files the panels read, each loaded once and kept by key.

import { loadRoute } from "./data.js";
import { nearbyListed, refreshNearbyArrivals, showNearbyLive } from "./nearby.js";
import { showPlaceLive } from "./place.js";
import { showStopLive } from "./stop.js";
import { showVehicleLive } from "./vehicle.js";

/** Route files loaded for the panels, by key: a promise of loadRoute()'s, or of null when the file can't be read. */
const routeFiles = new Map();
/** The settled route files' directions by key, for stopRows and the vehicle panel: null when the file can't be read. */
export const fileDirections = new Map();
/** The settled route files' detours by key, for stopRows. */
export const fileDetours = new Map();
/** The settled route files' lines (routeLines) by key, for stopLines: null when the file can't be read. */
export const fileLines = new Map();

/** Have each route's file read again the next time it is asked for; until that settles, what it gave stays. */
export function forgetRouteFiles() {
  routeFiles.clear();
}

/**
 * Load the file of each route `keys` names not loaded yet, and draw the
 * panels again as each settles. One read again that fails leaves what it
 * gave before.
 */
export function loadRouteFiles(keys) {
  for (const key of keys) {
    if (routeFiles.has(key)) continue;
    const loading = loadRoute(key).catch((error) => {
      console.error(error);
      return null;
    });
    routeFiles.set(key, loading);
    loading.then((loaded) => {
      // Forgotten while it loaded, so it may be older than what is held.
      if (routeFiles.get(key) !== loading && fileDirections.has(key)) return;
      const first = !fileDirections.has(key);
      if (loaded === null && !first) return;
      fileDirections.set(key, loaded?.directions ?? null);
      fileLines.set(key, loaded?.lines ?? null);
      if (loaded !== null) fileDetours.set(key, loaded.routeDetours);
      showStopLive();
      showPlaceLive();
      showVehicleLive();
      showNearbyLive();
      // Near you waits for every file before its first times; after that they come with each poll.
      if (first && nearbyListed().some((r) => r.key === key)) refreshNearbyArrivals();
    });
  }
}
