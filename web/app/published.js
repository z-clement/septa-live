// Reading phldetours.fyi's data again once it has published, and saying how
// old it is when it hasn't for long.

import { routeGroups } from "../lib/routes.js";
import { oldDataNotice } from "../lib/status.js";
import { showRoutes } from "../ui/routes.js";
import { holdStatus, loadDetours, loadRoutes, loadStatus, newerStatus } from "./data.js";
import { showDetourListView } from "./detourlist.js";
import { showDetourPlaceLive } from "./detourplace.js";
import { loadNearbyRoutes } from "./nearby.js";
import { setNotice } from "./notices.js";
import { loadPlaceRoutes } from "./place.js";
import { focusUnlisted, loadFocusFile, showFocus } from "./route.js";
import { forgetRouteFiles } from "./routefiles.js";
import { state } from "./state.js";
import { loadStopRoutes } from "./stop.js";
import { redraw, refreshDetours } from "./style.js";
import { showVehicleLive } from "./vehicle.js";

/** Whether a check is under way: what it finds may make the data's age now out of date. */
let checking = false;
/** The notice of the data's age on show, or null. */
let ageShown = null;

/** Say how old the detours are when they are old (oldDataNotice), or stop saying it. */
export async function showDetoursAge() {
  if (checking) return;
  let notice;
  try {
    notice = oldDataNotice((await loadStatus()).generated_at, Date.now());
  } catch {
    // Data that never loaded has its own notice.
    return;
  }
  if (notice === ageShown) return;
  if (ageShown !== null) setNotice(ageShown, false);
  if (notice !== null) setNotice(notice, true);
  ageShown = notice;
}

/**
 * Ask phldetours.fyi whether it has published again, and when it has, read
 * the detours, routes.json and the files of the routes on view again. The
 * new status is held only once the detours and routes.json are read, so a
 * failure leaves all three as they were, and their age, until the next
 * check. Nothing is read until the page's first load of both is done.
 */
export async function checkPublished() {
  if (checking || state.detours === null || state.routes === null) return;
  checking = true;
  try {
    const status = await newerStatus();
    if (status !== null) {
      const [detours, routes] = await Promise.all([loadDetours(status), loadRoutes()]);
      holdStatus(status);
      showPublished(detours, routes);
    }
  } catch (error) {
    console.error(error);
  } finally {
    checking = false;
  }
  showDetoursAge();
}

/** Draw the detours and routes just read, and read the files of the routes on view again. */
function showPublished(detours, routes) {
  const groups = routeGroups(routes);
  const listed = JSON.stringify(groups) === JSON.stringify(routeGroups(state.routes));
  state.detours = detours;
  state.routes = routes;
  if (focusUnlisted()) showFocus();
  refreshDetours();
  if (!listed) {
    showRoutes(groups);
    redraw();
  }
  forgetRouteFiles();
  loadFocusFile();
  loadStopRoutes();
  loadPlaceRoutes();
  loadNearbyRoutes();
  showDetourListView();
  showDetourPlaceLive();
  showVehicleLive();
}
