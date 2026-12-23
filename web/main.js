// The page's start: the map and its controls, each panel's clicks wired to
// the actions in app/, phldetours.fyi's data loaded, and the vehicles polled.

import { CAPSULE_FONT } from "./lib/capsule.js";
import { hasMapView, withRoute } from "./lib/route.js";
import { routeGroups } from "./lib/routes.js";
import { setUpDetourList } from "./ui/detourlist.js";
import { setUpDetourPanel } from "./ui/detourplace.js";
import { setUpNearby } from "./ui/nearby.js";
import { showNoMap } from "./ui/nomap.js";
import { setUpPlacePanel } from "./ui/place.js";
import { setUpDirections, setUpRouteDetours, setUpRouteHead } from "./ui/route.js";
import { setUpRoutes, showRoutes } from "./ui/routes.js";
import { setUpSavedItems } from "./ui/saved.js";
import { setSearchOpen, setUpSearch } from "./ui/search.js";
import { setUpSheet } from "./ui/sheet.js";
import { setUpStopPanel } from "./ui/stop.js";
import { setUpVehiclePanel } from "./ui/vehicle.js";
import { DETOUR_CHECK_MS, POLL_MS, PUBLISHED_CHECK_MS } from "./app/config.js";
import { setUpMapControls } from "./app/controls.js";
import { files, loadDetours, loadRoutes } from "./app/data.js";
import { detourListBack, openDetourList, showDetourListLive, showDetourListView, toggleDetourEntry, toggleDetourRow } from "./app/detourlist.js";
import { detourBack, openDetour, openDetourRoute, showDetourPlaceLive, showDetourPlaceView, toggleDetourPlaceEntry } from "./app/detourplace.js";
import { poll, showLive } from "./app/live.js";
import { createMap, resizeKeepingTop } from "./app/map.js";
import { everyWhileShown } from "./app/timers.js";
import { address, closeKeepingFocus, closeToOverview, setUpNavigation } from "./app/navigation.js";
import {
  loadNearbyRoutes,
  locate,
  openNearbyFollow,
  refreshNearbyArrivals,
  refreshPlates,
  setUpNearbyMap,
  showNearbyLive,
  toggleNearby,
} from "./app/nearby.js";
import { setRouteDataFailed } from "./app/notices.js";
import { loadPlaceRoutes, placeBack, refreshPlaceArrivals, showPlaceLive, showPlaceView } from "./app/place.js";
import { checkPublished, showDetoursAge } from "./app/published.js";
import { focusRoute, openDirection, openRoute, refreshTimes, routeBack, showDiagramDetours, showFocus, showNoticeOnDiagram, showRouteNotices, showVehiclesOnDiagram, toggleRouteNotice } from "./app/route.js";
import { retryRouteFiles } from "./app/routefiles.js";
import { loadSavedRoutes, refreshSavedArrivals, removeSaved, setUpSaved, showSaved, showSavedLive, toggleFocusRoute, toggleOpenStop, toggleSavedFold } from "./app/saved.js";
import { loadPlaces, openSearch, pickPlace, pickResult, searchBack, showSearch } from "./app/search.js";
import { state } from "./app/state.js";
import { loadStopRoutes, openStop, openStopRow, refreshArrivals, showStop, showStopLive, stopBack, stopKeys, toggleStopNotice } from "./app/stop.js";
import { setUpStopMarks } from "./app/stopmarks.js";
import { retryStops } from "./app/stops.js";
import { redraw, refreshDetours, refreshVehicles } from "./app/style.js";
import { openVehicle, pickStop, refreshVehicleTrips, showVehicle, showVehicleLive, toggleEarlier, toggleVehicleNotice, vehicleBack } from "./app/vehicle.js";

/** The route a link opened with a map view of its own, which fitting the route would lose; else null. Read before the map writes its view to the address. */
const routeWithView = hasMapView(location.hash) ? state.focus : null;

try {
  createMap();
} catch (error) {
  // MapLibre's name for a browser without WebGL2.
  if (error.name === "GPUInitializationError") showNoMap();
  // Nothing after this works without the map, so the page's start ends here.
  throw error;
}
setUpMapControls();
setUpNearbyMap();
setUpStopMarks();

setUpSheet({ onMapArea: resizeKeepingTop });
setUpRoutes({ onPick: openRoute });
setUpRouteHead({ onBack: () => closeKeepingFocus(routeBack), onClose: closeToOverview, onSave: toggleFocusRoute });
setUpDetourList({ onOpen: openDetourList, onClose: closeToOverview, onBack: () => closeKeepingFocus(detourListBack), onRoute: openRoute, onRow: toggleDetourRow, onEntry: toggleDetourEntry, onShow: openDetour });
setUpDetourPanel({ onClose: closeToOverview, onBack: () => closeKeepingFocus(detourBack), onRoute: openDetourRoute, onEntry: toggleDetourPlaceEntry });
setUpDirections({ onFollow: openVehicle, onDirection: openDirection, onStop: openStop });
setUpRouteDetours({ onToggle: toggleRouteNotice, onShow: showNoticeOnDiagram });
setUpStopPanel({ onClose: closeToOverview, onStopBack: () => closeKeepingFocus(stopBack), onSave: toggleOpenStop,onNotice: toggleStopNotice, onFollow: openVehicle, onStopRow: openStopRow });
setUpPlacePanel({ onClose: closeToOverview, onPlaceBack: () => closeKeepingFocus(placeBack), onNearbyFollow: openNearbyFollow, onStop: openStop });
setUpVehiclePanel({ onClose: closeToOverview, onVehicleBack: () => closeKeepingFocus(vehicleBack), onStopPick: pickStop, onEarlier: toggleEarlier, onNotice: toggleVehicleNotice });
setUpNearby({ onNearby: locate, onNearbyFollow: openNearbyFollow, onStop: openStop, onNearbyOpen: toggleNearby });
setUpSavedItems({ onStop: openStop, onRoute: openRoute, onFold: toggleSavedFold, onRemove: removeSaved });

