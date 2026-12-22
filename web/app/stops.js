// The bus stops, loaded the first time a view needs them: 2.7 MB, which the
// overview doesn't.

import { files, loadStops } from "./data.js";
import { fixFailed, showFix } from "./nearby.js";
import { showListedPlace, showPlaceLive } from "./place.js";
import { showPlaces } from "./search.js";
import { state } from "./state.js";
import { refreshArrivals, showListedStop, showStopLive, stopKeys } from "./stop.js";
import { showVehicleLive } from "./vehicle.js";

/** What to call once the stops are in, or can't be read (onStops()). */
const listeners = [];

/** Have `run` called once the stops are in, and when they first can't be read. */
export const onStops = (run) => listeners.push(run);

/** Load the stops for a view the rider has opened, unless they are in or under way: at once, even if they have just failed. */
export function needStops() {
  if (state.stops !== null) return;
  files.hurry();
  askForStops();
}

/** Load the stops again if they failed, once their wait is over. */
export function retryStops() {
  if (state.stopsFailed) askForStops();
}

/** Load the stops, and draw every view that waits for them once they are in, or can't be read. */
function askForStops() {
  files.ask("stops.geojson", loadStops)?.then(
    (stops) => {
      state.stops = stops;
      state.stopsFailed = false;
      showListedStop();
      // The stop's arrivals were asked for before its routes could be named, so they came without their trips.
      if (stopKeys() !== null) refreshArrivals();
      showListedPlace();
      showVehicleLive();
      showPlaces();
      showFix();
      for (const run of listeners) run();
    },
    () => {
      fixFailed();
      // A failed retry changes nothing on view.
      if (state.stopsFailed) return;
      state.stopsFailed = true;
      showStopLive();
      showPlaceLive();
      showVehicleLive();
      showPlaces();
      for (const run of listeners) run();
    },
  );
}
