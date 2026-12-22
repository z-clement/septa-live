// The saved stops and routes at the head of the opening sheet, as plates
// (docs/design.md, "Saved stops and routes").

import { element, focusWithin, refocus } from "./dom.js";
import { plateButton } from "./plate.js";
import { badgeButton, paintBadge } from "./routes.js";
import { starIcon } from "./star.js";

const GONE = "No longer in SEPTA's data";

/** The star on a square of the accent, as a plate's mark. */
function savedMark() {
  const mark = element("span", "plate-mark saved-mark");
  mark.setAttribute("aria-hidden", "true");
  mark.append(starIcon());
  return mark;
}

/** Badges and what they share: a time, with a dot when its vehicle is on the map, or why there is none. */
function savedChip({ badges, time, reason, detour }) {
  const chip = element("span", "saved-chip");
  for (const b of badges) {
    const badge = element("span");
    paintBadge(badge, { ...b, faded: false });
    chip.append(badge);
  }
  if (detour) {
    const diamond = element("span", "detour-diamond");
    diamond.setAttribute("role", "img");
    diamond.setAttribute("aria-label", "Detour");
    chip.append(diamond);
  }
  if (time !== null) {
    if (badges[0].color !== null) chip.style.setProperty("--route", badges[0].color);
    if (time.dot) {
      const dot = element("span", "time-dot");
      dot.setAttribute("aria-hidden", "true");
      chip.append(dot);
    }
    chip.append(element("span", time.scheduled ? "time-value scheduled" : "time-value", time.value));
    if (time.unit !== null) chip.append(element("span", "time-unit", time.unit));
  } else if (reason !== null) {
    chip.append(element("span", "saved-reason", reason));
  }
  return chip;
}

/** A saved stop's plate, which opens its panel. */
function stopPlate({ id, name, way, chips, more, note }) {
  const under = element("span", "saved-times");
  if (note !== null) under.append(element("span", "saved-note", note));
  under.append(...chips.map(savedChip));
  if (more > 0) under.append(element("span", "saved-extra", `+${more}`));
  const plate = plateButton({ mark: savedMark(), title: name, under, count: way });
  plate.classList.add("plate", "saved-stop");
  plate.dataset.stop = id;
  return plate;
}

/** A saved stop or route SEPTA's data no longer has: its saved name, and a button that takes it out. */
function gonePlate({ kind, id, name }) {
  const plate = element("div", "plate saved-gone");
  const text = element("span", "plate-text");
  text.append(element("span", "plate-title", name), element("span", "plate-under", GONE));
  const remove = element("button", "saved-remove", "Remove");
  remove.type = "button";
  remove.dataset.kind = kind;
  remove.dataset.id = id;
  remove.setAttribute("aria-label", `Remove ${name}`);
  plate.append(savedMark(), text, remove);
  return plate;
}

/** The row that shows the saved stops past the first few, or folds them again. */
function foldRow({ open, count }) {
  const row = element("button", "saved-fold");
  row.type = "button";
  row.setAttribute("aria-expanded", String(open));
  const chevron = element("span", "plate-chevron");
  chevron.setAttribute("aria-hidden", "true");
  row.append(element("span", null, open ? "Show fewer" : `${count} more saved ${count === 1 ? "stop" : "stops"}`), chevron);
  return row;
}

/** The saved routes' badges on one plate, each opening its route. */
function routesPlate(badges) {
  const plate = element("div", "plate saved-routes");
  const list = element("div", "badges");
  list.setAttribute("role", "group");
  list.setAttribute("aria-label", "Saved routes");
  list.append(...badges.map(badgeButton));
  plate.append(savedMark(), list);
  return plate;
}

/**
 * Show what is saved, or nothing. The same view as the one shown changes nothing.
 *
 * @param view `{stops, fold, routes, gone}`, or null when nothing is saved.
 *   `stops` as `[{id, name, gone, way, chips, more, note}]`:
 *   savedStopTimes()'s, and `note` text in place of the times, or null.
 *   `fold` `{open, count}`, `count` how many stops it hides or would, or
 *   null when all fit. `routes` and `gone` as savedRoutes()'s.
 */
export function showSavedPlates(view) {
  const section = document.getElementById("saved");
  section.hidden = view === null;
  const shown = JSON.stringify(view);
  if (section.dataset.shown === shown) return;
  section.dataset.shown = shown;
  const kept = focusWithin(section);
  section.replaceChildren();
  if (view === null) return;
  section.append(...view.stops.map((stop) => (stop.gone ? gonePlate({ kind: "stops", id: stop.id, name: stop.name }) : stopPlate(stop))));
  if (view.fold !== null) section.append(foldRow(view.fold));
  if (view.routes.length > 0) section.append(routesPlate(view.routes));
  section.append(...view.gone.map(({ id, name }) => gonePlate({ kind: "routes", id, name: name === null ? "Unnamed route" : `Route ${name}` })));
  refocus(section, kept);
}

/**
 * Make a saved stop's plate and a saved route's badge open it, the fold row fold, and a gone one's button take it out.
 *
 * @param onStop called with a `stop_id`.
 * @param onRoute called with a route key.
 * @param onFold called when the fold row is picked.
 * @param onRemove called with "stops" or "routes", and the id of the one to take out.
 */
export function setUpSavedPlates({ onStop, onRoute, onFold, onRemove }) {
  document.getElementById("saved").addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (button === null) return;
    if (button.classList.contains("saved-fold")) onFold();
    else if (button.classList.contains("saved-remove")) onRemove(button.dataset.kind, button.dataset.id);
    else if (button.dataset.stop !== undefined) onStop(button.dataset.stop);
    else onRoute(button.dataset.route);
  });
}
