// What changes with the feed and the clock: the vehicles polled, and the open
// views redrawn every second.

import { keptVehicle } from "../lib/vehicle.js";
import { loadVehicles } from "./data.js";
import { showNearbyLive } from "./nearby.js";
import { VEHICLES_UNAVAILABLE, setNotice } from "./notices.js";
import { showPlaceLive } from "./place.js";
import { showTimes, showVehiclesOnDiagram } from "./route.js";
import { state } from "./state.js";
import { showStopLive } from "./stop.js";
import { refreshVehicles } from "./style.js";
import { followVehicle, showVehicleLive, shownOpen } from "./vehicle.js";

/** The direction on view's times and vehicles, and the panels', after their data changes or a second passes. */
export function showLive() {
  showTimes();
  showVehiclesOnDiagram();
  showStopLive();
  showPlaceLive();
  showVehicleLive();
  showNearbyLive();
}

/** Fetch the vehicles from the Worker, then draw them and every view that shows them. */
export async function poll() {
  try {
    const before = shownOpen();
    state.vehicles = await loadVehicles();
    state.keptOpen = state.vehicleId === null ? null : keptVehicle(state.vehicles, state.vehicleId, before);
    setNotice(VEHICLES_UNAVAILABLE, false);
  } catch (error) {
    // An old position is a wrong one, so the vehicles go rather than stay put.
    console.error(error);
    state.vehicles = [];
    // A failed poll isn't the feed dropping the vehicle.
    state.keptOpen = null;
    setNotice(VEHICLES_UNAVAILABLE, true);
  }
  state.vehiclesPolled = true;
  refreshVehicles();
  followVehicle();
  showVehiclesOnDiagram();
  showStopLive();
  showPlaceLive();
  showVehicleLive();
}
