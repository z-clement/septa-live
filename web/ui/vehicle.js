// The vehicle panel: the vehicle's sign, its rider's stop pinned, and the
// stops of its trip (docs/design.md, "The vehicle panel").

import { noticeSection } from "./detour.js";
import { paintCanvas } from "./draw.js";
import { directionLabel, element, focusWithin, refocus, setText, svg } from "./dom.js";
import { paintBadge, paintRoute } from "./routes.js";
import { panelHead, stopKey } from "./panel.js";
import { liftFromPeek } from "./sheet.js";
import { nameView } from "./title.js";

/** What the page's title calls the vehicle: its route and where it is going, as far as they are known, or its mode and number. */
function vehicleName({ sign, fleet }) {
  const badge = sign?.badge ?? null;
  if (badge === null) return fleet;
  const { destination = null, name = null } = sign.direction ?? {};
  const way = destination === null ? name : `to ${destination}`;
  return way === null ? `Route ${badge.label}` : `Route ${badge.label} ${way}`;
}

/** Whether the sign gives the vehicle's mode and number, for want of a trip to name. */
const showsNumber = ({ sign }) => sign === null || sign.tripless;

/** The words on the vehicle's sign, `quiet` when they stand in for a direction that isn't known. */
function signWords(view) {
  if (showsNumber(view)) return { name: view.fleet };
  const { badge, direction } = view.sign;
  if (direction !== null) return { name: directionLabel(direction).title };
  return { name: badge === null ? "No route listed" : "Direction unavailable right now", quiet: true };
}

/** The vehicle panel's head: its sign in the route's colour, led by its capsule, with its facts, which stay over the diagram as it scrolls, and the rider's stop when the diagram doesn't list it. */
function vehicleHead(view) {
  const { back, sign, pinned } = view;
  const mark = element("span", "vehicle-mark", sign?.badge?.label);
  const head = panelHead(back, { kind: "route", badge: sign?.badge ?? null, mark, ...signWords(view) });
  head.classList.add("vehicle-head");
  const facts = element("div", "panel-facts vehicle-facts");
  const direction = sign?.direction ?? null;
  const under = sign?.tripless ? "No trip listed" : direction === null ? null : directionLabel(direction).under;
  if (under !== null) {
    const way = element("p", "vehicle-way");
    if (direction !== null && direction.compass !== null) {
      const arrow = element("span", "compass");
      arrow.setAttribute("aria-hidden", "true");
      arrow.dataset.compass = direction.compass;
      way.append(arrow);
    }
    way.append(under);
    facts.append(way);
  }
  facts.append(element("p", "panel-age"));
  head.append(facts);
  if (pinned !== null) head.append(tripPin(pinned));
  return head;
}

/** A stop on the vehicle's trip, with this vehicle's time there; its name a button when a tap can make it the rider's stop, and on the rider's, which scrolls to its place. */
function tripStop(row, extra) {
  const classes = ["stop", ...extra];
  if (row.name === null) classes.push("unnamed");
  if (row.skipped) classes.push("bypassed");
  if (row.rider) classes.push("rider");
  if (row.after) classes.push("after");
  const item = element("li", classes.join(" "));
  if (row.rider) item.append(stopKey());
  const picks = row.choosable || row.rider;
  const name = element(picks ? "button" : "span", "stop-name", row.name ?? "Unnamed stop");
  if (picks) {
    name.type = "button";
    // Names the stop, so a rebuild gives the focus back to the same stop's button, not to whichever now stands at its index.
    name.dataset.stop = row.stop_id;
  }
  item.append(name);
  const cell = element("span", row.label.quiet ? "stop-time quiet" : "stop-time");
  cell.append(element("span", "time-value", row.label.value));
  if (row.label.unit !== null) cell.append(element("span", "time-unit", row.label.unit));
  item.append(cell);
  return item;
}

/** The rider's stop under the sign, for want of its row in the diagram. */
function tripPin({ name, label, passed }) {
  const classes = ["trip-pin"];
  if (name === null) classes.push("unnamed");
  if (passed) classes.push("passed");
  const pin = element("div", classes.join(" "));
  pin.append(stopKey(), element("span", "stop-name", name ?? "Unnamed stop"));
  const cell = element("span", label.quiet ? "stop-time quiet" : "stop-time");
  cell.append(element("span", "time-value", label.value));
  if (label.unit !== null) cell.append(element("span", "time-unit", label.unit));
  pin.append(cell);
  return pin;
}

/**
 * Scroll the vehicle panel's diagram to the rider's stop, at the sheet's
 * foot: the stops before it are the ones to see. Its own row is always in
 * view, stuck to the sheet's edge, so the one before it leads there.
 */
