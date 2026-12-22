// The stop panel: a stop's arrivals by route and direction, and its map.

import { positionOf } from "../lib/directions.js";
import { withDirection, withRoute } from "../lib/route.js";
import { NO_LIVE_DATA, rowDisplay, stopNotices, stopRouteKeys, stopRows, withStop } from "../lib/stop.js";
import { stopFrame, stopVehicleIds } from "../lib/stopmap.js";
import { ageLabel } from "../lib/times.js";
import { lastTimedStops } from "../lib/timetable.js";
import { showStopPanel } from "../ui/stop.js";
import { loadArrivals, loadRouteTrips, loadStops } from "./data.js";
import { fitPanels, map, moveToFrame } from "./map.js";
import { address } from "./navigation.js";
import { setTimesFailed, timesFailedFor } from "./notices.js";
import { dropPlace } from "./place.js";
import { showDirection, showFocus } from "./route.js";
import { fileDetours, fileDirections, loadRouteFiles } from "./routefiles.js";
import { state } from "./state.js";
import { redraw, refreshVehicles } from "./style.js";
import { loadedTimetables, loadTimetables } from "./timetables.js";

/** The open stop's `[lon, lat]`, once stops.geojson gives it; else null. */
export const stopPosition = () => (state.stopId === null ? null : state.stops?.get(state.stopId)?.position ?? null);

/** Frame the map on the open stop and each row's next vehicle, once (stopFrame). */
function frameStop(rows) {
  const frame = stopFrame(stopPosition(), rows, new Map(state.vehicles.map((v) => [v.vehicle_id, positionOf(v)]).filter(([, p]) => p !== null)));
  if (frame === null) return;
  state.stopFramed = true;
  moveToFrame(frame);
}

/** The stop panel's route keys, once the stop and routes.json are loaded; null until then. */
function stopKeys() {
  if (state.stopId === null || state.stops === null || state.routes === null) return null;
  const arrivals = state.stopArrivals?.stopId === state.stopId ? state.stopArrivals.arrivals : [];
  return stopRouteKeys({ stopId: state.stopId, entry: state.stops.get(state.stopId) ?? null, arrivals, routes: state.routes });
}

/** Load the open stop's route files and the timetables it needs now. */
export function loadStopRoutes() {
  const keys = stopKeys() ?? [];
  loadRouteFiles(keys);
  loadTimetables(keys, showStopLive);
}

/**
 * stopRows()'s `timetables` and `feed` at the open stop: a route in the
 * live feed gets its timetable once its trips are known.
 */
function stopTimetables(keys, now) {
  const fetched = state.stopTrips?.stopId === state.stopId ? state.stopTrips : null;
  const ready = keys.filter((key) => NO_LIVE_DATA.has(key) || fetched?.keys.has(key));
  return { timetables: loadedTimetables(ready, now), feed: fetched?.feed ?? null };
}

/** Fetch the open stop's routes' trips from the Worker, for the timetable's times; then draw the panel. */
async function refreshStopTrips() {
  const id = state.stopId;
  const all = stopKeys();
  if (all === null) return;
  const keys = all.filter((key) => !NO_LIVE_DATA.has(key));
  const routeIds = keys.map((key) => state.routes.find((r) => r.key === key)?.route_id).filter((routeId) => typeof routeId === "string");
  try {
    const bodies = await Promise.all(routeIds.map(loadRouteTrips));
    if (state.stopId !== id) return;
    // The oldest body's time, since a trip missing from any of them is judged by it.
    const made = bodies.map((body) => body.feed_timestamp).filter((time) => Number.isFinite(time));
    const time = made.length > 0 ? Math.min(...made) : Date.now() / 1000;
    state.stopTrips = { stopId: id, keys: new Set(keys), feed: { time, last: lastTimedStops(bodies.flatMap((body) => body.trips)) } };
  } catch (error) {
    console.error(error);
    if (state.stopId !== id) return;
    state.stopTrips = null;
  }
  showStopLive();
}

/** Show the stop panel (showStopPanel's `view`) in a sheet fitted to it, and the map in the rest. */
function showPanel(view) {
  showStopPanel(view);
  state.stopFits = view !== null && (view.rows !== null || view.note !== null);
  fitPanels();
}

/**
 * Draw the stop panel from what is loaded, counted against the clock now;
 * or hide it when no stop is open.
 */
export function showStopLive() {
  if (state.stopId === null) {
    showPanel(null);
    return;
  }
  const entry = state.stops?.get(state.stopId) ?? null;
  // Until the stop is loaded nothing is said about access; a stop whose access is missing says it isn't known.
  const wheelchair = entry === null ? true : entry.wheelchair;
  const base = { name: entry?.name ?? null, letter: null, wheelchair, age: null, notices: [], open: [], rows: null, note: null };
  if (state.stopsFailed) {
    showPanel({ ...base, note: "This stop's details are unavailable right now." });
    return;
  }
  const keys = stopKeys();
  // Rows wait for every route's file, so a row doesn't change direction as they come.
  if (keys === null || !keys.every((key) => fileDirections.has(key))) {
    showPanel(base);
    return;
  }
  const known = state.stopArrivals !== null && state.stopArrivals.stopId === state.stopId;
  const now = Date.now() / 1000;
  const positioned = new Set(state.vehicles.filter((v) => positionOf(v) !== null).map((v) => v.vehicle_id));
  // Without the arrivals, which trips the feed has at the stop isn't known, so no timetable time can be told from theirs.
  const { timetables, feed } = known ? stopTimetables(keys, now) : { timetables: new Map(), feed: null };
  // Redrawn every second, so a detour starting or ending shows within one.
  const rows = stopRows({
    stopId: state.stopId,
    position: entry?.position ?? null,
    keys,
    routes: state.routes,
    directions: fileDirections,
    detours: fileDetours,
    arrivals: known ? state.stopArrivals.arrivals : [],
    timetables,
    feed,
    positioned,
    now: new Date(now * 1000),
  });
  // The feed's age says nothing about routes it doesn't carry.
  const live = known && rows.some((row) => !NO_LIVE_DATA.has(row.key));
  showPanel({
    ...base,
    age: live ? ageLabel(state.stopArrivals.feed_timestamp, now) : null,
    notices: stopNotices(rows),
    open: [...state.stopNoticesOpen],
    rows: rows.map((row) => ({ row, display: rowDisplay(row, now, known) })),
    note: rows.length === 0 ? "No routes are listed for this stop." : null,
  });
  showStopMap(rows, known || timesFailedFor("stop"));
}

