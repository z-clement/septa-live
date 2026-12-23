// The open views' names: in the page's title, by which a tab, the browser's
// history and a bookmark tell them apart, and beside each back chevron
// (docs/design.md, "A view's head", "Words").

/** The views that have a name, each before those it can lie over. */
const VIEWS = ["detour", "vehicle", "stop", "place", "route", "detours"];

/** Each open view's name, or null while it isn't known. */
const names = new Map();
/** What each view was opened from: a name, or null when it wasn't known. */
const openedFrom = new Map();
/** What the rider sees with no view open. */
let overview = "Overview";

/** The name of the first of `views` that is open; the overview's with none. */
function firstOpen(views) {
  const open = views.find((view) => names.has(view));
  return open === undefined ? overview : names.get(open);
}

/**
 * Take a view's name into the title, which gives the topmost open view's.
 *
 * @param view one of VIEWS.
 * @param open whether it is open.
 * @param name what it shows, or null when that isn't known.
 */
export function nameView(view, open, name) {
  if (open) names.set(view, name);
  else names.delete(view);
  const top = VIEWS.map((v) => names.get(v) ?? null).find((n) => n !== null);
  const title = top === undefined ? "Curbside" : `${top} · Curbside`;
  if (document.title !== title) document.title = title;
}

/** Take the overview's name, for the chevron that returns to it. */
export const nameOverview = (name) => {
  overview = name;
};

/** Keep what is on top as what `view` is opened from; called before it opens. */
export const openFromTop = (view) => {
  openedFrom.set(view, firstOpen(VIEWS));
};

/** Keep the vehicle as opened from the stop now put under it, and that stop as opened from where the vehicle was. */
export function putStopUnderVehicle() {
  if (openedFrom.has("vehicle")) openedFrom.set("stop", openedFrom.get("vehicle"));
  openedFrom.delete("vehicle");
}

/**
 * The name of what `view`'s back chevron returns to, or null when it isn't known.
 *
 * @param pushed whether the chevron goes back in history, to where the view was opened; else it uncovers the view under it.
 */
export function backName(view, pushed) {
  if (pushed && openedFrom.has(view)) return openedFrom.get(view);
  return firstOpen(VIEWS.slice(VIEWS.indexOf(view) + 1));
}
