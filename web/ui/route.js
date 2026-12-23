// A route's view: its head, the direction picker and switch, and the stop
// diagram with its detours, vehicles and times (docs/design.md, "A route's
// view").

import { paintCanvas } from "./draw.js";
import { detourNotice } from "./detour.js";
import { directionLabel, element, focusWithin, refocus, setText } from "./dom.js";
import { panelHead, stopKey } from "./panel.js";
import { paintRoute } from "./routes.js";
import { starButton } from "./star.js";
import { nameView } from "./title.js";

/** The route's number as its sign's mark: the largest that fits the badges' column, a long one's words stacked as columnBadge()'s are. */
function routeMark(label) {
  const [first, ...rest] = label.split(" ");
  const mark = element("span", label.length > 3 ? "route-mark long" : "route-mark", first);
  if (rest.length > 0) mark.append(element("span", "badge-under", rest.join(" ")));
  return mark;
}

/**
 * Show the head of the route on view, or hide the route's view for the
 * overview. The same head as the one shown changes nothing.
 *
 * @param route a `routeBadge` with `back` (backName()'s), `saved` (null for
 *   no star), `name` (its long name, or null) and `note` (why something the
 *   rider would look for is missing, or null), or null.
 */
export function showRoute(route) {
  nameView("route", route !== null, route === null ? null : `Route ${route.label}`);
  document.body.classList.toggle("has-route", route !== null);
  document.getElementById("route-panel").hidden = route === null;
  const head = document.getElementById("route-head");
  const key = JSON.stringify(route);
  if (head.dataset.shown === key) return;
  head.dataset.shown = key;
  const note = document.getElementById("route-note");
  note.hidden = route?.note == null;
  note.textContent = route?.note ?? "";
  const kept = focusWithin(head);
  // The age is showStopTimes()'s, which writes it each second.
  const age = head.querySelector(".panel-age")?.textContent ?? "";
  head.replaceChildren();
  if (route === null) return;
  const facts = element("div", "panel-facts");
  facts.append(element("p", "panel-age", age));
  head.append(
    panelHead(route.back, { kind: "route", badge: route, mark: routeMark(route.label), name: route.name ?? `Route ${route.label}`, star: starButton("Save this route", route.saved) }),
    facts,
  );
  refocus(head, kept);
}

/**
 * Make the buttons of the route's head work.
 *
 * @param onBack called when the back chevron is picked.
 * @param onClose called when the × is picked.
 * @param onSave called when the star is picked.
 */
export function setUpRouteHead({ onBack, onClose, onSave }) {
  document.getElementById("route-head").addEventListener("click", (e) => {
    if (e.target.closest(".panel-close") !== null) onClose();
    else if (e.target.closest(".panel-back") !== null) onBack();
    else if (e.target.closest(".star-button") !== null) onSave();
  });
}

/** A button naming a direction, with its compass arrow when its name gives one. */
function directionButton(direction, className) {
  const button = element("button", className);
  button.type = "button";
  button.dataset.direction = String(direction.direction_id);
  const arrow = element("span", "compass");
  arrow.setAttribute("aria-hidden", "true");
  if (direction.compass !== null) arrow.dataset.compass = direction.compass;
  const { title, under } = directionLabel(direction);
  const text = element("span", "direction-text");
  text.append(element("span", "direction-title", title));
  if (under !== null) text.append(element("span", "direction-under", under));
  button.append(arrow, text);
  return button;
}

function pickList(directions) {
  const label = element("h2", "section-label", "Pick a direction");
  label.id = "direction-label";
  if (directions.length === 0) return [label, element("p", "direction-empty", "SEPTA lists no directions for this route.")];
  const list = element("div", "direction-pick");
  list.setAttribute("role", "group");
  list.setAttribute("aria-labelledby", label.id);
  list.append(...directions.map((d) => directionButton(d, "direction-row")));
  return [label, list];
}

function directionSwitch(directions, onView) {
  const plates = element("div", "direction-switch");
  plates.setAttribute("role", "group");
  plates.setAttribute("aria-label", "Direction");
  for (const d of directions) {
    const plate = directionButton(d, "direction-plate");
    plate.setAttribute("aria-pressed", String(d === onView));
    plates.append(plate);
  }
  return plates;
}

/** The direction's stops down a line, the first listing of the stop `from` with its key, or why there are none to show. */
function stopDiagram(stops, from) {
  if (stops === null) return element("p", "direction-empty", "This direction's stops are unavailable right now.");
  if (stops.length === 0) return element("p", "direction-empty", "No stops listed for this direction.");
  const list = element("ol", "stops");
  list.setAttribute("aria-label", "Stops");
  const riderAt = stops.findIndex((stop) => stop.stop_id === from);
  for (const [i, stop] of stops.entries()) {
    const row = element("li", stop.name === null ? "stop unnamed" : "stop");
    row.dataset.stop = stop.stop_id;
    if (i === riderAt) {
      row.classList.add("rider");
      row.append(stopKey());
    }
    const name = element("button", "stop-name", stop.name ?? "Unnamed stop");
    name.type = "button";
    row.append(name, element("span", "stop-time"));
    list.append(row);
  }
  return list;
}

