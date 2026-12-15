// The search screen: its button on the map, the field, and the results.

import { modeGroups } from "./sheet.js";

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

/**
 * Show the results.
 *
 * @param view `{groups}`: routeGroups()'s, every route by mode, for before
 *   anything is typed.
 */
export function showSearchResults({ groups }) {
  const results = document.getElementById("search-results");
  const label = document.createElement("h2");
  label.className = "section-label";
  label.textContent = "Routes";
  results.replaceChildren(label, ...modeGroups(groups, "search-mode"));
}
