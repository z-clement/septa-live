// Near you: the rider's location, the routes and stops near it, and their
// arrivals.

import { positionOf } from "../lib/directions.js";
import {
  NEARBY_PLATES_SOURCE,
  PLATE_ROOM,
  allInView,
  framedStops,
  nearbyFrame,
  nearbyItemStops,
  nearbyItems,
  nearbyPlates,
  nearbyRoutes,
  parsePlateId,
  plateSize,
  savedFirst,
  spreadPlates,
} from "../lib/nearby.js";
import { isSaved } from "../lib/saved.js";
import { STREET_ZOOM } from "../lib/stopmap.js";
import { measure } from "../ui/draw.js";
import { showNearby } from "../ui/nearby.js";
import { WIDE } from "../ui/sheet.js";
import { nameOverview } from "../ui/title.js";
import { showCentred } from "./controls.js";
import { loadArrivals, staysShown } from "./data.js";
import { WIDE_ZOOM_OUT, centreOn, fitPadding, map, moveToFrame, theme } from "./map.js";
import { setTimesFailed } from "./notices.js";
import { fileDetours, fileDirections, loadRouteFiles } from "./routefiles.js";
import { state } from "./state.js";
import { openStop } from "./stop.js";
import { needStops } from "./stops.js";
import { redraw } from "./style.js";
import { feedRouteIds, feedTrips, loadedTimetables, loadTimetables } from "./timetables.js";
import { openVehicle } from "./vehicle.js";

/** The plates the map was last given, as JSON; null before any. */
let platesGiven = null;
/** The live feed's trips on the opened route, as `{key, feed}` (feedTrips()'s); null until they come. */
let openTrips = null;
/** A fix taken before the stops were in (`{position, accuracy}`), or null. */
let fixWaiting = null;
/** The closest a framing of the rider and their stops comes. */
const NEARBY_MAX_ZOOM = 17;

/** What to call when the list of routes comes or goes (onNearbyList()), and whether it was there when last drawn. */
const listeners = [];
let listShown = false;

/** Have `run` called each time Near you starts to list routes, or stops. */
export const onNearbyList = (run) => listeners.push(run);

/** The routes Near you lists, savedFirst()'s, once fixed; else empty. */
export const nearbyListed = () => (state.nearby?.listed == null ? [] : savedFirst(state.nearby.listed, state.saved?.routes ?? [], state.routes));

/** Open a route in Near you, or fold it when it is the one open. */
export function toggleNearby(key) {
  state.nearbyOpen = state.nearbyOpen === key ? null : key;
  openTrips = null;
  showNearbyLive();
  // The opened route's line is part of the map's style.
  redraw();
  if (state.nearbyOpen === null) return;
  frameOpenedItem();
  refreshNearbyArrivals();
}

/**
 * Bring the rider and the opened item's stops into view, when any is
 * outside the map's clear area; a fit never zooms in past where the
 * rider has the map.
 */
function frameOpenedItem() {
  if (state.nearby?.position == null) return;
  const itemStops = nearbyItemStops([{ key: state.nearbyOpen }], fileDirections, state.nearby.position);
  if (itemStops.length === 0) return;
  const box = map.getContainer();
  const { top, right, bottom, left } = fitPadding();
  const clear = { top: top + PLATE_ROOM, right: right + PLATE_ROOM, bottom: bottom + map.getPadding().bottom + PLATE_ROOM, left: left + PLATE_ROOM };
  const points = [state.nearby.position, ...itemStops.map((s) => s.position)].map((p) => map.project(p));
  if (allInView(points, { width: box.clientWidth, height: box.clientHeight }, clear)) return;
  const out = matchMedia(WIDE).matches ? WIDE_ZOOM_OUT : 0;
  const frame = nearbyFrame(state.nearby.position, itemStops, { streetZoom: STREET_ZOOM, maxZoom: NEARBY_MAX_ZOOM });
  moveToFrame({ ...frame, maxZoom: Math.min(frame.maxZoom, map.getZoom() + out) }, PLATE_ROOM);
}

/** Whether there are routes near the rider to show: a fix, or a new one being taken after it. */
export const nearbyShownState = () => state.nearby?.listed != null && (state.nearby.state === "fixed" || state.nearby.state === "locating");

/** Whether the overview shows the routes near the rider: nearbyShownState(), and no route, place, stop or vehicle open. */
export const nearbyShown = () => state.focus === null && state.placeIds === null && state.stopId === null && state.vehicleId === null && nearbyShownState();

