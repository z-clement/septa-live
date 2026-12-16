// The sheet under the map (the panel beside it on a wide screen), the
// routes list in it, the field holding the route on view, and the route's
// directions and stops.

import { paintCanvas } from "./draw.js";
import { coast, handOver, snapHeight } from "../lib/snap.js";

/** A screen wide enough for the panel beside the map; the width matches page.css. */
export const WIDE = "(min-width: 1024px)";

/** The sheet's height: "peek", "rest" or "full". */
let sheetAt = "rest";
/** setUpSheet()'s `onMapArea`. */
let mapAreaChanged = () => {};
/** The timer that gives the map back the area under a rising sheet. */
let shrinkTimer = null;
/** How far a finger moves before a touch counts as a drag, in CSS pixels. */
const SLOP = 8;
/** The sheet's settling time in page.css, and a little more. */
const SETTLE_MS = 250;
/** How far back a release's speed is measured, in milliseconds. */
const SPEED_MS = 100;

/** A CSS length of page.css's in pixels, such as `var(--sheet-rest)`. */
function cssHeight(value) {
  const probe = document.createElement("div");
  probe.style.cssText = `position: absolute; visibility: hidden; height: ${value}`;
  document.body.append(probe);
  const height = probe.offsetHeight;
  probe.remove();
  return height;
}

const sheetHeights = () => ["peek", "rest", "full"].map((at) => ({ at, px: cssHeight(`var(--sheet-${at})`) }));

/** Let the map reach under the sheet, or give that area back, telling the page when its box changes. */
function extendMap(on) {
  const page = document.body.classList;
  if (page.contains("map-extended") === on) return;
  page.toggle("map-extended", on);
  // At the peek the map already reaches as far.
  if (!page.contains("sheet-peek")) mapAreaChanged();
}

/** Settle the sheet at a height ("peek", "rest" or "full"), from wherever a drag left it. */
function settle(at) {
  const sheet = document.getElementById("sheet");
  const handle = document.getElementById("sheet-handle");
  const page = document.body.classList;
  const wasPeek = page.contains("sheet-peek");
  sheetAt = at;
  page.remove("sheet-dragging");
  sheet.style.removeProperty("height");
  sheet.classList.toggle("expanded", at === "full");
  page.toggle("sheet-peek", at === "peek");
  handle.setAttribute("aria-expanded", String(at === "full"));
  handle.setAttribute("aria-label", at === "full" ? "Show less of the list" : "Show more of the list");
  clearTimeout(shrinkTimer);
  if (at === "peek") {
    const extended = page.contains("map-extended");
    page.remove("map-extended");
    if (!extended) mapAreaChanged();
    return;
  }
  // The map keeps the area under a rising sheet until it has risen over it.
  if (wasPeek) page.add("map-extended");
  shrinkTimer = setTimeout(() => extendMap(false), SETTLE_MS);
}

/** Lift a peeking sheet to its resting height, so a panel just opened shows. */
export function liftFromPeek() {
  if (sheetAt === "peek") settle("rest");
}

/**
 * A drag of the sheet: it follows the finger between the peek and nearly
 * full, then settles (snapHeight()). `start(y)` begins it at a finger's
 * `y`; `move(y, time)` follows; `end()` lets go.
 */
function sheetDrag() {
  const sheet = document.getElementById("sheet");
  const heights = sheetHeights();
  const [low, high] = [heights[0].px, heights.at(-1).px];
  let from = 0;
  let samples = [];
  return {
    start(y, time) {
      from = sheet.offsetHeight;
      samples = [{ y, time, h: from }];
      clearTimeout(shrinkTimer);
      document.body.classList.add("sheet-dragging");
      extendMap(true);
    },
    /** Follow the finger `down` pixels below where it began. */
    move(down, time) {
      const h = Math.min(high, Math.max(low, from - down));
      sheet.style.height = `${h}px`;
      samples.push({ time, h });
      samples = samples.filter((s) => s.time >= time - SPEED_MS);
    },
    end() {
      const h = sheet.offsetHeight;
      const first = samples[0];
      const last = samples.at(-1);
      const velocity = last.time > first.time ? (last.h - first.h) / (last.time - first.time) : 0;
      const px = snapHeight(heights.map((x) => x.px), h, velocity);
      settle(heights.find((x) => x.px === px).at);
    },
  };
}

/**
 * Make the sheet drag: the handle drags it with any pointer, and a tap on
 * it switches between resting and nearly full (from the peek, to resting).
 * In the body a touch drags it up until it is nearly full, where the list
 * scrolls; a drag down scrolls the list to its top, then takes the sheet
 * down. Off on a wide screen, where the sheet is the panel.
 */
