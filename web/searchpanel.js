// The search screen: its button on the map, the field, and the results.

import { modeGroups, paintBadge } from "./sheet.js";

/**
 * Make the button open search with the keyboard up, the chevron close it,
 * × clear the text, and a picked route open.
 *
 * @param onOpen called after search opens from its button.
 * @param onBack called when the chevron is picked; the caller closes search.
 * @param onQuery called with the field's text whenever it changes.
 * @param onRoute called with a route's key when one is picked.
 */
export function setUpSearch({ onOpen, onBack, onQuery, onRoute }) {
  const input = document.getElementById("search-input");
  const clear = document.getElementById("search-clear");
  document.getElementById("search-open").addEventListener("click", () => {
    // Focused within the tap, as a phone raises its keyboard only then.
    setSearchOpen(true);
    input.focus();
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
    if (route !== null) onRoute(route.dataset.route);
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

/** The field's text. */
export const searchText = () => document.getElementById("search-input").value;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A matching route: its badge and long name, the whole row a button that opens it. */
function routeRow(route) {
  const item = element("li");
  const button = element("button", "search-route");
  button.type = "button";
  button.dataset.route = route.key;
  const badge = element("span");
  paintBadge(badge, route);
  button.append(badge);
  if (route.name !== null) button.append(element("span", "search-route-name", route.name));
  item.append(button);
  return item;
}

/**
 * Show the results.
 *
 * @param view searchView()'s.
 * @param text the field's text, quoted when nothing matches it.
 */
export function showSearchResults(view, text) {
  const results = document.getElementById("search-results");
  if (!view.typed) {
    results.replaceChildren(element("h2", "section-label", "Routes"), ...modeGroups(view.groups, "search-mode"));
    return;
  }
  const nodes = [];
  if (view.routes.length > 0) {
    const list = element("ul", "search-routes");
    list.append(...view.routes.map(routeRow));
    nodes.push(element("h2", "section-label", "Routes"), list);
  }
  if (view.placesLoaded && view.routes.length === 0 && view.places.length === 0) {
    nodes.push(element("p", "search-empty", `No route or stop matches “${text.trim()}”.`));
  }
  results.replaceChildren(...nodes);
  results.scrollTop = 0;
}