function scrollToRider() {
  document.querySelector("#vehicle-panel .stop.rider").previousElementSibling.scrollIntoView({ block: "end", behavior: "smooth" });
}

/** Mark the rider's stop while its row is away from its place in the list, so the line doesn't join it to a stop that isn't next to it. */
function markApart() {
  const row = document.querySelector("#vehicle-panel .stop.rider");
  if (row === null) return;
  const gap = row.getBoundingClientRect().top - row.previousElementSibling.getBoundingClientRect().bottom;
  row.classList.toggle("apart", Math.abs(gap) >= 1);
}

/** The turn row before the next trip: its badge when the route changes, "Then to" its destination, its direction and when it leaves. */
function turnRow({ badge, direction, leaves }, after) {
  const item = element("li", after ? "trip-turn after" : "trip-turn");
  const mark = element("span", "turn-mark");
  mark.setAttribute("aria-hidden", "true");
  mark.append(svg("0 0 12 12", ["M3.5 10V5.5a2.5 2.5 0 0 1 5 0V8", "M6.5 6.5L8.5 8.5L10.5 6.5"]));
  const text = element("span", "direction-text");
  const title = element("span", "turn-title");
  if (badge !== null) {
    const plate = element("span");
    paintBadge(plate, { ...badge, faded: false });
    title.append(plate);
  }
  const { title: words } = direction === null ? { title: null } : directionLabel(direction);
  title.append(document.createTextNode(words === null ? "Then on its next trip" : `Then ${words.charAt(0).toLowerCase()}${words.slice(1)}`));
  text.append(title);
  const parts = [];
  if (direction?.destination !== null && direction?.name) parts.push(direction.name);
  if (leaves !== null) parts.push(`leaves ${leaves.name ?? "its first stop"}${leaves.clock === null ? "" : ` at ${leaves.clock}`}`);
  if (parts.length > 0) {
    const line = element("span", "row-under");
    const arrow = element("span", "compass");
    arrow.setAttribute("aria-hidden", "true");
    if (direction?.compass) arrow.dataset.compass = direction.compass;
    line.append(arrow, document.createTextNode(parts.join(" · ")));
    text.append(line);
  }
  item.append(mark, text);
  return item;
}

/** A stop behind the vehicle: faded, with no time, since the feed doesn't say when the vehicle passed. */
function earlierStop({ name }) {
  const item = element("li", name === null ? "stop earlier unnamed" : "stop earlier");
  item.append(element("span", "stop-name", name ?? "Unnamed stop"));
  return item;
}

/**
 * The trip's stops ahead down a line, the vehicle at its top, then the
 * next trip's after its turn row; above the vehicle, a row that unfolds
 * the stops behind it.
 */
function tripDiagram({ earlier, earlierOpen, rows, next, later }, capsule) {
  const box = document.createDocumentFragment();
  const list = element("ol", "stops trip-stops");
  list.setAttribute("aria-label", earlierOpen && earlier?.length > 0 ? "Trip's stops" : "Stops ahead");
  if (earlier !== null && earlier.length > 0) {
    const toggle = element("button", "trip-earlier");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", String(earlierOpen));
    const chevron = element("span", "trip-earlier-chevron");
    chevron.setAttribute("aria-hidden", "true");
    toggle.append(chevron, element("span", null, `Earlier stops (${earlier.length})`));
    box.append(toggle);
    if (earlierOpen) list.append(...earlier.map(earlierStop));
  }
  const top = element("li", earlierOpen && earlier?.length > 0 ? "trip-vehicle from-earlier" : "trip-vehicle");
  top.setAttribute("aria-hidden", "true");
  if (capsule !== null) {
    const ratio = window.devicePixelRatio || 1;
    top.append(paintCanvas(capsule, ratio));
  }
  list.append(top);
  rows.forEach((row, i) => list.append(tripStop(row, next !== null && i === rows.length - 1 ? ["trip-end"] : [])));
  if (next !== null) {
    list.append(turnRow(next.turn, rows.some((r) => r.rider || r.after)));
    next.rows.forEach((row, i) => {
      const item = tripStop(row, i === 0 ? ["next-trip", "trip-start"] : ["next-trip"]);
      paintRoute(item, next.color);
      list.append(item);
    });
  }
  box.append(list);
  if (later) box.append(element("p", "trip-later", "Later stops: no live times yet"));
  return box;
}

