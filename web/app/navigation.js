// Moving between views: the address, Back and Esc, and closing to the
// overview.

import { detourListParam, withDetourList } from "../lib/detourlist.js";
import { detourParam } from "../lib/detourplace.js";
import { placeParam, withPlace } from "../lib/place.js";
import { directionParam, routeParam, withRoute } from "../lib/route.js";
import { stopParam, withStop } from "../lib/stop.js";
import { vehicleParam, withVehicle } from "../lib/vehicle.js";
import { focusSearch, setSearchOpen } from "../ui/search.js";
import { HOME } from "./config.js";
import { detourListBack, showDetourListView } from "./detourlist.js";
import { detourBack, dropDetour, showDetourPlaceView } from "./detourplace.js";
import { map } from "./map.js";
import { nearbyShownState, showNearbyLive } from "./nearby.js";
import { placeBack, showPlaceView } from "./place.js";
import { routeBack, showDirection, showFocus, showFocusHead } from "./route.js";
import { loadPlaces, searchBack, showSearch } from "./search.js";
import { state } from "./state.js";
import { showStop, stopBack } from "./stop.js";
import { redraw } from "./style.js";
import { showVehicle, vehicleBack } from "./vehicle.js";

/** This page's address with the query `search`, keeping the map's hash. */
export const address = (search) => `${location.pathname}${search}${location.hash}`;

/**
 * A panel's ×: close everything open at once and show the overview, framed
 * on the stops near the rider when there is a fix, else on the city's core.
 * A new history entry, so the browser's back returns to what was open.
 */
export function closeToOverview() {
  const [hadVehicle, hadStop, hadRoute, hadPlace] = [state.vehicleId !== null, state.stopId !== null, state.focus !== null, state.placeIds !== null];
  state.vehicleId = null;
  state.vehiclePushed = false;
  state.stopId = null;
  state.stopPushed = false;
  state.focus = null;
  state.direction = null;
  state.routeSteps = 0;
  state.placeIds = null;
  state.placePushed = false;
  // The views to return to are those panels', not the overview's.
  state.viewBeforeVehicle = null;
  state.viewBeforeStop = null;
  state.viewBeforeDetour = null;
  state.detourListOpen = false;
  history.pushState(null, "", address(dropDetour(withDetourList(withPlace(withVehicle(withStop(withRoute(location.search, null), null), null), null), false))));
  showDetourListView();
  if (hadVehicle) showVehicle();
  if (hadStop) showStop();
  if (hadRoute) showFocus();
  if (hadPlace) showPlaceView();
  // showStop redraws only when it has a view to return to.
  redraw();
  if (nearbyShownState()) {
    state.nearbyFramed = false;
    showNearbyLive();
  } else {
    map.easeTo(HOME);
  }
}

/**
 * Give the focus to the back chevron of the view left on top, else the search button.
 * The wide overview shows none of them, and focusing its search field would open search, so there the focus stays put.
 */
function focusLeftOnTop() {
  const candidates = [document.querySelector("#sheet-body > section:not([hidden]) .panel-back"), document.getElementById("search-open")];
  candidates.find((c) => c?.checkVisibility())?.focus({ preventScroll: true });
}

/** Close search, else the view on top, as its back chevron does; returns whether the close waits for popstate. */
function closeTop() {
  if (!document.getElementById("search").hidden) return searchBack();
  if (state.detourId !== null) return detourBack();
  if (state.vehicleId !== null) return vehicleBack();
  if (state.stopId !== null) return stopBack();
  if (state.placeIds !== null) return placeBack();
  if (state.focus !== null) return routeBack();
  return state.detourListOpen && detourListBack();
}

/**
 * Run `close`, then move a focus it left on something hidden to what is now on top.
 *
 * @param close a back handler, such as `stopBack`; returns whether the close waits for popstate.
 */
export function closeKeepingFocus(close) {
  const held = document.activeElement;
  const moveFocus = () => {
    if (held !== null && held !== document.body && !held.checkVisibility()) focusLeftOnTop();
  };
  if (close()) addEventListener("popstate", moveFocus, { once: true });
  else moveFocus();
}

/** Make Esc close what is on top, / open search, and Back and Forward follow the address. */
export function setUpNavigation() {
  addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    // A field keeps its keys; search's own field closes search on Esc.
    if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    if (e.key === "/") {
      e.preventDefault();
      focusSearch();
    } else if (e.key === "Escape") {
      closeKeepingFocus(closeTop);
    }
  });

  addEventListener("popstate", () => {
    const searching = history.state?.search === true;
    // History may hold no entry before this one, so the chevron closes search in place.
    state.searchPushed = false;
    setSearchOpen(searching);
    if (searching) {
      showSearch();
      loadPlaces();
    }
    if (detourListParam(location.search) !== state.detourListOpen) {
      state.detourListOpen = !state.detourListOpen;
      // History may hold no entry before this one, so the chevron closes the list in place.
      state.detourListPushed = false;
      showDetourListView();
    }
    const key = routeParam(location.search);
    const id = directionParam(location.search);
    // How many entries lead to the route in this one isn't known, so its chevron closes it in place.
    state.routeSteps = 0;
    const stop = stopParam(location.search);
    const vehicle = vehicleParam(location.search);
    if (vehicle !== state.vehicleId) {
      state.vehicleId = vehicle;
      // History may hold no entry before this one, so the chevron closes the panel in place.
      state.vehiclePushed = false;
      showVehicle();
    }
    if (stop !== state.stopId) {
      state.stopId = stop;
      // History may hold no entry before this one, so the chevron closes the panel in place.
      state.stopPushed = false;
      showStop();
    }
    const place = placeParam(location.search);
    if ((place?.join(",") ?? null) !== (state.placeIds?.join(",") ?? null)) {
      state.placeIds = place;
      // History may hold no entry before this one, so the chevron closes the place in place.
      state.placePushed = false;
      showPlaceView();
    } else if (state.placeIds !== null) {
      // Back from a stop opened over the place: its keys return to the map.
      redraw();
    }
    if (key !== state.focus) {
      state.focus = key;
      state.direction = id;
      showFocus();
    } else if (id !== state.direction) {
      state.direction = id;
      showDirection();
      redraw();
    }
    // Last, since it is over all of them and the map is its own.
    const detour = detourParam(location.search);
    if (detour !== state.detourId) {
      state.detourId = detour;
      // History may hold no entry before this one, so the chevron closes the panel in place.
      state.detourPushed = false;
      showDetourPlaceView();
    }
    // Its chevron names what is under it now that the rest is as the address says.
    showFocusHead();
  });
}