function setUpDrag() {
  const handle = document.getElementById("sheet-handle");
  const body = document.getElementById("sheet-body");
  const wide = () => matchMedia(WIDE).matches;

  let grip = null;
  let dragged = false;
  handle.addEventListener("pointerdown", (e) => {
    if (wide() || !e.isPrimary) return;
    handle.setPointerCapture(e.pointerId);
    grip = { y: e.clientY, drag: null };
    dragged = false;
  });
  handle.addEventListener("pointermove", (e) => {
    if (grip === null) return;
    if (grip.drag === null) {
      if (Math.abs(e.clientY - grip.y) < SLOP) return;
      grip.drag = sheetDrag();
      grip.drag.start(grip.y, e.timeStamp);
    }
    grip.drag.move(e.clientY - grip.y, e.timeStamp);
  });
  const letGo = () => {
    if (grip?.drag) {
      grip.drag.end();
      dragged = true;
    }
    grip = null;
  };
  handle.addEventListener("pointerup", letGo);
  handle.addEventListener("pointercancel", letGo);
  handle.addEventListener("click", () => {
    // A drag ends in a click too.
    if (dragged) {
      dragged = false;
      return;
    }
    settle(sheetAt === "full" ? "rest" : sheetAt === "rest" ? "full" : "rest");
  });

  let touch = null;
  let coasting = null;
  body.addEventListener(
    "touchstart",
    (e) => {
      coasting = null;
      if (touch !== null) touchEnd();
      if (wide() || e.touches.length !== 1) return;
      // A touch's events go to the element it began on, even once a redraw (Near you's, every second) takes that out of
      // the page, where they no longer reach the body: so they are heard there.
      const target = e.target;
      target.addEventListener("touchmove", touchMove, { passive: false });
      target.addEventListener("touchend", touchEnd);
      target.addEventListener("touchcancel", touchEnd);
      touch = { target, x: e.touches[0].clientX, y: e.touches[0].clientY, scrollTop: body.scrollTop, mode: null, drag: null, scrolls: [] };
    },
    { passive: true },
  );
  /** Stop hearing the touch, which the page's own scroll or a tap may still use. */
  function forget() {
    touch.target.removeEventListener("touchmove", touchMove);
    touch.target.removeEventListener("touchend", touchEnd);
    touch.target.removeEventListener("touchcancel", touchEnd);
    touch = null;
  }
  function touchMove(e) {
    if (touch === null) return;
    const { clientX, clientY } = e.touches[0];
    const [dx, dy] = [clientX - touch.x, clientY - touch.y];
    if (touch.mode === null) {
      if (Math.hypot(dx, dy) < SLOP) return;
      // Sideways, or up a list that is nearly full: the page's own scroll.
      if (Math.abs(dx) > Math.abs(dy) || (dy < 0 && sheetAt === "full")) {
        forget();
        return;
      }
      touch.mode = dy > 0 && touch.scrollTop > 0 ? "handover" : "sheet";
      touch.drag = sheetDrag();
      touch.drag.start(touch.y, e.timeStamp);
    }
    e.preventDefault();
    if (touch.mode === "sheet") {
      touch.drag.move(dy, e.timeStamp);
      return;
    }
    const { scrollTop, down } = handOver(touch.scrollTop, dy);
    body.scrollTop = scrollTop;
    touch.drag.move(down, e.timeStamp);
    touch.scrolls.push({ time: e.timeStamp, scrollTop, down });
    touch.scrolls = touch.scrolls.filter((s) => s.time >= e.timeStamp - SPEED_MS);
  }
  function touchEnd() {
    if (touch === null) return;
    if (touch.drag !== null) {
      const last = touch.scrolls.at(-1);
      if (touch.mode === "handover" && (last === undefined || last.down === 0)) {
        // Only the list moved: it coasts on, and the sheet stays.
        settle(sheetAt);
        const first = touch.scrolls[0];
        const speed = last !== undefined && last.time > first.time ? (last.scrollTop - first.scrollTop) / (last.time - first.time) : 0;
        coastList(body, speed);
      } else {
        touch.drag.end();
      }
    }
    forget();
  }

  /** Let the list glide on at `speed` (pixels a millisecond), slowing, until a new touch. */
  function coastList(list, speed) {
    const run = {};
    coasting = run;
    let velocity = speed;
    let before = performance.now();
    const step = (now) => {
      if (coasting !== run || velocity === 0) return;
      const next = coast(velocity, now - before);
      before = now;
      list.scrollTop += next.distance;
      velocity = list.scrollTop <= 0 ? 0 : next.velocity;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

/**
 * Make the handle and the sheet's body drag the sheet between its three
 * heights, a badge open its route, and the field's button clear it.
 *
 * @param onPick called with a route's key when its badge is picked.
 * @param onClear called when the route on view is cleared.
 * @param onDirection called with a `direction_id` when a direction is picked.
 * @param onStop called with a `stop_id` when a stop on the diagram, a
 *   nearby stop's row or a place's stop is picked.
 * @param onStopBack called when the stop panel's back chevron is picked.
 * @param onStopRow called with a route key and `direction_id` (or null) when
 *   a row of the stop panel is picked.
 * @param onFollow called with a `vehicle_id` when a time with a dot, or a
 *   vehicle on a route's diagram, is picked.
 * @param onVehicleBack called when the vehicle panel's back chevron is picked.
 * @param onNearby called when the offer to show the routes near the rider
 *   is picked.
 * @param onNearbyFollow called with a `stop_id` and a `vehicle_id` when a
 *   time with a dot on a nearby route or a place's stop is picked.
 * @param onNearbyOpen called with a route key when a nearby route is
 *   picked anywhere but a time with a dot or its stop's row.
 * @param onClose called when a panel's × is picked.
 * @param onPlaceBack called when the place's back chevron is picked.
 * @param onMapArea called when the map's box changes as the sheet moves.
 */
export function setUpSheet({ onPick, onClear, onDirection, onStop, onStopBack, onStopRow, onFollow, onVehicleBack, onNearby, onNearbyFollow, onNearbyOpen, onClose, onPlaceBack, onMapArea }) {
  mapAreaChanged = onMapArea;
  setUpDrag();
  document.getElementById("routes").addEventListener("click", (e) => {
    const badge = e.target.closest(".badge");
    if (badge !== null) onPick(badge.dataset.route);
  });
  document.getElementById("route-clear").addEventListener("click", onClear);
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
  document.getElementById("stop-panel").addEventListener("click", (e) => {
    if (e.target.closest(".panel-close") !== null) {
      onClose();
      return;
    }
    if (e.target.closest(".panel-back") !== null) {
      onStopBack();
      return;
    }
    const time = e.target.closest("[data-vehicle]");
    if (time !== null) {
      onFollow(time.dataset.vehicle);
      return;
    }
    // The whole row opens the route; its button is the way in for a keyboard or screen reader.
    const row = e.target.closest(".panel-row");
    if (row !== null) onStopRow(row.dataset.route, row.dataset.direction === "" ? null : Number(row.dataset.direction));
  });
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
  document.getElementById("vehicle-panel").addEventListener("click", (e) => {
    if (e.target.closest(".panel-close") !== null) onClose();
    else if (e.target.closest(".panel-back") !== null) onVehicleBack();
    else if (e.target.closest("button.trip-pin") !== null) scrollToRider();
  });
  // A route opens or closes in place, wherever it is tapped but a time with a dot or an opened route's stop.
  document.getElementById("nearby").addEventListener("click", (e) => {
    if (e.target.closest(".nearby-offer") !== null) {
      onNearby();
      return;
    }
    const time = e.target.closest("[data-vehicle]");
    if (time !== null) {
      onNearbyFollow(time.closest("[data-stop]").dataset.stop, time.dataset.vehicle);
      return;
    }
    const stop = e.target.closest(".nearby-stop-row");
    if (stop !== null) {
      onStop(stop.dataset.stop);
      return;
    }
    const route = e.target.closest(".nearby-route");
    if (route !== null) onNearbyOpen(route.dataset.route);
  });
}

/** A badge's look: the route's colours, or the stylesheet's neutral grey when they can't be read. */
export function paintBadge(element, { label, color, text_color, faded }) {
  element.classList.add("badge");
  element.classList.toggle("faded", faded);
  element.textContent = label;
  if (color === null) {
    element.style.removeProperty("--route");
    element.style.removeProperty("--route-text");
  } else {
    element.style.setProperty("--route", color);
    element.style.setProperty("--route-text", text_color);
  }
}

function badgeButton(route) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.route = route.key;
  paintBadge(button, route);
  return button;
}

/**
 * routeGroups()'s groups as a heading and a row of badge buttons each.
 *
 * @param idPrefix starts each heading's id, which must be unique on the page.
 */
export function modeGroups(groups, idPrefix) {
  return groups.map(({ mode, name, routes }) => {
    const group = document.createElement("div");
    group.className = "mode";
    const heading = document.createElement("h3");
    heading.id = `${idPrefix}-${mode}`;
    heading.textContent = name;
    const list = document.createElement("div");
    list.className = "badges";
    list.setAttribute("role", "group");
    list.setAttribute("aria-labelledby", heading.id);
    list.append(...routes.map(badgeButton));
    group.append(heading, list);
    return group;
  });
}

/** Fill the routes list from routeGroups()'s groups, and show it. */
export function showRoutes(groups) {
  const section = document.getElementById("routes");
  section.querySelectorAll(".mode").forEach((old) => old.remove());
  section.append(...modeGroups(groups, "mode"));
  section.hidden = false;
}

/**
 * Show the route on view in the field, or hide the field for the overview.
 *
 * @param route a `routeBadge` with `name` (its long name, or null) and
 *   `note` (why something the rider would look for is missing, or null),
 *   or null.
 */
export function showRoute(route) {
  document.body.classList.toggle("has-route", route !== null);
  document.getElementById("route-field").hidden = route === null;
  const note = document.getElementById("route-note");
  note.hidden = route?.note == null;
  note.textContent = route?.note ?? "";
  if (route === null) return;
  // The field's badge names the route; fading it would say the name is uncertain.
  paintBadge(document.getElementById("route-badge"), { ...route, faded: false });
  const name = document.getElementById("route-name");
  name.textContent = route.name ?? "";
  name.hidden = route.name === null;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * The control inside `container` that holds the keyboard focus, as a
 * selector and its index among the matches, or null when the focus is
 * elsewhere. A panel rebuilt as its times change would otherwise drop the
 * focus to the page.
 */
function focusWithin(container) {
  const focused = document.activeElement;
  if (focused === null || focused === container || !container.contains(focused)) return null;
  const classes = [...focused.classList].map((c) => `.${CSS.escape(c)}`).join("");
  const data = Object.entries(focused.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${CSS.escape(v)}"]`);
  const selector = focused.tagName.toLowerCase() + classes + data.join("");
  return { selector, index: [...container.querySelectorAll(selector)].indexOf(focused) };
}

/** Give the focus back to focusWithin()'s control in the rebuilt `container`, when it is still there. */
function refocus(container, kept) {
  if (kept === null) return;
  container.querySelectorAll(kept.selector)[kept.index]?.focus({ preventScroll: true });
}

/** A direction's title and the line under it: "To" its destination over its name, or its name alone. */
function directionLabel({ name, destination }) {
  if (destination !== null) return { title: `To ${destination}`, under: name };
  return { title: name ?? "Unnamed direction", under: null };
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

/** The direction's stops down a line, or why there are none to show. */
function stopDiagram(stops) {
  if (stops === null) return element("p", "direction-empty", "This direction's stops are unavailable right now.");
  if (stops.length === 0) return element("p", "direction-empty", "No stops listed for this direction.");
  const list = element("ol", "stops");
  list.setAttribute("aria-labelledby", "stops-label");
  for (const stop of stops) {
    const row = element("li", stop.name === null ? "stop unnamed" : "stop");
    row.dataset.stop = stop.stop_id;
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

function stopsHead() {
  const head = element("div", "stops-head");
  const label = element("h2", "section-label", "Stops");
  label.id = "stops-label";
  head.append(label, element("span", "stops-age"));
  return head;
}

/** Write `text` into `node` only when it differs, so a tick that changes nothing touches nothing. */
function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

/**
 * Show each listed stop's time and the data's age, or clear them.
 *
 * @param labelFor called with a `stop_id`, returning stopLabel()'s
 *   `{value, unit, quiet, scheduled}`; or null to clear the times.
 * @param age ageLabel()'s text, or null to leave it out.
 */
export function showStopTimes(labelFor, age) {
  const ageNode = document.querySelector("#direction .stops-age");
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

const SVG = "http://www.w3.org/2000/svg";

function svg(viewBox, paths) {
  const node = document.createElementNS(SVG, "svg");
  node.setAttribute("viewBox", viewBox);
  node.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    node.append(path);
  }
  return node;
}

/** The access symbol with a slash through it, drawn in the text's colour. */
function noAccessSymbol() {
  const node = svg("-7 -10 16 18", ["M0.8,-3.6V0.8H4.6L6.2,5", "M-2,-1.2A4.6,4.6 0 1 0 4.4,3.8", "M-5,6L7.5,-8.5"]);
  node.classList.add("no-access");
  const head = document.createElementNS(SVG, "circle");
  head.setAttribute("cx", "1.5");
  head.setAttribute("cy", "-6.5");
  head.setAttribute("r", "1.6");
  node.append(head);
  return node;
}

/** The × at the right of a panel's head: back to the overview, however deep the panels go. */
function closeButton() {
  const close = element("button", "panel-close");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.append(svg("0 0 22 22", ["M7 7l8 8M15 7l-8 8"]));
  return close;
}

function backButton() {
  const back = element("button", "panel-back");
  back.type = "button";
  back.setAttribute("aria-label", "Back");
  back.append(svg("0 0 12 20", ["M9 2L2 10l7 8"]));
  return back;
}

/**
 * A stop's key on the accent: `letter` for a stop near the rider, as on
 * the map; else a stop's square, for one opened from a route's diagram,
 * which has no letters.
 */
function stopKey(letter = null) {
  const key = element("span", letter === null ? "panel-key" : "panel-key lettered", letter ?? undefined);
  key.setAttribute("aria-hidden", "true");
  return key;
}

/** The panel's head: the back chevron and the stop's sign, on the solid plate. */
function panelHead(name, letter) {
  const head = element("div", "panel-head");
  const sign = element("div", "panel-sign solid");
  const title = element("h2", name === null ? "panel-name unnamed" : "panel-name", name ?? "Unnamed stop");
  sign.append(stopKey(letter), title);
  head.append(backButton(), sign, closeButton());
  return head;
}

/** The facts under the sign: the data's age, and step-free access when it isn't the usual yes. */
function panelFacts(age, wheelchair) {
  const facts = element("div", "panel-facts");
  if (age !== null) facts.append(element("p", "panel-age", age));
  if (wheelchair === false) {
    const line = element("p", "panel-access");
    line.append(noAccessSymbol(), document.createTextNode("No step-free boarding"));
    facts.append(line);
  } else if (wheelchair === null) {
    facts.append(element("p", "panel-access quiet", "Step-free access not known"));
  }
  return facts;
}

/**
 * A time: its value, its unit, and a dot in the route's colour when its
 * vehicle is on the map. A time with a dot is a button that follows the
 * vehicle.
 *
 * @param spoken the time as said aloud, for a time with a dot: a later
 *   time shows its unit only once, after the last.
 */
function timeNode(className, { value, unit, follow, scheduled }, spoken) {
  if (follow === null) {
    const node = element("span", scheduled ? `${className} scheduled` : className);
    node.append(element("span", "time-value", value));
    if (unit !== null) node.append(element("span", "time-unit", unit));
    return node;
  }
  const node = element("button", `${className} time-follow`);
  node.type = "button";
  node.dataset.vehicle = follow;
  node.setAttribute("aria-label", `${spoken}, follow the vehicle`);
  const mark = element("span", "time-dot");
  mark.setAttribute("aria-hidden", "true");
  node.append(mark, element("span", "time-value", value));
  if (unit !== null) node.append(element("span", "time-unit", unit));
  return node;
}

const spokenTime = ({ value, unit }) => (unit === null ? value : `${value} ${unit}`);

/**
 * A row's times: the next large, the rest under it in time order, with
 * "min" once after each run of countdowns and "sched." after each
 * scheduled time. Time order puts any "Due" before the countdowns and
 * clock times after them, but a scheduled time can fall anywhere.
 */
function rowTimes({ next, later, reason }) {
  const box = element("div", "row-times");
  if (reason !== null) {
    box.append(element("span", reason.quiet ? "row-reason quiet" : "row-reason", reason.text));
    return box;
  }
  if (next === null) return box;
  box.append(timeNode("row-next", next, spokenTime(next)));
  if (later.length > 0) {
    const line = element("span", "row-later");
    later.forEach((t, i) => {
      if (t.scheduled) {
        line.append(timeNode("later-time", t, spokenTime(t)));
        return;
      }
      line.append(timeNode("later-time", { ...t, unit: null }, spokenTime(t)));
      const after = later[i + 1];
      if (t.unit !== null && (after === undefined || after.scheduled || after.unit !== t.unit)) {
        line.append(element("span", "time-unit", t.unit));
      }
    });
    box.append(line);
  }
  return box;
}

/** A route and direction at the stop: its badge, destination and direction, and its times. */
function panelRow({ row, display }) {
  const item = element("li", "panel-row");
  item.dataset.route = row.key;
  item.dataset.direction = row.direction_id === null ? "" : String(row.direction_id);
  if (row.badge.color !== null) item.style.setProperty("--route", row.badge.color);
  const badge = element("span");
  paintBadge(badge, { ...row.badge, faded: false });
  const open = element("button", "row-open");
  open.type = "button";
  const text = element("span", "direction-text");
  if (row.direction_id === null) {
    text.append(element("span", "row-title quiet", "Directions unavailable right now"));
  } else {
    const { title, under } = row.destination !== null
      ? { title: row.destination, under: row.name }
      : { title: row.name ?? "Unnamed direction", under: null };
    text.append(element("span", "row-title", title));
    if (under !== null) {
      const line = element("span", "row-under");
      const arrow = element("span", "compass");
      arrow.setAttribute("aria-hidden", "true");
      if (row.compass !== null) arrow.dataset.compass = row.compass;
      line.append(arrow, document.createTextNode(under));
      text.append(line);
    }
  }
  for (const label of row.detours) {
    const line = element("span", "row-detour");
    const diamond = element("span", "detour-diamond");
    diamond.setAttribute("aria-hidden", "true");
    line.append(diamond, element("span", null, label));
    text.append(line);
  }
  // The notice names no stop, so the rider is given SEPTA's name for the place to judge by.
  for (const place of row.closures) {
    const line = element("span", "row-closure");
    const mark = element("span", "closure-mark");
    mark.setAttribute("aria-hidden", "true");
    const words = element("span", "closure-text");
    words.append(element("span", null, "A stop near here is closed"));
    if (place !== null) words.append(element("span", "closure-place", `SEPTA names it “${place}”`));
    line.append(mark, words);
    text.append(line);
  }
  open.append(badge, text);
  item.append(open, rowTimes(display));
  return item;
}

/**
 * Show the stop panel in the sheet, in place of what it holds, or hide it.
 * The same panel as the one shown changes nothing, so the every-second
 * recount touches the page only when a time's label changes.
 *
 * @param view `{name, letter, wheelchair, age, rows, note}`: the stop's
 *   name (null when unknown), its key's letter (null for a stop's square)
 *   and `wheelchair` (true, false or null); the age
 *   line (null to leave it out); `rows` as `[{row, display}]`, stopRows()'s
 *   and rowDisplay()'s, or null while they load; `note` text in place of
 *   rows, or null. Or null to hide the panel.
 */
export function showStopPanel(view) {
  const panel = document.getElementById("stop-panel");
  document.body.classList.toggle("has-stop", view !== null);
  panel.hidden = view === null;
  const key = JSON.stringify(view);
  if (panel.dataset.shown === key) return;
  const opening = panel.dataset.shown === undefined || panel.dataset.shown === "null";
  panel.dataset.shown = key;
  const kept = focusWithin(panel);
  panel.replaceChildren();
  if (view === null) return;
  panel.append(panelHead(view.name, view.letter), panelFacts(view.age, view.wheelchair));
  if (view.note !== null) panel.append(element("p", "direction-empty", view.note));
  if (view.rows !== null) {
    const list = element("ul", "panel-rows");
    list.append(...view.rows.map(panelRow));
    panel.append(list);
  }
  refocus(panel, kept);
  // A stop opens at the panel's head.
  if (opening) {
    document.getElementById("sheet-body").scrollTop = 0;
    liftFromPeek();
  }
}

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
    list.append(...rows.map(panelRow));
    stop.append(list);
  }
  return stop;
}

/**
 * Show a place's stops in the sheet, or hide them; the same view as the
 * one shown changes nothing.
 *
 * @param view `{title, facts, stops, note}`: the place's name (null when
 *   unknown), a line under it or null, and `stops` as `[{stop_id, letter,
 *   name, distance, rows, note}]` (`rows` as showStopPanel()'s, or null
 *   while they load; `note` text or null), or null while they load; `note`
 *   text in place of the stops, or null. Or null to hide the panel.
 */
export function showPlacePanel(view) {
  const panel = document.getElementById("place-panel");
  document.body.classList.toggle("has-place", view !== null);
  panel.hidden = view === null;
  const key = JSON.stringify(view);
  if (panel.dataset.shown === key) return;
  const opening = panel.dataset.shown === undefined || panel.dataset.shown === "null";
  panel.dataset.shown = key;
  const kept = focusWithin(panel);
  panel.replaceChildren();
  if (view === null) return;
  const head = element("div", "panel-head");
  head.append(backButton(), element("h2", view.title === null ? "place-title unnamed" : "place-title", view.title ?? "Stops here"), closeButton());
  panel.append(head);
  if (view.facts !== null) {
    const facts = element("div", "panel-facts");
    facts.append(element("p", "panel-age", view.facts));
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

/** What the Near you section says in place of its routes, by state. */
const NEARBY_NOTES = {
  locating: "Finding your location…",
  denied: "Location is turned off for this page. Allow it in your browser's settings to see the routes near you.",
  unavailable: "Your location is unavailable right now.",
  none: "No routes near you.",
};

/** A direction's line: its triangle, destination, its nearest stop's distance, and the next time there. */
function nearbyLine({ compass, destination, stop_id, distance, display }) {
  const line = element("li", "nearby-line");
  line.dataset.stop = stop_id;
  const arrow = element("span", "compass");
  arrow.setAttribute("aria-hidden", "true");
  if (compass !== null) arrow.dataset.compass = compass;
  const next = display === null ? { next: null, later: [], reason: null } : { ...display, later: [] };
  line.append(
    arrow,
    element("span", destination === null ? "nearby-destination quiet" : "nearby-destination", destination ?? "Unnamed direction"),
    element("span", "nearby-distance", distance),
    rowTimes(next),
  );
  return line;
}

/**
 * An opened route's direction: its destination, wrapping, the direction
 * under it, the next three times, and a row naming its nearest stop that
 * opens the stop's panel.
 */
function nearbyDirection({ name, destination, compass, stop_id, stop_name, distance, display }) {
  const block = element("li", "nearby-direction");
  block.dataset.stop = stop_id;
  const head = element("div", "nearby-direction-head");
  const text = element("span", "direction-text");
  const { title, under } = destination !== null ? { title: destination, under: name } : { title: name ?? "Unnamed direction", under: null };
  text.append(element("span", "row-title", title));
  if (under !== null) {
    const line = element("span", "row-under");
    const arrow = element("span", "compass");
    arrow.setAttribute("aria-hidden", "true");
    if (compass !== null) arrow.dataset.compass = compass;
    line.append(arrow, document.createTextNode(under));
    text.append(line);
  }
  const times = display === null ? { next: null, later: [], reason: null } : { ...display, later: display.later.slice(0, 2) };
  head.append(text, rowTimes(times));
  const stop = element("button", "nearby-stop-row");
  stop.type = "button";
  stop.dataset.stop = stop_id;
  const square = element("span", "nearby-stop-square");
  square.setAttribute("aria-hidden", "true");
  const chevron = element("span", "nearby-stop-chevron");
  chevron.setAttribute("aria-hidden", "true");
  stop.append(
    square,
    element("span", stop_name === null ? "nearby-stop-name unnamed" : "nearby-stop-name", stop_name ?? "Unnamed stop"),
    element("span", "nearby-distance", distance),
    chevron,
  );
  block.append(head, stop);
  return block;
}

/**
 * A route near the rider: its badge, then a line per direction, a note
 * when its file can't be read, or nothing while it loads. Opened, its
 * long name, then each direction in full.
 */
function nearbyRoute({ key, badge, long_name, state, lines }, open) {
  const item = element("li", open ? "nearby-route open" : "nearby-route");
  item.dataset.route = key;
  if (badge.color !== null) item.style.setProperty("--route", badge.color);
  // The whole item opens it to a tap; the badge is the control a keyboard or screen reader finds.
  const toggle = element("button", "nearby-toggle");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", `Route ${badge.label}`);
  const mark = element("span");
  paintBadge(mark, { ...badge, faded: false });
  // A label too wide for the list's badge column ("B1 OWL") stacks its words, so every route's lines start at one edge.
  const [first, ...rest] = badge.label.split(" ");
  if (rest.length > 0) {
    mark.classList.add("stacked");
    mark.replaceChildren(element("span", null, first), element("span", "badge-under", rest.join(" ")));
  }
  toggle.append(mark);
  item.append(toggle);
  const body = element("div", "nearby-body");
  if (open) {
    const head = element("div", "nearby-open-head");
    head.append(element("span", "nearby-long-name", long_name ?? ""));
    const chevron = element("span", "nearby-fold");
    chevron.setAttribute("aria-hidden", "true");
    head.append(chevron);
    body.append(head);
  }
  if (state === "failed") body.append(element("p", "nearby-note", "Couldn't load this route's stops."));
  if (lines.length > 0) {
    const list = element("ul", open ? "nearby-directions" : "nearby-lines");
    list.append(...lines.map(open ? nearbyDirection : nearbyLine));
    body.append(list);
  }
  if (lines.some((l) => l.closed)) {
    const line = element("p", "row-closure");
    const closure = element("span", "closure-mark");
    closure.setAttribute("aria-hidden", "true");
    line.append(closure, element("span", "closure-text", "A stop near here is closed"));
    body.append(line);
  }
  item.append(body);
  return item;
}

/**
 * Show the Near you section: the offer, a note, or the routes near the
 * rider. The same view as the one shown changes nothing.
 *
 * @param view `{state, items, open}`: `state` "offer" (the button that
 *   asks for the location), "list", or a key of NEARBY_NOTES; an
 *   "unavailable" note keeps the offer, to try again. `items` for "list"
 *   as nearbyItems()'s; `open` the key of the opened route, or null.
 */
export function showNearby(view) {
  const section = document.getElementById("nearby");
  section.hidden = false;
  const shown = JSON.stringify(view);
  if (section.dataset.shown === shown) return;
  const opened = view.open !== null && view.open !== section.dataset.open;
  section.dataset.shown = shown;
  section.dataset.open = view.open ?? "";
  const kept = focusWithin(section);
  section.replaceChildren();
  if (view.state !== "offer") section.append(element("h2", "section-label", "Near you"));
  if (view.state in NEARBY_NOTES) section.append(element("p", "direction-empty", NEARBY_NOTES[view.state]));
  if (view.state === "offer" || view.state === "unavailable") {
    const offer = element("button", "nearby-offer", view.state === "offer" ? "Show routes near you" : "Try again");
    offer.type = "button";
    section.append(offer);
  }
  if (view.state === "list") {
    const list = element("ul", "nearby-list");
    list.append(...view.items.map((item) => nearbyRoute(item, item.key === view.open)));
    section.append(list);
    // A route opened near the sheet's foot grows out of sight, so it is brought into view, once.
    if (opened) list.querySelector(".nearby-route.open")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  refocus(section, kept);
}

/** The vehicle panel's head: the back chevron and the vehicle's sign, on a neutral plate keyed in the route's colour. */
function vehicleHead({ badge, direction, ringed, plain }) {
  const head = element("div", "panel-head");
  const sign = element("div", "panel-sign vehicle-sign");
  if (ringed !== null) {
    // The map's mark for the followed vehicle leads its sign, where a route's view leads with the badge.
    const canvas = paintCanvas(ringed, window.devicePixelRatio || 1);
    canvas.classList.add("vehicle-ringed");
    if (badge === null) canvas.setAttribute("aria-hidden", "true");
    else {
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", badge.label);
    }
    sign.append(canvas);
  } else if (badge === null) {
    const mark = element("span", "vehicle-no-route");
    mark.setAttribute("aria-hidden", "true");
    sign.append(mark);
  } else {
    const plate = element("span");
    paintBadge(plate, { ...badge, faded: false });
    sign.append(plate);
  }
  const text = element("div", "direction-text");
  if (plain) {
    text.append(element("h2", "vehicle-title", plain.title), element("span", "row-under", plain.under));
  } else if (direction === null) {
    text.append(element("h2", "vehicle-title quiet", badge === null ? "No route listed" : "Direction unavailable right now"));
  } else {
    const { title, under } = directionLabel(direction);
    text.append(element("h2", "vehicle-title", title));
    if (under !== null) {
      const line = element("span", "row-under");
      const arrow = element("span", "compass");
      arrow.setAttribute("aria-hidden", "true");
      if (direction.compass !== null) arrow.dataset.compass = direction.compass;
      line.append(arrow, document.createTextNode(under));
      text.append(line);
    }
  }
  sign.append(text);
  head.append(backButton(), sign, closeButton());
  return head;
}

/** A stop on the vehicle's trip, with this vehicle's time there. */
function tripStop(row, extra) {
  const classes = ["stop", ...extra];
  if (row.name === null) classes.push("unnamed");
  if (row.skipped) classes.push("bypassed");
  if (row.rider) classes.push("rider");
  if (row.after) classes.push("after");
  const item = element("li", classes.join(" "));
  item.dataset.stop = row.stop_id;
  if (row.rider) item.append(stopKey());
  item.append(element("span", "stop-name", row.name ?? "Unnamed stop"));
  const cell = element("span", row.label.quiet ? "stop-time quiet" : "stop-time");
  cell.append(element("span", "time-value", row.label.value));
  if (row.label.unit !== null) cell.append(element("span", "time-unit", row.label.unit));
  item.append(cell);
  return item;
}

/**
 * The rider's stop pinned under the sign, as its row in the diagram; a
 * button that scrolls to that row when the diagram lists it.
 */
function tripPin({ name, label, passed, listed }) {
  const classes = ["trip-pin"];
  if (name === null) classes.push("unnamed");
  if (passed) classes.push("passed");
  const pin = element(listed ? "button" : "div", classes.join(" "));
  if (listed) pin.type = "button";
  pin.append(stopKey(), element("span", "stop-name", name ?? "Unnamed stop"));
  const cell = element("span", label.quiet ? "stop-time quiet" : "stop-time");
  cell.append(element("span", "time-value", label.value));
  if (label.unit !== null) cell.append(element("span", "time-unit", label.unit));
  pin.append(cell);
  return pin;
}

/**
 * Scroll the vehicle panel's diagram to the rider's stop, at the sheet's
 * foot: the stops before it are the ones to see, and the panel's top stays
 * over the head of the diagram.
 */
function scrollToRider() {
  document.querySelector("#vehicle-panel .stop.rider")?.scrollIntoView({ block: "end", behavior: "smooth" });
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

/** The trip's stops ahead down a line, the vehicle at its top, then the next trip's after its turn row. */
function tripDiagram({ rows, next, later }, capsule) {
  const list = element("ol", "stops trip-stops");
  list.setAttribute("aria-label", "Stops ahead");
  const top = element("li", "trip-vehicle");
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
      item.style.setProperty("--route", next.color ?? "var(--no-trip)");
      list.append(item);
    });
  }
  const box = document.createDocumentFragment();
  box.append(list);
  if (later) box.append(element("p", "trip-later", "Later stops: no live times yet"));
  return box;
}

/**
 * Show the vehicle panel in the sheet, in place of what it holds, or hide
 * it. The position's age is written in place each second; the rest is
 * rebuilt only when it changes.
 *
 * @param view `{sign, fleet, age, capsule, pinned, diagram, note}`: `sign`
 *   vehicleSign()'s `{badge, direction}` with `ringed`, ringedSpec()'s
 *   look to lead it (the badge leads while it is null), and optional
 *   `plain` `{title, under}` written in place of the direction, or null
 *   while unknown; the
 *   vehicle's mode and number; the position's age (positionLabel()'s
 *   text), or null; capsuleSpec()'s look for the top of the diagram, or
 *   null; `pinned` the rider's stop under the sign as `{name, label,
 *   passed, listed}` (riderPin()'s, with tripStopLabel()'s `label`;
 *   `listed` whether the diagram has its row), or null; `diagram` vehicleDiagram()'s `{rows, next, later}`, each row
 *   with tripStopLabel()'s `label`, and `next` as `{color, turn, rows}`
 *   (the next route's colour, or null; `turn.leaves` with `clock`, its
 *   time as clockTime() reads it, or null), or null while it loads;
 *   `note` text in place of the diagram, or null. Or null to hide the
 *   panel.
 */
export function showVehiclePanel(view) {
  const panel = document.getElementById("vehicle-panel");
  document.body.classList.toggle("has-vehicle", view !== null);
  panel.hidden = view === null;
  const key = JSON.stringify(view === null ? null : { ...view, age: undefined, ratio: window.devicePixelRatio || 1 });
  if (panel.dataset.shown !== key) {
    const opening = panel.dataset.shown === undefined || panel.dataset.shown === "null";
    panel.dataset.shown = key;
    const kept = focusWithin(panel);
    panel.replaceChildren();
    if (view === null) return;
    if (view.sign !== null && view.sign.badge?.color) panel.style.setProperty("--route", view.sign.badge.color);
    else panel.style.removeProperty("--route");
    // The sign, its facts and the rider's stop stay at the sheet's top while the diagram scrolls.
    const top = element("div", "vehicle-top");
    if (view.sign !== null) top.append(vehicleHead(view.sign));
    else {
      const head = element("div", "panel-head");
      head.append(backButton());
      top.append(head);
    }
    const facts = element("div", "panel-facts");
    facts.append(element("p", "panel-age"));
    top.append(facts);
    if (view.pinned !== null) top.append(tripPin(view.pinned));
    panel.append(top);
    if (view.note !== null) panel.append(element("p", "direction-empty", view.note));
    if (view.diagram !== null) panel.append(tripDiagram(view.diagram, view.capsule));
    refocus(panel, kept);
    // A vehicle opens at its place on the diagram, the head of the panel.
    if (opening) {
      document.getElementById("sheet-body").scrollTop = 0;
      liftFromPeek();
    }
  }
  if (view === null) return;
  // A sign that names the vehicle (`plain`) leaves the facts to the age alone.
  const fleet = view.sign?.plain ? null : view.fleet;
  setText(panel.querySelector(".panel-age"), [fleet, view.age].filter((x) => x !== null).join(" · "));
}

/**
 * Fit the sheet's resting height to an open panel on a phone, never
 * taller than half the screen, or return it to its usual height. The map
 * keeps the rest.
 *
 * @param panelId the id of the panel to fit, once it holds its rows (or
 *   a note in their place); else null for the usual height, so the sheet
 *   doesn't shrink to the panel's head and grow again.
 * @returns whether the height changed, so the map can be resized.
 */
export function fitSheet(panelId) {
  const root = document.documentElement;
  const before = root.style.getPropertyValue("--sheet-rest");
  if (panelId === null || matchMedia(WIDE).matches) {
    root.style.removeProperty("--sheet-rest");
  } else {
    const body = document.getElementById("sheet-body");
    const { paddingTop, paddingBottom } = getComputedStyle(body);
    const content =
      document.getElementById("sheet-handle").offsetHeight +
      parseFloat(paddingTop) +
      document.getElementById(panelId).offsetHeight +
      parseFloat(paddingBottom);
    root.style.setProperty("--sheet-rest", `${Math.min(Math.ceil(content), Math.floor(innerHeight / 2))}px`);
  }
  return root.style.getPropertyValue("--sheet-rest") !== before;
}

/** Scroll the diagram to the stop `id`, when it is listed; returns whether it is. */
export function scrollToStop(id) {
  const row = [...document.querySelectorAll("#direction .stop")].find((r) => r.dataset.stop === id);
  row?.scrollIntoView({ block: "center" });
  return row !== undefined;
}

/**
 * Show the route's directions under its field: the switch and the stops of
 * the one on view, else the directions to pick from; or hide them.
 *
 * @param view `{directions, onView, color}`: routeDirections()'s, the one
 *   directionOnView() gives (null to pick), and the route's colour (null
 *   when it can't be read); or null to hide them.
 */
export function showDirections(view) {
  const section = document.getElementById("direction");
  section.replaceChildren();
  section.hidden = view === null;
  if (view === null) return;
  const { directions, onView, color } = view;
  if (color === null) section.style.removeProperty("--route");
  else section.style.setProperty("--route", color);
  if (onView === null) {
    section.append(...pickList(directions));
  } else {
    section.append(directionSwitch(directions, onView), stopsHead(), stopDiagram(onView.stops));
  }
  // A new list opens at its head, not where the last one was scrolled to.
  document.getElementById("sheet-body").scrollTop = 0;
}
