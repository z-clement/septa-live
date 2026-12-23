// A place's panel: the stops that its search names, each with its routes and
// times (docs/design.md, "Search").

import { element, focusWithin, refocus, setText } from "./dom.js";
import { backButton, closeButton, panelRow, stopKey } from "./panel.js";
import { liftFromPeek } from "./sheet.js";
import { nameView } from "./title.js";

/** One of a place's stops: its sign (key, name, distance), which opens its panel, then its rows. */
function placeStop({ stop_id, letter, name, distance, rows, note }) {
  const stop = element("div", "place-stop");
  stop.dataset.stop = stop_id;
  const sign = element("button", "panel-sign place-sign");
  sign.type = "button";
  sign.append(stopKey(letter), element("span", name === null ? "panel-name unnamed" : "panel-name", name ?? "Unnamed stop"));
  if (distance !== null) sign.append(element("span", "place-distance", distance));
  stop.append(sign);
  if (note !== null) stop.append(element("p", "direction-empty", note));
  if (rows !== null) {
    const list = element("ul", "panel-rows");
    list.append(...rows.map((row) => panelRow(row, true)));
    stop.append(list);
  }
  return stop;
}

/**
 * Show a place's stops in the sheet, or hide them. The facts, which hold
 * the data's age, are written in place each second; the rest is rebuilt
 * only when it changes, as showStopPanel()'s is.
 *
 * @param view `{title, facts, stops, note}`: the place's name (null when
 *   unknown), a line under it or null, and `stops` as `[{stop_id, letter,
 *   name, distance, rows, note}]` (`rows` as showStopPanel()'s, or null
 *   while they load; `note` text or null), or null while they load; `note`
 *   text in place of the stops, or null. Or null to hide the panel.
 */
export function showPlacePanel(view) {
  const panel = document.getElementById("place-panel");
  nameView("place", view?.title ?? null);
  document.body.classList.toggle("has-place", view !== null);
  panel.hidden = view === null;
  const hasFacts = view !== null && view.facts !== null;
  const key = JSON.stringify(view === null ? null : { ...view, facts: hasFacts });
  if (panel.dataset.shown !== key) {
    const opening = panel.dataset.shown === undefined || panel.dataset.shown === "null";
    panel.dataset.shown = key;
    const kept = focusWithin(panel);
    panel.replaceChildren();
    if (view === null) return;
    const head = element("div", "panel-head");
    head.append(backButton(), element("h2", view.title === null ? "place-title unnamed" : "place-title", view.title ?? "Stops here"), closeButton());
    panel.append(head);
    if (hasFacts) {
      const facts = element("div", "panel-facts");
      facts.append(element("p", "panel-age"));
      panel.append(facts);
    }
    if (view.note !== null) panel.append(element("p", "direction-empty", view.note));
    if (view.stops !== null) panel.append(...view.stops.map(placeStop));
    refocus(panel, kept);
    if (opening) {
      document.getElementById("sheet-body").scrollTop = 0;
      liftFromPeek();
    }
  }
  if (hasFacts) setText(panel.querySelector(".panel-age"), view.facts);
}

/**
 * Make the place panel's × and back chevron work, and a stop in it open
 * (or its time with a dot follow its vehicle).
 *
 * @param onClose called when the × is picked.
 * @param onPlaceBack called when the back chevron is picked.
 * @param onNearbyFollow called with a `stop_id` and a `vehicle_id` when a time with a dot is picked.
 * @param onStop called with a `stop_id` when a stop is picked.
 */
export function setUpPlacePanel({ onClose, onPlaceBack, onNearbyFollow, onStop }) {
  // A place's stop opens wherever it is tapped but a time with a dot.
  document.getElementById("place-panel").addEventListener("click", (e) => {
    if (e.target.closest(".panel-close") !== null) {
      onClose();
      return;
    }
    if (e.target.closest(".panel-back") !== null) {
      onPlaceBack();
      return;
    }
    const stop = e.target.closest("[data-stop]");
    if (stop === null) return;
    const time = e.target.closest("[data-vehicle]");
    if (time !== null) onNearbyFollow(stop.dataset.stop, time.dataset.vehicle);
    else onStop(stop.dataset.stop);
  });
}
