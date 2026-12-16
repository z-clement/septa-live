// The notices under the map: one for each kind of data that can't be fetched.

export const ROUTE_DATA_UNAVAILABLE = "Route data is unavailable right now.";
export const ROUTE_LINE_UNAVAILABLE = "This route's line is unavailable right now.";
export const VEHICLES_UNAVAILABLE = "Live vehicles are unavailable right now.";
const TIMES_UNAVAILABLE = "Live times are unavailable right now.";
const notices = new Set();

/** Show the notice `text`, or take it away. */
export function setNotice(text, shown) {
  if (shown) notices.add(text);
  else notices.delete(text);
  const notice = document.getElementById("notice");
  notice.textContent = [...notices].join("\n");
  notice.hidden = notices.size === 0;
}

/** What failed to fetch live times: "route" (a route's trips), "stop" (a stop's arrivals), "place" (a place's stops'), "nearby" (the stops near the rider's), "vehicle" (a vehicle's trips). */
const timesFailed = new Set();

/** Note whether `source`'s times failed; the notice shows while any has. */
export function setTimesFailed(source, failed) {
  if (failed) timesFailed.add(source);
  else timesFailed.delete(source);
  setNotice(TIMES_UNAVAILABLE, timesFailed.size > 0);
}

/** Whether `source`'s times last failed to fetch. */
export const timesFailedFor = (source) => timesFailed.has(source);
