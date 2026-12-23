// A detour's or closed stop's mark, opened from the map or the list: a panel
// of every one at its place, over whatever was open.

import { detourEntries } from "../lib/detourlist.js";
import { detourFrame, detourPlace, detourPlaceName, placeFacts, placeRoutes, withDetour } from "../lib/detourplace.js";
import { withDirection, withRoute } from "../lib/route.js";
import { withStop } from "../lib/stop.js";
import { withVehicle } from "../lib/vehicle.js";
import { showDetourPanel } from "../ui/detourplace.js";
import { backName, openFromTop } from "../ui/title.js";
import { showLive } from "./live.js";
import { fitPanels, map, moveToFrame } from "./map.js";
import { address } from "./navigation.js";
import { dropPlace } from "./place.js";
import { showFocus } from "./route.js";
import { fileDetours, fileDirections, hurryRouteFiles, loadRouteFiles } from "./routefiles.js";
import { state } from "./state.js";
import { showStop } from "./stop.js";
import { refreshDetours } from "./style.js";
import { showVehicle } from "./vehicle.js";

/** Whether each entry the rider has tapped is unfolded, by its route and key; emptied for each mark opened. */
const entriesOpen = new Map();

/** The place of the open mark (detourPlace()'s); null when none is open, the detours aren't loaded, or it isn't in effect. */
export const openDetourPlace = () => (state.detourId === null || state.detours === null ? null : detourPlace(state.detours.starts, state.detourId, new Date()));

/** Show the panel in a sheet fitted to it, and the map in the rest. */
function showPanel(view) {
  showDetourPanel(view);
  state.detourFits = view !== null && (view.note !== null || (view.rows?.every((row) => row.entries !== null || row.failed) ?? false));
  fitPanels();
}

/** One route's row: its entries at the place, once its file is in. */
function placeRow({ key, badge, sourceKeys }, first, now) {
  const settled = fileDirections.has(key);
  const detours = fileDetours.get(key);
  if (!settled || detours === undefined) return { key, badge, entries: null, failed: settled };
  const entries = detourEntries(detours, fileDirections.get(key), state.detours.starts, key, now).filter((entry) => sourceKeys.includes(entry.key));
  // The first has SEPTA's words unfolded, to show that the rest have them.
  return { key, badge, entries: entries.map((entry, i) => ({ ...entry, action: null, open: entriesOpen.get(`${key} ${entry.key}`) ?? (first && i === 0) })), failed: false };
}

/** Draw the panel from what is loaded and the clock now, loading its routes' files; or hide it when no mark is open. */
export function showDetourPlaceLive() {
  if (state.detourId === null) {
    showPanel(null);
    return;
  }
  const back = backName("detour", state.detourPushed);
  const waiting = { back, id: state.detourId, kind: "detour", title: null, facts: null, rows: null, note: null };
  if (state.routes === null || state.detours === null) {
    showPanel(waiting);
    return;
  }
  const place = openDetourPlace();
  const listed = place === null ? [] : placeRoutes(place.marks, state.routes);
  if (listed.length === 0) {
    showPanel({ ...waiting, note: "No detour or closed stop is in effect here right now." });
    return;
  }
  loadRouteFiles(listed.map((row) => row.key));
  const now = new Date();
  showPanel({
    back,
    id: state.detourId,
    kind: place.mark.kind,
    title: detourPlaceName(fileDetours.get(place.mark.key), place.mark.source_key),
    facts: placeFacts(place.marks, listed),
    rows: listed.map((row, i) => placeRow(row, i === 0, now)),
    note: null,
  });
  // Once the sheet fits the panel, so the map doesn't change size under the frame.
  if (state.detourFits && !state.detourFramed) {
    state.detourFramed = true;
    moveToFrame(detourFrame(place, state.detours.paths, now));
  }
}

/** Open the mark the address names, or close it, returning the map to the view from before it. */
export function showDetourPlaceView() {
  state.detourFramed = false;
  refreshDetours();
  if (state.detourId === null) {
    showDetourPlaceLive();
    if (state.viewBeforeDetour === null) return;
    map.easeTo(state.viewBeforeDetour);
    state.viewBeforeDetour = null;
    // What is under it and not yet framed frames itself instead.
    showLive();
    return;
  }
  state.viewBeforeDetour ??= { center: map.getCenter(), zoom: map.getZoom() };
  // The rider has asked, so a file that failed isn't kept waiting.
  hurryRouteFiles();
  showDetourPlaceLive();
}

/**
 * Open the mark `id` over what is open: put it in the address beside that.
 *
 * @param replace whether the current history entry becomes the mark's, as search's does when the mark is picked beside it.
 */
export function openDetour(id, replace = false) {
  if (openDetourPlace()?.marks.some((m) => m.id === id)) return;
  entriesOpen.clear();
  openFromTop("detour");
  // The view kept from a mark Back could have returned to isn't this one's.
  if (state.detourId === null) state.viewBeforeDetour = null;
  state.detourId = id;
  state.detourPushed = true;
  history[replace ? "replaceState" : "pushState"](null, "", address(withDetour(location.search, id)));
  showDetourPlaceView();
}

/**
 * Close the mark's panel when something opens in its stead; returns the
 * `location.search` without it. The view from before it is kept, for Back
 * to return to the panel and then to that.
 */
export function dropDetour(search) {
  if (state.detourId === null) return search;
  state.detourId = null;
  state.detourPushed = false;
  showDetourPlaceLive();
  refreshDetours();
  return withDetour(search, null);
}

/** The back chevron: back to what the panel was opened over, or, when it was opened from a link, close it in place. Returns whether it went back in history. */
export function detourBack() {
  const pushed = state.detourPushed;
  if (pushed) {
    history.back();
  } else {
    state.detourId = null;
    history.replaceState(null, "", address(withDetour(location.search, null)));
    showDetourPlaceView();
  }
  return pushed;
}

/** A route's badge in the panel: its view, in place of the panel and what was under it. */
export function openDetourRoute(key) {
  const [hadVehicle, hadStop] = [state.vehicleId !== null, state.stopId !== null];
  openFromTop("route");
  state.routeSteps = 1;
  const search = dropPlace(dropDetour(location.search));
  state.vehicleId = null;
  state.vehiclePushed = false;
  state.viewBeforeVehicle = null;
  state.stopId = null;
  state.stopPushed = false;
  state.viewBeforeStop = null;
  if (key !== state.focus) state.direction = null;
  state.focus = key;
  history.pushState(null, "", address(withDirection(withRoute(withStop(withVehicle(search, null), null), key), state.direction)));
  if (hadVehicle) showVehicle();
  if (hadStop) showStop();
  showFocus();
}

/** Unfold SEPTA's words for the entry `key` of the route `row`, or fold them. */
export function toggleDetourPlaceEntry(row, key, open) {
  entriesOpen.set(`${row} ${key}`, !open);
  showDetourPlaceLive();
}