/** The stops Near you's routes read times at, so far as their files have loaded. */
const nearbyStopsLoaded = () => (state.nearby?.position == null ? [] : nearbyItemStops(nearbyListed(), fileDirections, state.nearby.position));

/** Those stops' `stop_id`s, joined, so arrivals for an older list aren't shown against a newer one. */
const nearbyIds = () => nearbyStopsLoaded().map((s) => s.stop_id).join(",");

/** Whether every listed route's file has loaded or failed. */
const nearbyFilesSettled = () => nearbyListed().every((r) => fileDirections.has(r.key));

/** Note that the location can't be had: "denied" or "unavailable". */
function locationFailed(reason) {
  state.centreOnFix = false;
  state.nearby = { position: null, accuracy: null, listed: null, ...state.nearby, state: reason };
  showNearbyLive();
  redraw();
}

/** Ask for the rider's location (the browser prompts the first time), then list the routes near it and frame their stops. */
export function locate() {
  if (!("geolocation" in navigator)) {
    locationFailed("unavailable");
    return;
  }
  fixWaiting = null;
  state.nearby = { position: null, accuracy: null, listed: null, ...state.nearby, state: "locating" };
  showNearbyLive();
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      fixWaiting = { position: [coords.longitude, coords.latitude], accuracy: coords.accuracy };
      needStops();
      showFix();
    },
    (error) => {
      console.error(error);
      locationFailed(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable");
    },
    // A fix half a minute old is still the rider's corner.
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 },
  );
}

/** List the routes near a fix that waits for the stops, once they are in, and frame their stops. */
export function showFix() {
  if (fixWaiting === null || state.stops === null) return;
  const { position, accuracy } = fixWaiting;
  fixWaiting = null;
  // The rider has been told of a failure since, and may have moved the map: it stays where it is.
  const late = state.nearby.state === "unavailable";
  state.nearby = { state: "fixed", position, accuracy, listed: nearbyRoutes(state.stops, position) };
  state.nearbyFramed = state.centreOnFix || late;
  if (state.centreOnFix) centreOn(position);
  state.centreOnFix = false;
  showCentred();
  loadNearbyRoutes();
  redraw();
  showNearbyLive();
  refreshNearbyArrivals();
}

/** Note that the stops a fix waits for can't be read; the fix waits on for a later try. */
export function fixFailed() {
  if (fixWaiting !== null && state.nearby.state === "locating") locationFailed("unavailable");
}

export const loadNearbyRoutes = () => loadRouteFiles(nearbyListed().map((r) => r.key));

/**
 * Fetch the arrivals at the stops Near you's routes read times at, in one
 * request, once every listed route's file has settled, so the list's
 * times come at once rather than a request per file; then draw the list.
 * The opened route's trips and timetable are fetched too.
 */
export async function refreshNearbyArrivals() {
  if (!nearbyFilesSettled()) return;
  const ids = nearbyIds();
  if (ids === "") return;
  const open = state.nearbyOpen;
  if (open !== null) loadTimetables([open], showNearbyLive);
  try {
    const body = await loadArrivals(nearbyStopsLoaded().map((s) => s.stop_id), open === null ? [] : feedRouteIds([open]));
    // A new fix may have listed other stops meanwhile.
    if (nearbyIds() !== ids) return;
    state.nearbyArrivals = { ids, received: Date.now() / 1000, feed_timestamp: body.feed_timestamp, arrivals: body.arrivals };
    // Another route may have been opened meanwhile, with its own request.
    if (state.nearbyOpen === open) openTrips = { key: open, feed: feedTrips(body) };
    setTimesFailed("nearby", false);
  } catch (error) {
    console.error(error);
    if (nearbyIds() !== ids) return;
    // The last times, if they are this list's, stay a while; then they are wrong ones, so they go.
    if (state.nearbyArrivals?.ids !== ids || !staysShown(state.nearbyArrivals.received)) {
      state.nearbyArrivals = null;
      setTimesFailed("nearby", true);
    }
  }
  showNearbyLive();
}

/** nearbyItems()'s `timetables` and `feed`. The opened route's alone: a timetable is a large file, and the list can hold dozens of routes. */
function openedTimetable(now) {
  const open = state.nearbyOpen;
  if (open === null) return {};
  return { timetables: loadedTimetables([open], now), feed: openTrips?.key === open ? openTrips.feed : null };
}

