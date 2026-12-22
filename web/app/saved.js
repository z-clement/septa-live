// The rider's saved stops and routes: read from the device and stored on it,
// and nowhere else; and their plates on the opening sheet, with the stops'
// arrivals.

import { positionOf } from "../lib/directions.js";
import { FOLDED_STOPS, SAVED_KEY, savedFrom, savedRoutes, savedStopTimes, savedText, withToggled } from "../lib/saved.js";
import { stopRouteKeys, stopRows } from "../lib/stop.js";
import { showSavedPlates } from "../ui/saved.js";
import { WIDE } from "../ui/sheet.js";
import { loadArrivals, staysShown } from "./data.js";
import { fitPanels } from "./map.js";
import { loadNearbyRoutes, nearbyShownState, onNearbyList, refreshNearbyArrivals, showNearbyLive } from "./nearby.js";
import { setTimesFailed } from "./notices.js";
import { focusRoute, showFocusStar } from "./route.js";
import { fileDetours, fileDirections, loadRouteFiles, onRouteFile } from "./routefiles.js";
import { showPlaces } from "./search.js";
import { state } from "./state.js";
import { showStopLive } from "./stop.js";
import { needStops, onStops } from "./stops.js";

/** Whether the rider has unfolded the saved stops (true) or folded them (false); null until then, while the screen decides. */
let unfolded = null;
/** The Worker's last arrivals at the saved stops on show (`{ids, received, arrivals}`); null until they come, or once they are cleared as old (staysShown). */
let savedArrivals = null;

/** Unfolded only on a wide screen until the rider chooses, as the routes list is. */
const isUnfolded = () => unfolded ?? matchMedia(WIDE).matches;

const savedStops = () => state.saved?.stops ?? [];
const shownStops = () => (isUnfolded() ? savedStops() : savedStops().slice(0, FOLDED_STOPS));
const shownIds = () => shownStops().map((s) => s.id);

/** The arrivals at the saved stop `id`, or null when they haven't come. */
const arrivalsAt = (id) => (savedArrivals?.ids.includes(id) ? savedArrivals.arrivals : null);

/** The route keys at a saved stop, once the stops and routes.json are loaded and list it; null until then. */
function keysAt(id) {
  const entry = state.stops?.get(id);
  if (entry === undefined || state.routes === null) return null;
  return stopRouteKeys({ stopId: id, entry, arrivals: arrivalsAt(id) ?? [], routes: state.routes });
}

/** Load the files of the routes at the saved stops on show, so far as they are known. */
export const loadSavedRoutes = () => loadRouteFiles(shownIds().flatMap((id) => keysAt(id) ?? []));

/** Load what the saved stops on show need, for a rider who has just opened the page or changed which they are: the stops, their routes' files and their arrivals. */
function loadSavedStops() {
  if (shownIds().length > 0) needStops();
  loadSavedRoutes();
  refreshSavedArrivals();
}

/** A saved stop as showSavedPlates() takes it. */
function stopNow({ id, name }, positioned, now) {
  const base = { id, name: name ?? "Unnamed stop", gone: false, way: null, chips: [], more: 0, note: null };
  if (state.stops === null) return state.stopsFailed ? { ...base, note: "Unavailable right now" } : base;
  const entry = state.stops.get(id);
  if (entry === undefined) return { ...base, gone: true };
  const listed = { ...base, name: entry.name ?? base.name };
  const keys = keysAt(id);
  // The times wait for every route's file, so a plate doesn't change as they come.
  if (keys === null || !keys.every((key) => fileDirections.has(key))) return listed;
  const arrivals = arrivalsAt(id);
  const rows = stopRows({
    stopId: id,
    position: entry.position,
    keys,
    routes: state.routes,
    directions: fileDirections,
    detours: fileDetours,
    arrivals: arrivals ?? [],
    positioned,
    now,
  });
  return { ...listed, ...savedStopTimes(rows, now.getTime() / 1000, arrivals !== null) };
}

