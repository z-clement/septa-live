// A place picked in search: its stops' arrivals, and its map.

import { positionOf } from "../lib/directions.js";
import { distanceLabel } from "../lib/nearby.js";
import { placeFrame, placeSigns, placeTitle, withPlace } from "../lib/place.js";
import { NO_LIVE_DATA, rowDisplay, stopRouteKeys, stopRows } from "../lib/stop.js";
import { ageLabel } from "../lib/times.js";
import { showPlacePanel } from "../ui/place.js";
import { backName } from "../ui/title.js";
import { loadArrivals, staysShown } from "./data.js";
import { fitPanels, moveToFrame } from "./map.js";
import { address } from "./navigation.js";
import { setTimesFailed } from "./notices.js";
import { fileDetours, fileDirections, loadRouteFiles } from "./routefiles.js";
import { state } from "./state.js";
import { needStops } from "./stops.js";
import { redraw } from "./style.js";

/** The open place's stops, keyed, once stops.geojson is loaded; else empty. */
export const placeSignsNow = () => (state.placeIds === null || state.stops === null ? [] : placeSigns(state.placeIds, state.stops, state.nearby?.position ?? null));
/** Whether the place panel is the sheet's top panel, with no stop or vehicle opened over it. */
export const placeOnTop = () => state.placeIds !== null && state.stopId === null && state.vehicleId === null;

/** The route keys of each of the place's stops, by `stop_id`, once routes.json is loaded; null until then. */
function placeKeys(signs) {
  if (state.routes === null) return null;
  const arrivals = state.placeArrivals !== null && state.placeArrivals.ids === state.placeIds?.join(",") ? state.placeArrivals.arrivals : [];
  return new Map(signs.map((s) => [s.stop_id, stopRouteKeys({ stopId: s.stop_id, entry: state.stops.get(s.stop_id) ?? null, arrivals, routes: state.routes })]));
}

export const loadPlaceRoutes = () => loadRouteFiles([...(placeKeys(placeSignsNow())?.values() ?? [])].flat());

/** Show the place panel in a sheet fitted to it, and the map in the rest. */
function showPlace(view) {
  showPlacePanel(view);
  state.placeFits = view !== null && (view.stops !== null || view.note !== null);
  fitPanels();
}

/** Draw the place panel from what is loaded, counted against the clock now; or hide it when no place is open. */
export function showPlaceLive() {
  if (state.placeIds === null) {
    showPlace(null);
    return;
  }
  const base = { back: backName("place", state.placePushed), title: null, facts: null, stops: null, note: null };
  if (state.stopsFailed) {
    showPlace({ ...base, note: "This place's stops are unavailable right now." });
    return;
  }
  if (state.stops === null) {
    showPlace(base);
    return;
  }
  const signs = placeSignsNow();
  const keys = placeKeys(signs);
  const known = state.placeArrivals !== null && state.placeArrivals.ids === state.placeIds.join(",");
  const now = Date.now() / 1000;
  const positioned = new Set(state.vehicles.filter((v) => positionOf(v) !== null).map((v) => v.vehicle_id));
  let live = false;
  const lineRows = [];
  const shown = signs.map((sign) => {
    const stopKeys = keys?.get(sign.stop_id) ?? null;
    const view = { stop_id: sign.stop_id, letter: sign.letter, name: sign.name, distance: sign.metres === null ? null : distanceLabel(sign.metres), rows: null, note: null };
    // Rows wait for every route's file, so a row doesn't change direction as they come.
    if (stopKeys === null || !stopKeys.every((key) => fileDirections.has(key))) return view;
    const rows = stopRows({
      stopId: sign.stop_id,
      position: sign.position,
      keys: stopKeys,
      routes: state.routes,
      directions: fileDirections,
      detours: fileDetours,
      arrivals: known ? state.placeArrivals.arrivals : [],
      positioned,
      now: new Date(),
    });
    // The feed's age says nothing about routes it doesn't carry.
    live ||= known && rows.some((row) => !NO_LIVE_DATA.has(row.key));
    lineRows.push(...rows);
    if (rows.length === 0) return { ...view, note: "No routes are listed for this stop." };
    // A place shows the next time and the one after; the stop's own panel has the rest.
    return { ...view, rows: rows.map((row) => { const d = rowDisplay(row, now, known); return { row, display: { ...d, later: d.later.slice(0, 1) } }; }) };
  });
  const count = `${signs.length} ${signs.length === 1 ? "stop" : "stops"}`;
  showPlace({
    ...base,
    title: placeTitle(signs),
    facts: live ? `${count} · ${ageLabel(state.placeArrivals.feed_timestamp, now)}` : count,
    stops: shown,
  });
  // Sorted, since rows reorder as their times change.
  const pairs = [...new Set(lineRows.map((row) => `${row.key} ${row.direction_id}`))].sort().join(",");
  if (pairs !== state.placeLinePairs) {
    state.placeLinePairs = pairs;
    // None yet leaves the network as it is, rather than faded under no lines.
    state.placeLineRows = lineRows.length === 0 ? null : lineRows;
    redraw();
  }
  if (placeOnTop() && state.detourId === null && !state.placeFramed) {
    const frame = placeFrame(signs);
    if (frame !== null) {
      state.placeFramed = true;
      moveToFrame(frame);
    }
  }
}