/** Near you's route items from what is loaded, counted against the clock now; empty until there is a fix and routes.json. */
function nearbyItemsNow() {
  if (state.nearby?.position == null || state.nearby.listed == null || state.routes === null) return [];
  const known = state.nearbyArrivals !== null && state.nearbyArrivals.ids === nearbyIds();
  const now = Date.now() / 1000;
  return nearbyItems({
    listed: nearbyListed(),
    position: state.nearby.position,
    routes: state.routes,
    directions: fileDirections,
    detours: fileDetours,
    arrivals: known ? state.nearbyArrivals.arrivals : [],
    timesKnown: known,
    // Without the arrivals, no timetable time can be told from a trip the feed has at the stop.
    ...(known ? openedTimetable(now) : {}),
    positioned: new Set(state.vehicles.filter((v) => positionOf(v) !== null).map((v) => v.vehicle_id)),
    now: new Date(now * 1000),
  });
}

/** The map's plates for the routes near the rider, while the overview shows them and the plates' font is ready; else none. The caller gives them to the map. */
export function plateData(t) {
  const data = platesNow(t);
  platesGiven = JSON.stringify(data);
  return data;
}

/** Give the map the plates as they are now, when they aren't the ones it has: it draws them anew each time it is given any. */
export function refreshPlates() {
  const source = map.getSource(NEARBY_PLATES_SOURCE);
  if (source === undefined) return;
  const before = platesGiven;
  const data = plateData(theme());
  if (platesGiven !== before) source.setData(data);
}

/** plateData()'s plates, each on the side of its stop where it keeps clear of the others at the map's zoom. */
function platesNow(t) {
  if (!nearbyShown() || !state.fontReady) return { type: "FeatureCollection", features: [] };
  const [items, listed] = [nearbyItemsNow(), nearbyStopsLoaded()];
  const plain = nearbyPlates(t, items, listed, state.nearby.position, state.nearbyOpen);
  // Spread at the map's zoom now, the plates drawn on top placed first.
  const plates = [...plain.features]
    .sort((a, b) => b.properties.order - a.properties.order)
    .map(({ geometry, properties }) => {
      const { badges, more } = parsePlateId(properties.image);
      return { stop_id: properties.stop_id, point: map.project(geometry.coordinates), size: plateSize(badges.map((b) => b.label), more, measure) };
    });
  const sides = spreadPlates(plates, map.project(state.nearby.position));
  return nearbyPlates(t, items, listed, state.nearby.position, state.nearbyOpen, sides);
}

/** Refresh Near you's plates after a zoom: it changes how close they sit on the screen, so which side of its stop each is on. */
export function setUpNearbyMap() {
  map.on("zoomend", refreshPlates);
}

/** Draw the Near you section from what is loaded, counted against the clock now, and frame the map on a new fix. */
export function showNearbyLive() {
  showNearbyNow();
  if (listShown === nearbyShownState()) return;
  listShown = !listShown;
  nameOverview(listShown ? "Near you" : "Overview");
  for (const run of listeners) run();
}

function showNearbyNow() {
  // A new fix keeps showing the last one's routes until it settles.
  if (!nearbyShownState()) {
    showNearby({ state: state.nearby === null ? "offer" : state.nearby.state, saved: [], items: [], open: null });
    return;
  }
  // A new fix, or a star, that leaves the opened route out folds it.
  if (state.nearbyOpen !== null && !nearbyListed().some((r) => r.key === state.nearbyOpen)) state.nearbyOpen = null;
  const items = nearbyItemsNow();
  const saved = items.filter((item) => isSaved(state.saved, "routes", item.key));
  const none = state.nearby.listed.length === 0;
  showNearby({ state: none ? "none" : "list", saved, items: items.filter((item) => !saved.includes(item)), open: state.nearbyOpen });
  refreshPlates();
  // Framed once the routes' files say where their stops are, and on the ones near the rider only: a saved route can be across the city.
  if (!none && nearbyShown() && state.detourId === null && !state.nearbyFramed && nearbyFilesSettled()) {
    state.nearbyFramed = true;
    const near = nearbyItemStops(state.nearby.listed, fileDirections, state.nearby.position);
    moveToFrame(nearbyFrame(state.nearby.position, framedStops(near), { streetZoom: STREET_ZOOM, maxZoom: NEARBY_MAX_ZOOM }), PLATE_ROOM);
  }
}

/** A time on a nearby stop's sign: open the stop, then follow the vehicle over it, so the map keeps both in view. */
export function openNearbyFollow(stop, vehicle) {
  openStop(stop);
  openVehicle(vehicle);
}