/** Draw the saved stops' and routes' plates from what is loaded, counted against the clock now, in a sheet fitted to them. */
export function showSavedLive() {
  const stops = savedStops();
  const { badges, gone } = savedRoutes(state.saved?.routes ?? [], state.routes);
  // Near you lists them itself, with their times.
  const listed = nearbyShownState() && state.routes !== null;
  if (stops.length === 0 && gone.length === 0 && (listed || badges.length === 0)) {
    showSavedPlates(null);
  } else {
    const positioned = new Set(state.vehicles.filter((v) => positionOf(v) !== null).map((v) => v.vehicle_id));
    const now = new Date();
    showSavedPlates({
      stops: shownStops().map((stop) => stopNow(stop, positioned, now)),
      fold: stops.length > FOLDED_STOPS ? { open: isUnfolded(), count: stops.length - FOLDED_STOPS } : null,
      routes: listed ? [] : badges,
      gone,
    });
  }
  fitPanels();
}

/** Fetch the arrivals at the saved stops on show from the Worker, then load any route they add and draw the plates. */
export async function refreshSavedArrivals() {
  const ids = shownIds();
  if (ids.length === 0) {
    setTimesFailed("saved", false);
    return;
  }
  const stillShown = () => shownIds().join(",") === ids.join(",");
  try {
    const body = await loadArrivals(ids);
    // The rider may have saved, removed or unfolded others meanwhile, and those are asked for on their own.
    if (!stillShown()) return;
    savedArrivals = { ids, received: Date.now() / 1000, arrivals: body.arrivals };
    setTimesFailed("saved", false);
  } catch (error) {
    console.error(error);
    if (!stillShown()) return;
    // The last times stay a while, aging; then they are wrong ones, so they go.
    if (!staysShown(savedArrivals?.received)) {
      savedArrivals = null;
      setTimesFailed("saved", true);
    }
  }
  loadSavedRoutes();
  showSavedLive();
}

/** Read what is saved into the state: null when the browser refuses its storage, so that no star offers to save. */
function readSaved() {
  try {
    state.saved = savedFrom(localStorage.getItem(SAVED_KEY));
  } catch {
    state.saved = null;
  }
}

/** Draw every view that shows what is saved, and load what those on the opening sheet need. */
export function showSaved() {
  showStopLive();
  showFocusStar();
  showNearbyLive();
  showPlaces();
  showSavedLive();
  loadSavedStops();
  loadNearbyRoutes();
  refreshNearbyArrivals();
}

/** Save an entry (withToggled()'s), or take it out if it is saved. One that can't be stored isn't shown as saved. */
function toggleSaved(kind, entry) {
  const saved = withToggled(state.saved, kind, entry);
  try {
    localStorage.setItem(SAVED_KEY, savedText(saved));
  } catch (error) {
    console.error(error);
    return;
  }
  state.saved = saved;
  showSaved();
}

/** The open stop's star: save it, or take it out. */
export const toggleOpenStop = () => toggleSaved("stops", { id: state.stopId, name: state.stops.get(state.stopId).name });

/** The star of the route on view: save it, or take it out. */
export const toggleFocusRoute = () => toggleSaved("routes", { id: state.focus, name: focusRoute().badge.label });

/** Take out one SEPTA's data no longer has. */
export const removeSaved = (kind, id) => toggleSaved(kind, { id });

/** Show the saved stops past the first few, or fold them. */
export function toggleSavedFold() {
  unfolded = !isUnfolded();
  showSavedLive();
  loadSavedStops();
}

/** Read what is saved, and again whenever another tab changes it; and draw the plates as what they need comes in. */
export function setUpSaved() {
  readSaved();
  addEventListener("storage", (e) => {
    // Clearing the whole storage gives no key.
    if (e.key !== SAVED_KEY && e.key !== null) return;
    readSaved();
    showSaved();
  });
  onStops(() => {
    loadSavedRoutes();
    showSavedLive();
  });
  onRouteFile(showSavedLive);
  onNearbyList(showSavedLive);
}
