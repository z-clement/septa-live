// The route on view: its lines on the map, and its directions, stops, detours
// and times in the sheet.

import { capsuleSpec } from "../lib/capsule.js";
import { detourNotices, diagramSpans, noticeWords } from "../lib/detours.js";
import { directionOnView } from "../lib/directions.js";
import { nearestStop } from "../lib/nearby.js";
import { placeVehicle, stopPlace, stopsWithVehicle } from "../lib/placement.js";
import { routeBounds, withDirection, withRoute } from "../lib/route.js";
import { listedOnce, routeBadge } from "../lib/routes.js";
import { isSaved } from "../lib/saved.js";
import { NO_LIVE_DATA, routeNote } from "../lib/stop.js";
import { ageLabel, nextTimes, stopLabel } from "../lib/times.js";
import { scrollToStop, showDetours, showDiagramVehicles, showDirections, showRoute, showRouteDetours, showStopTimes } from "../ui/route.js";
import { backName, openFromTop } from "../ui/title.js";
import { loadRouteTrips, staysShown } from "./data.js";
import { showLive } from "./live.js";
import { fitPadding, fitPanels, map, theme } from "./map.js";
import { address } from "./navigation.js";
import { ROUTE_LINE_UNAVAILABLE, setNotice, setTimesFailed } from "./notices.js";
import { dropPlace } from "./place.js";
import { fileDetours, fileDirections, fileLines, hurryRouteFiles, loadRouteFiles } from "./routefiles.js";
import { state } from "./state.js";
import { redraw, shownVehicles } from "./style.js";

/** The route on view's routes.json entry and badge, or null while routes.json isn't loaded or doesn't list it. */
export function focusRoute() {
  if (state.focus === null || state.routes === null) return null;
  const entry = listedOnce(state.routes).find((r) => r.key === state.focus);
  const badge = entry ? routeBadge(entry) : null;
  return badge === null ? null : { entry, badge };
}

/** Whether the route in the address is one routes.json, once loaded, doesn't list. */
export const focusUnlisted = () => state.focus !== null && state.routes !== null && focusRoute() === null;

/** Take the route out of the address and the state, without a step in history. */
function dropFocus() {
  state.focus = null;
  state.direction = null;
  state.routeSteps = 0;
  // The entry before the list of detours is now the closed route's, so the list's chevron closes it in place.
  state.detourListPushed = false;
  // The entry's state stays: it says whether search is open.
  history.replaceState(history.state, "", address(withRoute(location.search, null)));
}

/**
 * Show the route named in the address, or the overview: the route's head,
 * its lines and directions once loaded, and the map fitted to it. A route
 * routes.json doesn't list opens nothing, rather than one that may not exist.
 *
 * @param fit false to leave the map where it is.
 */
export function showFocus(fit = true) {
  if (focusUnlisted()) dropFocus();
  state.routeTrips = null;
  state.routeNoticesOpen = new Set();
  if (state.cameFrom?.key !== state.focus) state.cameFrom = null;
  setTimesFailed("route", false);
  takeFocusFile();
  const route = focusRoute();
  showFocusHead();
  showDirection();
  // Before the map is fitted to the route: the overview may have had the sheet higher.
  fitPanels();
  redraw();
  if (route === null) return;
  const bounds = routeBounds(route.entry);
  // Under an open stop, the route's view is where closing the stop returns to.
  if (bounds !== null && state.stopId !== null) state.viewBeforeStop = map.cameraForBounds(bounds, { padding: fitPadding() }) ?? state.viewBeforeStop;
  else if (bounds !== null && fit) map.fitBounds(bounds, { padding: fitPadding() });
  refreshTimes();
  hurryRouteFiles();
  loadFocusFile();
}

/** The route on view's head: its sign, whether it is saved, and where its chevron goes. */
export function showFocusHead() {
  const route = focusRoute();
  showRoute(
    route === null
      ? null
      : {
          ...route.badge,
          back: backName("route", state.routeSteps > 0),
          saved: isSaved(state.saved, "routes", state.focus),
          name: route.entry.long_name ?? null,
          note: routeNote(route.entry.key, route.badge.faded),
        },
  );
}