/**
 * Show the vehicle panel in the sheet, in place of what it holds, or hide
 * it. The position's age is written in place each second; the rest is
 * rebuilt only when it changes.
 *
 * @param view `{back, sign, fleet, age, capsule, pinned, notices, open,
 *   diagram, note}`: `back` backName()'s; `sign`
 *   vehicleSign()'s `{badge, direction}` with `tripless`, whether the
 *   vehicle lists no trip, or null while unknown; the
 *   vehicle's mode and number; the position's age (positionLabel()'s
 *   text), or null; capsuleSpec()'s look for the top of the diagram, or
 *   null; `pinned` the rider's stop when the diagram doesn't list it, as
 *   `{name, label, passed}` (riderPin()'s, with tripStopLabel()'s
 *   `label`), or null; `notices`
 *   detourNotice()'s views above the diagram, and `open` the keys of
 *   those unfolded; `diagram`
 *   vehicleDiagram()'s `{earlier, rows, next, later}` with `earlierOpen`,
 *   whether the earlier stops are unfolded, each row
 *   with tripStopLabel()'s `label`, each of `rows` with
 *   choosableRows()'s `choosable`, and `next` as `{color, turn, rows}`
 *   (the next route's colour, or null; `turn.leaves` with `clock`, its
 *   time as clockTime() reads it, or null), or null while it loads;
 *   `note` text in place of the diagram, or null. Or null to hide the
 *   panel.
 */
export function showVehiclePanel(view) {
  const panel = document.getElementById("vehicle-panel");
  nameView("vehicle", view !== null, view === null ? null : vehicleName(view));
  document.body.classList.toggle("has-vehicle", view !== null);
  panel.hidden = view === null;
  const key = JSON.stringify(view === null ? null : { ...view, age: undefined, ratio: window.devicePixelRatio || 1 });
  if (panel.dataset.shown !== key) {
    const opening = panel.dataset.shown === undefined || panel.dataset.shown === "null";
    panel.dataset.shown = key;
    const kept = focusWithin(panel);
    panel.replaceChildren();
    if (view === null) {
      panel.dataset.unfolded = "false";
      return;
    }
    paintRoute(panel, view.sign?.badge?.color ?? null);
    panel.append(vehicleHead(view));
    if (view.note !== null) panel.append(element("p", "direction-empty", view.note));
    if (view.notices.length > 0) panel.append(noticeSection(view.notices, view.open));
    if (view.diagram !== null) panel.append(tripDiagram(view.diagram, view.capsule));
    refocus(panel, kept);
    // A vehicle opens at its place on the diagram, the head of the panel.
    if (opening) {
      document.getElementById("sheet-body").scrollTop = 0;
      liftFromPeek();
    }
    // Unfolded, the vehicle stays in sight with the stops it passed last just above it, rather than pushed down past them all.
    const unfolded = view.diagram?.earlierOpen === true && view.diagram.earlier?.length > 0;
    if (unfolded && panel.dataset.unfolded !== "true") panel.querySelector(".trip-vehicle")?.scrollIntoView({ block: "center" });
    // Folded again, the row that folded them stays in sight.
    if (!unfolded && panel.dataset.unfolded === "true") panel.querySelector(".trip-earlier")?.scrollIntoView({ block: "center" });
    panel.dataset.unfolded = String(unfolded);
  }
  if (view === null) return;
  const fleet = showsNumber(view) ? null : view.fleet;
  setText(panel.querySelector(".panel-age"), [fleet, view.age].filter((x) => x !== null).join(" · "));
  // The rider's stop, once scrolled past, stands under the head, whose lines can wrap.
  panel.style.setProperty("--head", `${panel.querySelector(".vehicle-head").offsetHeight}px`);
  markApart();
}

/**
 * Make the vehicle panel's × and back chevron work, the rider's stop
 * scroll the diagram to its place, and another stop's name make it the
 * rider's stop.
 *
 * @param onClose called when the × is picked.
 * @param onVehicleBack called when the back chevron is picked.
 * @param onStopPick called with a `stop_id` when a stop's name is picked.
 * @param onEarlier called when the row folding the earlier stops is picked.
 * @param onNotice called with a notice's key when its head is picked.
 */
export function setUpVehiclePanel({ onClose, onVehicleBack, onStopPick, onEarlier, onNotice }) {
  const panel = document.getElementById("vehicle-panel");
  const body = document.getElementById("sheet-body");
  body.addEventListener("scroll", markApart, { passive: true });
  new ResizeObserver(markApart).observe(body);
  panel.addEventListener("click", (e) => {
    if (e.target.closest(".panel-close") !== null) onClose();
    else if (e.target.closest(".panel-back") !== null) onVehicleBack();
    else if (e.target.closest(".trip-earlier") !== null) onEarlier();
    else if (e.target.closest("[data-notice]") !== null) onNotice(e.target.closest("[data-notice]").dataset.notice);
    else if (e.target.closest(".stop.rider") !== null) scrollToRider();
    else {
      const name = e.target.closest("button.stop-name");
      if (name !== null) onStopPick(name.dataset.stop);
    }
  });
}
