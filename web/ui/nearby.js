// The Near you section: the offer to find the rider, and the routes near them
// (docs/design.md, "Near you").

import { element, focusWithin, refocus, svg } from "./dom.js";
import { paintBadge } from "./routes.js";
import { rowTimes } from "./panel.js";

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
 * The offer as a card, so it reads as something to tap rather than a
 * heading: the locate button's crosshair, its words and a chevron.
 *
 * @param first true for the first offer, false to try again after a failed fix.
 */
function nearbyOffer(first) {
  const offer = element("button", "nearby-offer");
  offer.type = "button";
  const icon = svg("0 0 24 24", ["M17.5 12a5.5 5.5 0 1 1-11 0a5.5 5.5 0 1 1 11 0", "M12 2.5v4M21.5 12h-4M12 21.5v-4M2.5 12h4"]);
  const text = element("span", "nearby-offer-text");
  text.append(element("span", "nearby-offer-title", first ? "Routes near you" : "Try again"));
  if (first) text.append(element("span", "nearby-offer-under", "Asks for your location"));
  const chevron = element("span", "nearby-offer-chevron");
  chevron.setAttribute("aria-hidden", "true");
  offer.append(icon, text, chevron);
  return offer;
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
  if (view.state === "offer" || view.state === "unavailable") section.append(nearbyOffer(view.state === "offer"));
  if (view.state === "list") {
    const list = element("ul", "nearby-list");
    list.append(...view.items.map((item) => nearbyRoute(item, item.key === view.open)));
    section.append(list);
    // A route opened near the sheet's foot grows out of sight, so it is brought into view, once.
    if (opened) list.querySelector(".nearby-route.open")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  refocus(section, kept);
}

/**
 * Make the offer ask for the location, a route open or close in place, and
 * a stop or a time with a dot in an opened route work.
 *
 * @param onNearby called when the offer to show the routes near the rider is picked.
 * @param onNearbyFollow called with a `stop_id` and a `vehicle_id` when a time with a dot is picked.
 * @param onStop called with a `stop_id` when a nearby stop's row is picked.
 * @param onNearbyOpen called with a route key when a nearby route is picked anywhere but a time with a dot or its stop's row.
 */
export function setUpNearby({ onNearby, onNearbyFollow, onStop, onNearbyOpen }) {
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