setUpSearch({
  onOpen: openSearch,
  onBack: () => closeKeepingFocus(searchBack),
  onQuery: showSearch,
  onRoute: (key) => pickResult({ route: key }),
  onStop: (id) => pickResult({ stop: id }),
  onPlace: pickPlace,
});

setUpNavigation();
setUpSaved();

/** Load routes.json, unless it is in, under way or waiting after a failure, and draw every view that names a route. */
function loadFirstRoutes() {
  files.ask("routes.json", loadRoutes)?.then(
    (list) => {
      setRouteDataFailed("routes", false);
      state.routes = list;
      showRoutes(routeGroups(list));
      if (state.focus !== null && focusRoute() === null) {
        // A key routes.json doesn't list opens nothing, rather than a route that may not exist.
        state.focus = null;
        state.direction = null;
        history.replaceState(null, "", address(withRoute(location.search, null)));
      }
      // On a later try the rider may have moved the map meanwhile, and it stays where they put it.
      showFocus(!state.movedByHand && state.focus !== routeWithView);
      showSearch();
      loadStopRoutes();
      loadPlaceRoutes();
      loadNearbyRoutes();
      loadSavedRoutes();
      // The stop's arrivals were asked for before its routes could be named, so they came without their trips.
      if (stopKeys() !== null) refreshArrivals();
      showStopLive();
      showPlaceLive();
      showVehicleLive();
      showNearbyLive();
      showSavedLive();
      showDetourListView();
      showDetourPlaceLive();
    },
    () => setRouteDataFailed("routes", true),
  );
}

/**
 * Load the detours as loadFirstRoutes() does the routes, and draw them.
 * Without them the map would read as having none, so their failure is
 * noticed like the routes'.
 */
function loadFirstDetours() {
  files.ask("detours", loadDetours)?.then(
    (loaded) => {
      setRouteDataFailed("detours", false);
      state.detours = loaded;
      redraw();
      showDetourListLive();
      showDetourPlaceLive();
      everyWhileShown(refreshDetours, DETOUR_CHECK_MS);
    },
    () => setRouteDataFailed("detours", true),
  );
}

loadFirstRoutes();
loadFirstDetours();

everyWhileShown(() => {
  // What failed to load is tried again, once its wait is over.
  loadFirstRoutes();
  loadFirstDetours();
  retryStops();
  retryRouteFiles();
  if (state.focus !== null) refreshTimes();
  refreshArrivals();
  refreshPlaceArrivals();
  refreshNearbyArrivals();
  refreshSavedArrivals();
  refreshVehicleTrips();
}, POLL_MS);
showSaved();
showStop();
showPlaceView();
showVehicle();
showNearbyLive();
showDetourListLive();
showDetourPlaceView();
// A reload keeps the history entry's state, so search reopens where it was.
if (history.state?.search === true) {
  setSearchOpen(true);
  loadPlaces();
}
// Once the rider has allowed the location, the page opens on the stops near them.
navigator.permissions?.query({ name: "geolocation" }).then(
  (status) => {
    if (status.state === "granted") locate();
  },
  (error) => console.error(error),
);
// A detour starts or ends on the diagram, in the notices, in the list and in its own panel as it does on the map.
everyWhileShown(showDiagramDetours, DETOUR_CHECK_MS);
everyWhileShown(showRouteNotices, DETOUR_CHECK_MS);
everyWhileShown(showDetourListLive, DETOUR_CHECK_MS);
everyWhileShown(showDetourPlaceLive, DETOUR_CHECK_MS);
// The check before the age, so a page shown again doesn't give the age of data about to be replaced.
everyWhileShown(checkPublished, PUBLISHED_CHECK_MS);
everyWhileShown(showDetoursAge, DETOUR_CHECK_MS);
showDetoursAge();
// Every second, so the data's age, each countdown and an old position are never a step behind the clock.
everyWhileShown(showLive, 1000);
everyWhileShown(showSavedLive, 1000);

poll();
everyWhileShown(poll, POLL_MS);

// The marks are drawn once their font has come, or can't: then they are measured and drawn in the next one it names.
document.fonts
  .load(CAPSULE_FONT)
  .catch((error) => console.error(error))
  .then(() => {
    state.fontReady = true;
    refreshPlates();
    refreshVehicles();
    showVehiclesOnDiagram();
    showVehicleLive();
  });