/** The key of the route on view when it has a line, and so a file; else null. */
function focusFileKey() {
  const route = focusRoute();
  return route === null || route.badge.faded ? null : state.focus;
}

/** Load the route on view's file (loadRouteFiles). */
export function loadFocusFile() {
  const key = focusFileKey();
  if (key !== null) loadRouteFiles([key]);
}

/** Take what the route on view's file has given into the state, with a notice when it can't be read. */
function takeFocusFile() {
  const key = focusFileKey();
  state.lines = fileLines.get(key) ?? null;
  state.directions = fileDirections.get(key) ?? null;
  state.routeDetours = fileDetours.get(key) ?? null;
  setNotice(ROUTE_LINE_UNAVAILABLE, fileDirections.get(key) === null);
}

/** Draw the route on view again if its file is another than the one shown: come at last, or read again. */
export function showFocusFile() {
  const before = state.directions;
  takeFocusFile();
  if (state.directions === before) return;
  if (before !== null && JSON.stringify(state.directions) === JSON.stringify(before)) {
    // Listing the stops again would scroll the sheet to its head.
    showRouteNotices();
    showDiagramDetours();
  } else {
    showDirection();
  }
  redraw();
}

/** The notices of the detours in effect now on the route on view, once its file is loaded. */
function routeNotices() {
  return focusRoute() === null || state.directions === null ? [] : detourNotices(state.routeDetours, state.directions, new Date());
}

/** The route on view's detour notices above its directions, folded or unfolded as the rider left them. */
export function showRouteNotices() {
  const views = routeNotices().map((notice) => ({
    key: notice.key,
    badge: null,
    title: notice.title,
    ...noticeWords(notice),
    message: notice.message,
    action: notice.bypassed !== null ? "Show on the diagram" : null,
  }));
  showRouteDetours(views, state.routeNoticesOpen);
}

/** Fold or unfold the route on view's notice `key`. */
export function toggleRouteNotice(key) {
  if (!state.routeNoticesOpen.delete(key)) state.routeNoticesOpen.add(key);
  showRouteNotices();
}

/** Show the detour of the notice `key` on the diagram: its direction, scrolled to the first stop it bypasses, where its branch leaves. */
export function showNoticeOnDiagram(key) {
  const notice = routeNotices().find((n) => n.key === key);
  if (notice === undefined || notice.bypassed === null) return;
  if (notice.direction_id === state.direction) {
    scrollToStop(notice.bypassed[0]);
    return;
  }
  state.scrollTarget = notice.bypassed[0];
  openDirection(notice.direction_id);
}

/** The route on view's directions in the sheet, once loaded: the one the address names, or the ones to pick from. */
export function showDirection() {
  const route = focusRoute();
  showRouteNotices();
  if (route === null || state.directions === null) {
    showDirections(null);
    return;
  }
  if (state.direction !== null && directionOnView(state.directions, state.direction) === null) {
    // A direction the route doesn't list opens the choice, rather than a direction that may not exist.
    state.direction = null;
    history.replaceState(null, "", address(withDirection(location.search, null)));
  }
  const onView = directionOnView(state.directions, state.direction);
  showDirections({ directions: state.directions, onView, color: route.badge.color, from: state.cameFrom?.stopId ?? null });
  showDiagramDetours();
  showTimes();
  if (onView !== null) openDiagramAtStop(onView);
}

/** Scroll the diagram just listed to the first of these it lists: the stop asked for, the one the rider came from, the one nearest the rider. */
function openDiagramAtStop(onView) {
  const rider = state.nearby?.position ?? null;
  const nearest = rider === null ? null : nearestStop(onView.stops, rider);
  [state.scrollTarget, state.cameFrom?.stopId, nearest?.stop_id].some((id) => scrollToStop(id));
  state.scrollTarget = null;
}

/** The detours in effect now on the direction on view's diagram. */
export function showDiagramDetours() {
  if (state.directions === null) return;
  const onView = directionOnView(state.directions, state.direction);
  if (onView === null) return;
  showDetours(diagramSpans(state.routeDetours, onView, new Date()));
  showVehiclesOnDiagram();
}

