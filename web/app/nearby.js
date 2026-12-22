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
  spreadPlates,
} from "../lib/nearby.js";
import { STREET_ZOOM } from "../lib/stopmap.js";
import { measure } from "../ui/draw.js";
import { showNearby } from "../ui/nearby.js";
import { WIDE } from "../ui/sheet.js";
import { showCentred } from "./controls.js";
import { loadArrivals, staysShown } from "./data.js";
import { WIDE_ZOOM_OUT, centreOn, fitPadding, map, moveToFrame, theme } from "./map.js";
import { setTimesFailed } from "./notices.js";
import { fileDetours, fileDirections, loadRouteFiles } from "./routefiles.js";
import { state } from "./state.js";
import { openStop } from "./stop.js";
import { needStops } from "./stops.js";
import { redraw } from "./style.js";
import { openVehicle } from "./vehicle.js";

/** The plates' sides last drawn (spreadPlates()'s), to tell when a zoom changes them; null before any. */
let plateSides = null;
/** A fix taken before the stops were in (`{position, accuracy}`), or null. */
let fixWaiting = null;
/** The closest a framing of the rider and their stops comes. */
const NEARBY_MAX_ZOOM = 17;

/** The routes near the rider, nearbyRoutes()'s, once fixed; else empty. */
export const nearbyListed = () => state.nearby?.listed ?? [];

/** Open a route in Near you, or fold it when it is the one open. */
export function toggleNearby(key) {
  state.nearbyOpen = state.nearbyOpen === key ? null : key;
  showNearbyLive();
  // The opened route's line is part of the map's style.
  redraw();
  if (state.nearbyOpen !== null) frameOpenedItem();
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
 */
export async function refreshNearbyArrivals() {
  if (!nearbyFilesSettled()) return;
  const ids = nearbyIds();
  if (ids === "") return;
  try {
    const body = await loadArrivals(nearbyStopsLoaded().map((s) => s.stop_id));
    // A new fix may have listed other stops meanwhile.
    if (nearbyIds() !== ids) return;
    state.nearbyArrivals = { ids, received: Date.now() / 1000, feed_timestamp: body.feed_timestamp, arrivals: body.arrivals };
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

/** Near you's route items from what is loaded, counted against the clock now; empty until there is a fix and routes.json. */
function nearbyItemsNow() {
  if (state.nearby?.position == null || state.nearby.listed == null || state.routes === null) return [];
  const known = state.nearbyArrivals !== null && state.nearbyArrivals.ids === nearbyIds();
  return nearbyItems({
    listed: state.nearby.listed,
    position: state.nearby.position,
    routes: state.routes,
    directions: fileDirections,
    detours: fileDetours,
    arrivals: known ? state.nearbyArrivals.arrivals : [],
    timesKnown: known,
    positioned: new Set(state.vehicles.filter((v) => positionOf(v) !== null).map((v) => v.vehicle_id)),
    now: new Date(),
  });
}

/** The map's plates for the routes near the rider, while the overview shows them and the plates' font has loaded; else none. */
export function plateData(t) {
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
  plateSides = spreadPlates(plates, map.project(state.nearby.position));
  return nearbyPlates(t, items, listed, state.nearby.position, state.nearbyOpen, plateSides);
}

/** Redraw Near you's plates when a zoom changes which side of its stop one sits on. */
export function setUpNearbyMap() {
  // A zoom changes how close plates sit on the screen, so it can change their sides.
  map.on("zoomend", () => {
    if (!nearbyShown() || plateSides === null) return;
    const before = JSON.stringify([...plateSides]);
    const data = plateData(theme());
    if (JSON.stringify([...plateSides]) !== before) map.getSource(NEARBY_PLATES_SOURCE)?.setData(data);
  });
}

/** Draw the Near you section from what is loaded, counted against the clock now, and frame the map on a new fix. */
export function showNearbyLive() {
  if (state.nearby === null) {
    showNearby({ state: "offer", items: [], open: null });
    return;
  }
  // A new fix keeps showing the last one's routes until it settles.
  if (!nearbyShownState()) {
    showNearby({ state: state.nearby.state, items: [], open: null });
    return;
  }
  if (state.nearby.listed.length === 0) {
    showNearby({ state: "none", items: [], open: null });
    return;
  }
  // A new fix that no longer lists the opened route folds it.
  if (state.nearbyOpen !== null && !state.nearby.listed.some((r) => r.key === state.nearbyOpen)) state.nearbyOpen = null;
  showNearby({ state: "list", items: nearbyItemsNow(), open: state.nearbyOpen });
  map.getSource(NEARBY_PLATES_SOURCE)?.setData(plateData(theme()));
  // Framed once the routes' files say where their stops are.
  if (nearbyShown() && !state.nearbyFramed && nearbyFilesSettled()) {
    state.nearbyFramed = true;
    moveToFrame(nearbyFrame(state.nearby.position, framedStops(nearbyStopsLoaded()), { streetZoom: STREET_ZOOM, maxZoom: NEARBY_MAX_ZOOM }), PLATE_ROOM);
  }
}

/** A time on a nearby stop's sign: open the stop, then follow the vehicle over it, so the map keeps both in view. */
export function openNearbyFollow(stop, vehicle) {
  openStop(stop);
  openVehicle(vehicle);
}
