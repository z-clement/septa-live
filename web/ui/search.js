// The search screen: its button on the map, the field, and the results.

import { distanceLabel } from "../lib/nearby.js";
import { element } from "./dom.js";
import { badgeButton, columnBadge, modeGroups, paintBadge } from "./routes.js";

/**
 * Make the button, or the field where it shows, open search with the keyboard up, the chevron close it,
 * × clear the text, and a picked result open.
 *
 * @param onOpen called after search opens from its button.
 * @param onBack called when the chevron is picked; the caller closes search.
 * @param onQuery called with the field's text whenever it changes.
 * @param onRoute called with a route's key when one is picked.
 * @param onStop called with a saved stop's `stop_id` when one is picked.
 * @param onPlace called with a place's index in the results shown when one is picked.
 */
export function setUpSearch({ onOpen, onBack, onQuery, onRoute, onStop, onPlace }) {
  const input = document.getElementById("search-input");
  const clear = document.getElementById("search-clear");
  document.getElementById("search-open").addEventListener("click", () => {
    // Focused within the tap, as a phone raises its keyboard only then.
    setSearchOpen(true);
    input.focus();
    onOpen();
  });
  // On a wide screen the field shows in the panel's head while search is closed.
  input.addEventListener("focus", () => {
    if (!document.getElementById("search").hidden) return;
    setSearchOpen(true);
    onOpen();
  });
  document.getElementById("search-back").addEventListener("click", onBack);
  input.addEventListener("input", () => {
    clear.hidden = input.value === "";
    onQuery(input.value);
  });
  // Enter has nothing to submit: it puts the keyboard away so the results show whole.
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") input.blur();
    else if (e.key === "Escape") onBack();
  });
  clear.addEventListener("click", () => {
    input.value = "";
    clear.hidden = true;
    input.focus();
    onQuery("");
  });
  document.getElementById("search-results").addEventListener("click", (e) => {
    const route = e.target.closest("[data-route]");
    if (route !== null) {
      onRoute(route.dataset.route);
      return;
    }
    const stop = e.target.closest("[data-stop]");
    if (stop !== null) {
      onStop(stop.dataset.stop);
      return;
    }
    const place = e.target.closest("[data-place]");
    if (place !== null) onPlace(Number(place.dataset.place));
  });
}

/** Show or hide the search screen. Hiding it empties the field, since searches are not kept. */
export function setSearchOpen(open) {
  const search = document.getElementById("search");
  if (search.hidden === !open) return;
  search.hidden = !open;
  document.body.classList.toggle("searching", open);
  document.getElementById("search-open").setAttribute("aria-expanded", String(open));
  if (open) return;
  const input = document.getElementById("search-input");
  input.value = "";
  input.blur();
  document.getElementById("search-clear").hidden = true;
}

/** Put the cursor in search's field, opening search as its button or the field itself would. */
export function focusSearch() {
  const input = document.getElementById("search-input");
  // Hidden with search closed on a phone, where the button opens it.
  if (input.offsetParent === null) document.getElementById("search-open").click();
  else input.focus();
}

/** The field's text. */
export const searchText = () => document.getElementById("search-input").value;

/** A matching route: its badge and long name, the whole row a button that opens it. */
function routeRow(route) {
  const item = element("li");
  const button = element("button", "search-route");
  button.type = "button";
  button.dataset.route = route.key;
  const badge = columnBadge(route);
  badge.classList.toggle("faded", route.faded);
  button.append(badge);
  if (route.name !== null) button.append(element("span", "search-route-name", route.name));
  item.append(button);
  return item;
}

/**
 * A place or a saved stop: a stop's square and its name; under it the
 * badges of its routes and its distance (from City Hall when
 * `fromCityHall`; none when `metres` is null). The whole row opens it.
 *
 * @param data what the row's button names, as `{place}` or `{stop}`.
 */
function placeRow({ name, metres, fromCityHall = false, badges }, data) {
  const row = element("li");
  const item = element("button", "search-place");
  item.type = "button";
  Object.assign(item.dataset, data);
  row.append(item);
  const square = element("span", "place-square");
  square.setAttribute("aria-hidden", "true");
  const under = element("span", "search-place-under");
  item.append(square, element("span", "search-place-name", name), under);
  if (badges.length > 0) {
    const list = element("span", "search-place-badges");
    list.setAttribute("aria-label", `Routes ${badges.map((b) => b.label).join(", ")}`);
    for (const b of badges) {
      const badge = element("span");
      paintBadge(badge, b);
      badge.setAttribute("aria-hidden", "true");
      list.append(badge);
    }
    under.append(list);
  }
  if (metres !== null) under.append(element("span", "search-place-distance", fromCityHall ? `${distanceLabel(metres)} from City Hall` : distanceLabel(metres)));
  return row;
}

/** The stops section's head: its label, and how many places and in what order. */
function placesHead(places, nearestFirst) {
  const head = element("div", "search-places-head");
  const count = `${places.length} ${places.length === 1 ? "place" : "places"}`;
  head.append(element("h2", "section-label", "Stops"), element("span", "search-count", nearestFirst ? `${count} · nearest first` : count));
  return head;
}

/** What is saved, under its own label: the stops as rows, then the routes' badges; empty when nothing is. */
function savedNodes({ stops, routes }) {
  if (stops.length === 0 && routes.length === 0) return [];
  const nodes = [element("h2", "section-label", "Saved")];
  if (stops.length > 0) {
    const list = element("ul", "search-places");
    list.append(...stops.map((stop) => placeRow(stop, { stop: stop.stop_id })));
    nodes.push(list);
  }
  if (routes.length > 0) {
    const list = element("div", "badges search-saved-routes");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Saved routes");
    list.append(...routes.map(badgeButton));
    nodes.push(list);
  }
  return nodes;
}

/**
 * Show the results.
 *
 * @param view searchView()'s.
 * @param saved savedResults()'s, shown before anything is typed.
 * @param text the field's text, quoted when nothing matches it.
 * @param placesFailed whether the stops couldn't be loaded, so places can't be searched.
 */
export function showSearchResults(view, saved, text, placesFailed) {
  const results = document.getElementById("search-results");
  if (!view.typed) {
    results.replaceChildren(...savedNodes(saved), element("h2", "section-label", "Routes"), ...modeGroups(view.groups, "search-mode"));
    return;
  }
  const nodes = [];
  if (view.routes.length > 0) {
    const list = element("ul", "search-routes");
    list.append(...view.routes.map(routeRow));
    nodes.push(element("h2", "section-label", "Routes"), list);
  }
  if (view.places.length > 0) {
    const list = element("ul", "search-places");
    list.append(...view.places.map((found, i) => placeRow(found, { place: i })));
    nodes.push(placesHead(view.places, !view.places[0].fromCityHall), list);
  }
  if (placesFailed) {
    nodes.push(element("p", "search-empty", "Stops can't be searched right now."));
  } else if (!view.placesLoaded) {
    nodes.push(element("p", "search-empty", "Loading stops…"));
  } else if (view.routes.length === 0 && view.places.length === 0) {
    nodes.push(element("p", "search-empty", `No route or stop matches “${text.trim()}”.`));
  }
  results.replaceChildren(...nodes);
  results.scrollTop = 0;
}