/** Fetch the route on view's trips from the Worker, when it has a line and is in the live feed, and show its times. */
export async function refreshTimes() {
  const route = focusRoute();
  if (route === null || route.badge.faded || route.entry.feed !== "bus" || NO_LIVE_DATA.has(route.entry.key)) return;
  const key = state.focus;
  try {
    const body = await loadRouteTrips(route.entry.route_id);
    // The rider may have moved on to another route meanwhile.
    if (state.focus !== key) return;
    state.routeTrips = { key, received: Date.now() / 1000, feed_timestamp: body.feed_timestamp, trips: body.trips };
    setTimesFailed("route", false);
  } catch (error) {
    console.error(error);
    if (state.focus !== key) return;
    // The last times stay a while, aging; then they are wrong ones, so they go.
    if (!staysShown(state.routeTrips?.received)) {
      state.routeTrips = null;
      setTimesFailed("route", true);
    }
  }
  showLive();
}

/** The times of the direction on view's stops, counted against the clock now. */
export function showTimes() {
  if (state.routeTrips === null || state.routeTrips.key !== state.focus || state.directions === null) {
    showStopTimes(null, null);
    return;
  }
  const onView = directionOnView(state.directions, state.direction);
  if (onView === null) return;
  const now = Date.now() / 1000;
  const next = nextTimes(state.routeTrips.trips, onView.direction_id, now);
  const there = stopsWithVehicle(state.vehicles, focusRoute().entry.route_id, onView, now);
  showStopTimes((id) => stopLabel(next, id, now, there.has(id)), ageLabel(state.routeTrips.feed_timestamp, now));
}

/** The route on view's vehicles on its direction's diagram, where their positions and trips place them. */
export function showVehiclesOnDiagram() {
  const onView = state.directions === null ? null : directionOnView(state.directions, state.direction);
  if (onView === null) return;
  if (!state.fontReady || state.routeTrips === null || state.routeTrips.key !== state.focus) {
    showDiagramVehicles([], []);
    return;
  }
  const t = theme();
  const now = Date.now() / 1000;
  const spans = diagramSpans(state.routeDetours, onView, new Date());
  const routeId = focusRoute().entry.route_id;
  const placed = [];
  for (const vehicle of shownVehicles()) {
    const place = stopPlace(vehicle, routeId, onView, now) ?? placeVehicle(vehicle, state.routeTrips.trips, onView, spans);
    if (place !== null) {
      placed.push({ place, vehicle_id: vehicle.vehicle_id, capsule: capsuleSpec(vehicle, t, { page: t.sheet, edge: t.sheet }, now) });
    }
  }
  showDiagramVehicles(placed, spans);
}

/** Put the route `key` in the address, and show it. */
export function openRoute(key) {
  if (key === state.focus) return;
  openFromTop("route");
  state.focus = key;
  state.direction = null;
  state.routeSteps = 1;
  history.pushState(null, "", address(withRoute(dropPlace(location.search), key)));
  showFocus();
}

/** The route's back chevron: back to where it was opened, past the directions picked since, or, when it was opened from a link, close it in place. Returns whether it went back in history. */
export function routeBack() {
  if (state.routeSteps > 0) {
    history.go(-state.routeSteps);
    return true;
  }
  dropFocus();
  showFocus();
  return false;
}

/** Put the direction `id` in the address, list its stops, and draw the other direction paler. */
export function openDirection(id) {
  if (id === state.direction) return;
  state.direction = id;
  if (state.routeSteps > 0) state.routeSteps += 1;
  history.pushState(null, "", address(withDirection(location.search, id)));
  showDirection();
  redraw();
}

/** The badge of the route `key`, or null when routes.json isn't loaded or doesn't list it once with a label. */
export function badgeOf(key) {
  if (key === null || state.routes === null) return null;
  const entry = listedOnce(state.routes).find((r) => r.key === key);
  return entry ? routeBadge(entry) : null;
}