/**
 * The open stop's routes and vehicles on the map, and its framing once the
 * times and positions it needs are in.
 *
 * @param settled whether the stop's arrivals have come or failed.
 */
function showStopMap(rows, settled) {
  // Sorted, since rows reorder as their times change.
  const pairs = rows.map((row) => `${row.key} ${row.direction_id}`).sort().join(",");
  if (pairs !== state.stopLinePairs) {
    state.stopLinePairs = pairs;
    state.stopLineRows = rows;
    redraw();
  }
  const ids = stopVehicleIds(rows);
  if (state.stopVehicles === null || ids.size !== state.stopVehicles.size || [...ids].some((id) => !state.stopVehicles.has(id))) {
    state.stopVehicles = ids;
    refreshVehicles();
  }
  // Under an open vehicle the map is the vehicle's.
  if (state.vehicleId === null && !state.stopFramed && settled && state.vehiclesPolled && stopPosition() !== null) frameStop(rows);
}

/** Fetch the open stop's arrivals from the Worker, then load any route they add and draw the panel. */
export async function refreshArrivals() {
  if (state.stopId === null) return;
  const id = state.stopId;
  try {
    const body = await loadArrivals([id]);
    // The rider may have closed the panel or opened another stop meanwhile.
    if (state.stopId !== id) return;
    state.stopArrivals = { stopId: id, feed_timestamp: body.feed_timestamp, arrivals: body.arrivals };
    setTimesFailed("stop", false);
  } catch (error) {
    console.error(error);
    if (state.stopId !== id) return;
    // An old time is a wrong one, so the times go rather than stay.
    state.stopArrivals = null;
    setTimesFailed("stop", true);
  }
  loadStopRoutes();
  showStopLive();
  refreshStopTrips();
}

/** Open the stop named in the address, or close the panel: load what it needs and draw it. */
export function showStop() {
  state.stopNoticesOpen = new Set();
  state.stopArrivals = null;
  state.stopTrips = null;
  state.stopVehicles = null;
  state.stopFramed = false;
  state.stopLineRows = null;
  state.stopLinePairs = null;
  if (state.stopId === null) {
    setTimesFailed("stop", false);
    showStopLive();
    if (state.viewBeforeStop !== null) {
      redraw();
      map.easeTo(state.viewBeforeStop);
      state.viewBeforeStop = null;
    }
    return;
  }
  // Another stop opened over this one keeps the view from before the first.
  state.viewBeforeStop ??= { center: map.getCenter(), zoom: map.getZoom() };
  showStopLive();
  redraw();
  refreshArrivals();
  const id = state.stopId;
  loadStops().then(
    (loaded) => {
      state.stops = loaded;
      if (state.stopId !== id) return;
      // The stop's mark, now its position is known.
      redraw();
      if (!state.stops.has(id)) {
        // A stop stops.geojson doesn't list closes the panel, rather than showing a stop that may not exist.
        closeStopInPlace();
        return;
      }
      loadStopRoutes();
      showStopLive();
      refreshStopTrips();
    },
    (error) => {
      console.error(error);
      state.stopsFailed = true;
      showStopLive();
    },
  );
}

/** Close the panel without a history entry: the stop goes from the address. */
function closeStopInPlace() {
  state.stopId = null;
  state.stopPushed = false;
  history.replaceState(null, "", address(withStop(location.search, null)));
  showStop();
}

/**
 * Open the stop `id` from a route's diagram: put it in the address beside the route.
 *
 * @param replace whether the current history entry becomes the stop's, as search's does when the stop is picked beside it.
 */
export function openStop(id, replace = false) {
  if (id === state.stopId) return;
  state.stopId = id;
  state.stopPushed = true;
  history[replace ? "replaceState" : "pushState"](null, "", address(withStop(location.search, id)));
  showStop();
}

/** The back chevron: back to where the panel was opened, or, when it was opened from a link, close it in place. Returns whether it went back in history. */
export function stopBack() {
  const pushed = state.stopPushed;
  if (pushed) history.back();
  else closeStopInPlace();
  return pushed;
}

/** Fold or unfold the stop panel's notice `key`. */
export function toggleStopNotice(key) {
  if (!state.stopNoticesOpen.delete(key)) state.stopNoticesOpen.add(key);
  showStopLive();
}

/** A panel row: the route's view in the row's direction, at the stop. */
export function openStopRow(key, id) {
  const from = state.stopId;
  state.stopId = null;
  state.stopPushed = false;
  const routeChanged = key !== state.focus;
  state.focus = key;
  state.direction = id;
  state.scrollTarget = from;
  history.pushState(null, "", address(withStop(withDirection(withRoute(dropPlace(location.search), key), id), null)));
  showStop();
  if (routeChanged) showFocus();
  else showDirection();
}
