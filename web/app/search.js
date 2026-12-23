// Search: routes and places, opened over the sheet with a history entry of
// its own.

import { withDetourList } from "../lib/detourlist.js";
import { withPlace } from "../lib/place.js";
import { withDirection, withRoute } from "../lib/route.js";
import { places, savedResults, searchView } from "../lib/search.js";
import { withStop } from "../lib/stop.js";
import { withVehicle } from "../lib/vehicle.js";
import { searchText, setSearchOpen, showSearchResults } from "../ui/search.js";
import { openFromTop } from "../ui/title.js";
import { showDetourListView } from "./detourlist.js";
import { dropDetour } from "./detourplace.js";
import { address } from "./navigation.js";
import { showPlaceView } from "./place.js";
import { showDirection, showFocus } from "./route.js";
import { state } from "./state.js";
import { showStop } from "./stop.js";
import { needStops } from "./stops.js";
import { redraw } from "./style.js";
import { showVehicle } from "./vehicle.js";

/** The stops grouped into places for search, built once the stops load: about 70 ms, too slow for each keystroke. */
let allPlaces = null;

/** The search results for the field's text, places nearest the rider's last fix first when there is one; before any, what is saved, then every route. */
export function showSearch() {
  const text = searchText();
  const position = state.nearby?.position ?? null;
  searchShown = searchView(state.routes, allPlaces, text, position);
  showSearchResults(searchShown, savedResults(state.saved, state.routes, state.stops, position), text, state.stopsFailed);
}

/** Load the stops search finds places among, and list the places once they're in. */
export function loadPlaces() {
  if (allPlaces !== null) return;
  needStops();
  if (state.stops !== null) showPlaces();
}

/** With search open, list the places among the stops, or say that they can't be read. */
export function showPlaces() {
  if (document.getElementById("search").hidden) return;
  if (state.stops !== null) allPlaces ??= places(state.stops);
  showSearch();
}

/** Search opened from its button: a history entry of its own, so Back closes it. */
export function openSearch() {
  state.searchPushed = true;
  history.pushState({ search: true }, "", location.href);
  showSearch();
  loadPlaces();
}

/** The chevron: back to before search, or, when the page opened on it, close it in place. Returns whether it went back in history. */
export function searchBack() {
  if (state.searchPushed) {
    history.back();
    return true;
  }
  setSearchOpen(false);
  history.replaceState(null, "", location.href);
  return false;
}

/**
 * A result picked in search: a route, a stop or a place, in place of
 * whatever was open, the search's history entry becoming the result's, so
 * Back skips the search.
 */
export function pickResult({ route = null, stop = null, place = null }) {
  const fromSearch = history.state?.search === true;
  setSearchOpen(false);
  state.searchPushed = false;
  if (stop !== null) openFromTop("stop");
  if (place !== null) openFromTop("place");
  if (route !== null) openFromTop("route");
  const placeKey = place?.join(",") ?? null;
  const [hadVehicle, stopChanged, routeChanged, placeChanged] = [state.vehicleId !== null, stop !== state.stopId, route !== state.focus, placeKey !== (state.placeIds?.join(",") ?? null)];
  state.vehicleId = null;
  state.vehiclePushed = false;
  state.viewBeforeVehicle = null;
  state.viewBeforeStop = null;
  state.stopId = stop;
  // The panel's chevron goes back to before the search.
  state.stopPushed = stop !== null && fromSearch;
  state.focus = route;
  state.direction = null;
  state.cameFrom = null;
  state.routeSteps = route !== null && fromSearch ? 1 : 0;
  state.placeIds = place;
  state.placePushed = place !== null && fromSearch;
  state.detourListOpen = false;
  state.viewBeforeDetour = null;
  const url = address(withDetourList(withPlace(withVehicle(withStop(withDirection(withRoute(dropDetour(location.search), route), null), stop), null), place), false));
  if (fromSearch) history.replaceState(null, "", url);
  else history.pushState(null, "", url);
  showDetourListView();
  if (hadVehicle) showVehicle();
  if (stopChanged) showStop();
  if (placeChanged) showPlaceView();
  if (routeChanged) {
    showFocus();
  } else {
    showDirection();
    redraw();
  }
}

/** The results last shown, so a picked place's index finds it. */
let searchShown = null;

/** A place picked in search: a place of one stop opens that stop's panel, since a place view would only repeat it. */
export function pickPlace(index) {
  const stopsThere = searchShown?.places?.[index]?.place.stops;
  if (stopsThere === undefined) return;
  if (stopsThere.length === 1) pickResult({ stop: stopsThere[0] });
  else pickResult({ place: stopsThere });
}
