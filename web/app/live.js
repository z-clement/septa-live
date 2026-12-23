// What changes with the feed and the clock: the vehicles polled, and the open
// views redrawn every second.

import { feedAge } from "../lib/capsule.js";
import { keptVehicle } from "../lib/vehicle.js";
import { showFeedAge } from "../ui/feedage.js";
import { loadVehicles, staysShown } from "./data.js";
import { showNearbyLive } from "./nearby.js";
import { VEHICLES_UNAVAILABLE, setNotice } from "./notices.js";
import { showPlaceLive } from "./place.js";
import { showFocusHead, showTimes, showVehiclesOnDiagram } from "./route.js";
import { state } from "./state.js";
import { showStopLive } from "./stop.js";
import { refreshVehicles } from "./style.js";
import { followVehicle, showVehicleLive, shownOpen } from "./vehicle.js";

/** When the vehicles last came from the Worker, POSIX seconds; null before they have. */
let received = null;

/** The direction on view's times and vehicles, and the panels', after their data changes or a second passes. */
export function showLive() {
  showFocusHead();
  showTimes();
  showVehiclesOnDiagram();
  showStopLive();
  showPlaceLive();
  showVehicleLive();
  showNearbyLive();
  showFeedAge(feedAge(state.vehiclesFeedTime, Date.now() / 1000));
}

/** Fetch the vehicles from the Worker, then draw them and every view that shows them. */
export async function poll() {
  try {
    const before = shownOpen();
    ({ vehicles: state.vehicles, feedTime: state.vehiclesFeedTime } = await loadVehicles());
    received = Date.now() / 1000;
    state.keptOpen = state.vehicleId === null ? null : keptVehicle(state.vehicles, state.vehicleId, before);
    setNotice(VEHICLES_UNAVAILABLE, false);
  } catch (error) {
    console.error(error);
    // The last positions stay a while, aging; then they are wrong ones, so the vehicles go.
    if (!staysShown(received)) {
      state.vehicles = [];
      // The notice says why; an age would say there is data.
      state.vehiclesFeedTime = null;
      // A failed poll isn't the feed dropping the vehicle.
      state.keptOpen = null;
      setNotice(VEHICLES_UNAVAILABLE, true);
    }
  }
  state.vehiclesPolled = true;
  refreshVehicles();
  followVehicle();
  showVehiclesOnDiagram();
  showStopLive();
  showPlaceLive();
  showVehicleLive();
  showFeedAge(feedAge(state.vehiclesFeedTime, Date.now() / 1000));
}