/** A piece of a detour's branch in a row: "leave" (from its middle down), "through" or "rejoin" (down to its middle). */
function branchPiece(row, piece) {
  const node = element("span", `branch ${piece}`);
  node.setAttribute("aria-hidden", "true");
  row.append(node);
}

/** The row naming a detour's streets, put where its branch leaves the line. */
function viaRow(label) {
  const row = element("li", "detour-via");
  const diamond = element("span", "detour-diamond");
  diamond.setAttribute("aria-hidden", "true");
  row.append(diamond, element("span", "detour-label", label));
  return row;
}

/**
 * Draw detours on the direction on view's diagram, replacing those drawn
 * before: each stretch's stops faded and hollow on a dashed line, a branch
 * beside it from the stop before to the stop after, and a row naming each
 * detour's streets where the branch leaves. Spans the same as those drawn
 * change nothing, so a check that finds no change leaves the list as it is.
 *
 * @param spans diagramSpans()'s `[{first, last, labels}]`, indices into the
 *   diagram's stops.
 */
export function showDetours(spans) {
  const list = document.querySelector("#direction .stops");
  if (list === null) return;
  const key = JSON.stringify(spans);
  if (list.dataset.detours === key) return;
  list.dataset.detours = key;
  list.querySelectorAll(".detour-via, .branch").forEach((node) => node.remove());
  const rows = [...list.querySelectorAll(".stop")];
  for (const row of rows) row.classList.remove("bypassed", "branch-leave", "branch-rejoin");
  for (const { first, last, labels } of spans) {
    const before = rows[first - 1];
    const after = rows[last + 1];
    const vias = labels.map(viaRow);
    rows[first].before(...vias);
    if (before !== undefined) {
      before.classList.add("branch-leave");
      branchPiece(before, "leave");
    }
    for (const row of [...vias, ...rows.slice(first, last + 1)]) branchPiece(row, "through");
    for (const row of rows.slice(first, last + 1)) row.classList.add("bypassed");
    if (after !== undefined) {
      after.classList.add("branch-rejoin");
      branchPiece(after, "rejoin");
    }
  }
}

/**
 * Where a placed vehicle's capsule goes: the row it is drawn in, at that
 * row's bottom edge (between it and the next stop) or its middle (on the
 * stop), and whether on the branch.
 */
function anchorOf(place, rows, spans) {
  if ("stop" in place) return { row: rows[place.stop], at: "middle", branch: false };
  if ("stretch" in place) return { row: rows[place.stretch], at: "bottom", branch: false };
  // On a branch, halfway along the stops it skips.
  const { first, last } = spans[place.branch];
  const count = last - first + 1;
  return { row: rows[first + Math.floor((count - 1) / 2)], at: count % 2 === 1 ? "middle" : "bottom", branch: true };
}

/**
 * Draw vehicles on the direction on view's diagram, replacing those drawn
 * before; the same vehicles in the same places change nothing. Vehicles
 * in one place sit side by side, the first centred on the line. Each is
 * a button that follows the vehicle.
 *
 * @param placed `[{place, vehicle_id, capsule}]`: stopPlace()'s or placeVehicle()'s place,
 *   the vehicle, and capsuleSpec()'s look.
 * @param spans the diagramSpans() the places were worked out with.
 */
export function showDiagramVehicles(placed, spans) {
  const list = document.querySelector("#direction .stops");
  if (list === null) return;
  const ratio = window.devicePixelRatio || 1;
  const key = JSON.stringify([placed, spans, ratio]);
  if (list.dataset.vehicles === key) return;
  list.dataset.vehicles = key;
  list.querySelectorAll(".diagram-vehicles").forEach((node) => node.remove());
  const rows = [...list.querySelectorAll(".stop")];
  const groups = new Map();
  for (const { place, vehicle_id, capsule } of placed) {
    const anchor = anchorOf(place, rows, spans);
    if (anchor.row === undefined) continue;
    const id = `${rows.indexOf(anchor.row)}|${anchor.at}|${anchor.branch}`;
    if (!groups.has(id)) {
      const group = element("span", `diagram-vehicles at-${anchor.at}${anchor.branch ? " on-branch" : ""}`);
      anchor.row.append(group);
      groups.set(id, group);
    }
    const button = element("button", "diagram-vehicle");
    button.type = "button";
    button.dataset.vehicle = vehicle_id;
    button.setAttribute("aria-label", `Follow vehicle ${vehicle_id}`);
    const canvas = paintCanvas(capsule, ratio);
    button.style.setProperty("--half", `${canvas.width / ratio / 2}px`);
    button.append(canvas);
    groups.get(id).append(button);
  }
}

