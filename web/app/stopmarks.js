// Loading the stops for the map to mark, once it is close enough in to show them.

import { STOP_MARKS_ZOOM } from "../lib/stopmarks.js";
import { map } from "./map.js";
import { needStops, onStops } from "./stops.js";
import { redraw } from "./style.js";

/** Ask for the stops the first time the map is at street scale, and draw them once they are in. */
export function setUpStopMarks() {
  let asked = false;
  const ask = () => {
    if (asked || map.getZoom() < STOP_MARKS_ZOOM) return;
    // Once: a failure is retried with the page's other data, not at every zoom.
    asked = true;
    needStops();
  };
  onStops(redraw);
  map.on("zoomend", ask);
  ask();
}
