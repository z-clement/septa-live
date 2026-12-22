// The notices under the map: one for each kind of data that can't be fetched.

import { setText } from "../ui/dom.js";

const ROUTE_DATA_UNAVAILABLE = "Route data is unavailable right now.";
export const ROUTE_LINE_UNAVAILABLE = "This route's line is unavailable right now.";
export const DETOURS_MAY_BE_OLD = "Some detours may be out of date.";
export const VEHICLES_UNAVAILABLE = "Live vehicles are unavailable right now.";
const TIMES_UNAVAILABLE = "Live times are unavailable right now.";
const notices = new Set();

/** Show the notice `text`, or take it away. */
export function setNotice(text, shown) {
  if (shown) notices.add(text);
  else notices.delete(text);
  const notice = document.getElementById("notice");
  // Written only when it differs, since a screen reader may say it again each time.
  setText(notice, [...notices].join("\n"));
  notice.hidden = notices.size === 0;
}

/** A notice that several sources share, shown while any of them has failed. */
function sharedNotice(text) {
  const failed = new Set();
  return {
    set(source, on) {
      if (on) failed.add(source);
      else failed.delete(source);
      setNotice(text, failed.size > 0);
    },
    has: (source) => failed.has(source),
  };
}

const routeData = sharedNotice(ROUTE_DATA_UNAVAILABLE);

/** Note whether one of phldetours.fyi's files for the whole map failed to load: "routes", "detours" or "network". */
export const setRouteDataFailed = routeData.set;

const times = sharedNotice(TIMES_UNAVAILABLE);

/** Note whether `source`'s live times failed: "route" (a route's trips), "stop" (a stop's arrivals), "place" (a place's stops'), "nearby" (the stops near the rider's), "saved" (the saved stops'), "vehicle" (a vehicle's trips). */
export const setTimesFailed = times.set;

/** Whether `source`'s times last failed to fetch. */
export const timesFailedFor = times.has;