/**
 * Show each listed stop's time, and the data's age under the route's sign, or clear them.
 *
 * @param labelFor called with a `stop_id`, returning stopLabel()'s
 *   `{value, unit, quiet, scheduled}`; or null to clear the times.
 * @param age ageLabel()'s text, or null to leave it out.
 */
export function showStopTimes(labelFor, age) {
  const ageNode = document.querySelector("#route-head .panel-age");
  if (ageNode !== null) setText(ageNode, age ?? "");
  for (const row of document.querySelectorAll("#direction .stop")) {
    const cell = row.querySelector(".stop-time");
    const label = labelFor === null ? null : labelFor(row.dataset.stop);
    cell.classList.toggle("quiet", label?.quiet ?? false);
    cell.classList.toggle("scheduled", label?.scheduled ?? false);
    const key = label === null ? "" : `${label.value}|${label.unit ?? ""}`;
    if (cell.dataset.shown === key) continue;
    cell.dataset.shown = key;
    cell.replaceChildren();
    if (label === null) continue;
    cell.append(element("span", "time-value", label.value));
    if (label.unit !== null) cell.append(element("span", "time-unit", label.unit));
  }
}

/** Scroll the diagram to the stop `id`, when it is listed; returns whether it is. */
export function scrollToStop(id) {
  const row = [...document.querySelectorAll("#direction .stop")].find((r) => r.dataset.stop === id);
  row?.scrollIntoView({ block: "center" });
  return row !== undefined;
}

/**
 * Show the route's directions under its head: the switch and the stops of
 * the one on view, else the directions to pick from; or hide them.
 *
 * @param view `{directions, onView, color, from}`: routeDirections()'s, the one
 *   directionOnView() gives (null to pick), the route's colour (null when it
 *   can't be read), and the `stop_id` the rider came from (null for none);
 *   or null to hide them.
 */
export function showDirections(view) {
  const section = document.getElementById("direction");
  section.replaceChildren();
  section.hidden = view === null;
  if (view === null) return;
  const { directions, onView, color, from } = view;
  paintRoute(section, color);
  if (onView === null) {
    section.append(...pickList(directions));
  } else {
    section.append(directionSwitch(directions, onView), stopDiagram(onView.stops, from));
  }
  // A new list opens at its head, not where the last one was scrolled to; under an open panel, the scroll is the panel's.
  if (section.checkVisibility()) document.getElementById("sheet-body").scrollTop = 0;
}

/**
 * Show the route's detour notices above its directions, or hide them; the
 * same notices, folded the same, change nothing.
 *
 * @param views detourNotice()'s views, or an empty list for none.
 * @param open the keys of the unfolded notices.
 */
export function showRouteDetours(views, open) {
  const section = document.getElementById("route-detours");
  const key = JSON.stringify([views, [...open]]);
  if (section.dataset.shown === key) return;
  section.dataset.shown = key;
  const kept = focusWithin(section);
  section.hidden = views.length === 0;
  section.replaceChildren(...views.map((view) => detourNotice(view, open.has(view.key))));
  refocus(section, kept);
}

/**
 * Make a notice fold or unfold, and its action show the detour on the diagram.
 *
 * @param onToggle called with a notice's key when its head is picked.
 * @param onShow called with a notice's key when its action is picked.
 */
export function setUpRouteDetours({ onToggle, onShow }) {
  document.getElementById("route-detours").addEventListener("click", (e) => {
    const head = e.target.closest("[data-notice]");
    if (head !== null) onToggle(head.dataset.notice);
    const action = e.target.closest("[data-notice-action]");
    if (action !== null) onShow(action.dataset.noticeAction);
  });
}

/**
 * Make a vehicle on the diagram be followed, a direction be picked, and a
 * stop's name open its panel.
 *
 * @param onFollow called with a `vehicle_id` when a vehicle on the diagram is picked.
 * @param onDirection called with a `direction_id` when a direction is picked.
 * @param onStop called with a `stop_id` when a stop on the diagram is picked.
 */
export function setUpDirections({ onFollow, onDirection, onStop }) {
  document.getElementById("direction").addEventListener("click", (e) => {
    const vehicle = e.target.closest("[data-vehicle]");
    if (vehicle !== null) {
      onFollow(vehicle.dataset.vehicle);
      return;
    }
    const button = e.target.closest("[data-direction]");
    if (button !== null) onDirection(Number(button.dataset.direction));
    const stop = e.target.closest(".stop-name");
    if (stop !== null) onStop(stop.closest(".stop").dataset.stop);
  });
}