/** Fetch the place's arrivals from the Worker, then load any route they add and draw the panel. */
export async function refreshPlaceArrivals() {
  if (state.placeIds === null) return;
  const ids = state.placeIds.join(",");
  try {
    const body = await loadArrivals(state.placeIds);
    // The rider may have closed the place or opened another meanwhile.
    if (state.placeIds?.join(",") !== ids) return;
    state.placeArrivals = { ids, received: Date.now() / 1000, feed_timestamp: body.feed_timestamp, arrivals: body.arrivals };
    setTimesFailed("place", false);
  } catch (error) {
    console.error(error);
    if (state.placeIds?.join(",") !== ids) return;
    // The last times stay a while, aging; then they are wrong ones, so they go.
    if (!staysShown(state.placeArrivals?.received)) {
      state.placeArrivals = null;
      setTimesFailed("place", true);
    }
  }
  loadPlaceRoutes();
  showPlaceLive();
}

/** Open the place named in the address, or close it: load what it needs and draw it. */
export function showPlaceView() {
  state.placeArrivals = null;
  state.placeFramed = false;
  state.placeLineRows = null;
  state.placeLinePairs = null;
  setTimesFailed("place", false);
  showPlaceLive();
  redraw();
  if (state.placeIds === null) return;
  refreshPlaceArrivals();
  if (state.stops === null) needStops();
  else showListedPlace();
}

/** Draw the open place, and load its routes, now that the stops are in. */
export function showListedPlace() {
  if (state.placeIds === null) return;
  if (placeSignsNow().length === 0) {
    // Stops stops.geojson doesn't list close the place, rather than showing stops that may not exist.
    closePlaceInPlace();
    return;
  }
  // The keys, now their positions are known.
  redraw();
  loadPlaceRoutes();
  showPlaceLive();
}

/** Close the place without a history entry: it goes from the address. */
function closePlaceInPlace() {
  state.placeIds = null;
  state.placePushed = false;
  history.replaceState(null, "", address(withPlace(location.search, null)));
  showPlaceView();
}

/** The place's back chevron: back to where it was opened, or, when it was opened from a link, close it in place. Returns whether it went back in history. */
export function placeBack() {
  const pushed = state.placePushed;
  if (pushed) history.back();
  else closePlaceInPlace();
  return pushed;
}

/** Clear the place when a route opens in its stead; returns the `location.search` without it. */
export function dropPlace(search) {
  if (state.placeIds === null) return search;
  state.placeIds = null;
  state.placePushed = false;
  showPlaceView();
  return withPlace(search, null);
}
