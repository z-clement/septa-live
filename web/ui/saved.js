// The saved stops and routes at the head of the opening sheet
// (docs/design.md, "Saved stops and routes").

import { element, focusWithin, refocus } from "./dom.js";
import { stopKey } from "./panel.js";
import { badgeButton, columnBadge, paintRoute } from "./routes.js";

const GONE = "No longer in SEPTA's data";

/** A saved stop's or route's sign: a stop's key, its name and, when known, the way its routes run. */
function savedSign(name, way, keyed) {
  const sign = element("span", "saved-sign");
  if (keyed) sign.append(stopKey());
  sign.append(element("span", "saved-name", name));
  if (way !== null) sign.append(element("span", "saved-way", way));
  return sign;
}

/** A route at a saved stop, or several with one reason between them: a time has a dot when its vehicle is on the map. */
function savedRoute({ badges, destination, time, reason, detour }) {
  const row = element("span", "saved-route");
  row.append(...badges.map(columnBadge), element("span", "saved-destination", destination ?? ""));
  if (detour) {
    const diamond = element("span", "detour-diamond");
    diamond.setAttribute("role", "img");
    diamond.setAttribute("aria-label", "Detour");
    row.append(diamond);
  }
  if (time !== null) {
    paintRoute(row, badges[0].color);
    const next = element("span", time.scheduled ? "row-next scheduled" : "row-next");
    if (time.dot) {
      const dot = element("span", "time-dot");
      dot.setAttribute("aria-hidden", "true");
      next.append(dot);
    }
    next.append(element("span", "time-value", time.value));
    if (time.unit !== null) next.append(element("span", "time-unit", time.unit));
    row.append(next);
  } else if (reason !== null) {
    row.append(element("span", "saved-reason", reason));
  }
  return row;
}

/** A saved stop: its sign over its routes' next times, the whole of it a button that opens the stop's panel. */
function savedStop({ id, name, way, routes, more, note }) {
  const stop = element("button", "saved-stop");
  stop.type = "button";
  stop.dataset.stop = id;
  const list = element("span", "saved-times");
  if (note !== null) list.append(element("span", "saved-note", note));
  list.append(...routes.map(savedRoute));
  if (more > 0) list.append(element("span", "saved-more", `${more} more ${more === 1 ? "route" : "routes"}`));
  stop.append(savedSign(name, way, true), list);
  return stop;
}

/** A saved stop or route SEPTA's data no longer has: its saved name, and a button that takes it out. */
function goneSaved({ kind, id, name }) {
  const gone = element("div", "saved-gone");
  const line = element("div", "saved-gone-line");
  const remove = element("button", "saved-remove", "Remove");
  remove.type = "button";
  remove.dataset.kind = kind;
  remove.dataset.id = id;
  remove.setAttribute("aria-label", `Remove ${name}`);
  line.append(element("span", null, GONE), remove);
  gone.append(savedSign(name, null, kind === "stops"), line);
  return gone;
}

/** The row that shows the saved stops past the first few, or folds them again. */
function foldRow({ open, count }) {
  const row = element("button", "saved-fold");
  row.type = "button";
  row.setAttribute("aria-expanded", String(open));
  const chevron = element("span", "opener-chevron");
  chevron.setAttribute("aria-hidden", "true");
  row.append(element("span", null, open ? "Show fewer" : `${count} more saved ${count === 1 ? "stop" : "stops"}`), chevron);
  return row;
}

/** The saved routes' badges under their own label, each opening its route. */
function routesGroup(badges) {
  const group = element("div", "saved-routes");
  const label = element("h2", "section-label", "Saved routes");
  label.id = "saved-routes-label";
  const list = element("div", "badges");
  list.setAttribute("role", "group");
  list.setAttribute("aria-labelledby", label.id);
  list.append(...badges.map(badgeButton));
  group.append(label, list);
  return group;
}

/**
 * Show what is saved, or nothing. The same view as the one shown changes nothing.
 *
 * @param view `{stops, fold, routes, gone}`, or null when nothing is saved.
 *   `stops` as `[{id, name, gone, way, routes, more, note}]`:
 *   savedStopTimes()'s, and `note` text in place of the times, or null.
 *   `fold` `{open, count}`, `count` how many stops it hides or would, or
 *   null when all fit. `routes` and `gone` as savedRoutes()'s.
 */
export function showSavedItems(view) {
  const section = document.getElementById("saved");
  section.hidden = view === null;
  const shown = JSON.stringify(view);
  if (section.dataset.shown === shown) return;
  section.dataset.shown = shown;
  const kept = focusWithin(section);
  section.replaceChildren();
  if (view === null) return;
  section.append(...view.stops.map((stop) => (stop.gone ? goneSaved({ kind: "stops", id: stop.id, name: stop.name }) : savedStop(stop))));
  if (view.fold !== null) section.append(foldRow(view.fold));
  if (view.routes.length > 0) section.append(routesGroup(view.routes));
  section.append(...view.gone.map(({ id, name }) => goneSaved({ kind: "routes", id, name: name === null ? "Unnamed route" : `Route ${name}` })));
  refocus(section, kept);
}

/**
 * Make a saved stop and a saved route's badge open it, the fold row fold, and a gone one's button take it out.
 *
 * @param onStop called with a `stop_id`.
 * @param onRoute called with a route key.
 * @param onFold called when the fold row is picked.
 * @param onRemove called with "stops" or "routes", and the id of the one to take out.
 */
export function setUpSavedItems({ onStop, onRoute, onFold, onRemove }) {
  document.getElementById("saved").addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (button === null) return;
    if (button.classList.contains("saved-fold")) onFold();
    else if (button.classList.contains("saved-remove")) onRemove(button.dataset.kind, button.dataset.id);
    else if (button.dataset.stop !== undefined) onStop(button.dataset.stop);
    else onRoute(button.dataset.route);
  });
}
