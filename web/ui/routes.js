// The routes list in the sheet, and the field holding the route on view
// (docs/design.md, "The network overview", "A route's view").

import { sinksInDark } from "../lib/routes.js";
import { element, focusWithin, refocus } from "./dom.js";
import { openerRow } from "./opener.js";
import { WIDE } from "./sheet.js";
import { setStar, starButton } from "./star.js";
import { nameView } from "./title.js";

/** Whether the rider has unfolded the routes list (true) or folded it (false); null until then, while the screen decides. */
let unfolded = null;

/**
 * Give `node` its route's colour, for the live dots in it. In dark mode a
 * colour that would sink into the sheet gives a dot in the ink instead.
 *
 * @param color a routeBadge()'s; null leaves the stylesheet's grey.
 */
export function paintRoute(node, color) {
  if (color === null) return;
  node.style.setProperty("--route", color);
  node.style.setProperty("--dark-dot", sinksInDark(color) ? "var(--ink)" : color);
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

/**
 * A badge for a list's badge column. A label too wide for it ("B1 OWL")
 * stacks its words, so every row's text starts at one edge.
 *
 * @param badge routeBadge()'s, drawn at full strength.
 */
export function columnBadge(badge) {
  const plate = element("span", "column");
  paintBadge(plate, { ...badge, faded: false });
  const [first, ...rest] = badge.label.split(" ");
  if (rest.length > 0) {
    plate.classList.add("stacked");
    plate.replaceChildren(element("span", null, first), element("span", "badge-under", rest.join(" ")));
  }
  return plate;
}

/** A routeBadge() as a button that names its route's key. */
export function badgeButton(route) {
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

/** Fold or unfold the routes list, as the rider left it: until they choose, unfolded only on a wide screen, whose panel has the room. */
function foldRoutes() {
  const open = unfolded ?? matchMedia(WIDE).matches;
  document.getElementById("routes").querySelector(".opener")?.setAttribute("aria-expanded", String(open));
  const list = document.getElementById("routes-list");
  if (list !== null) list.hidden = !open;
}

/** Fill the routes list from routeGroups()'s groups, and show it. */
export function showRoutes(groups) {
  const section = document.getElementById("routes");
  const count = groups.reduce((sum, group) => sum + group.routes.length, 0);
  const mark = element("span", "routes-mark");
  mark.append(element("i"), element("i"), element("i"));
  const heading = element("h2");
  heading.append(openerRow({ mark, title: "All routes", under: "Metro, trolley and bus", count: `${count} routes`, open: false }));
  const list = element("div");
  list.id = "routes-list";
  list.append(...modeGroups(groups, "mode"));
  const kept = focusWithin(section);
  section.replaceChildren(heading, list);
  foldRoutes();
  refocus(section, kept);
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
  nameView("route", route !== null, route === null ? null : `Route ${route.label}`);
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

/** Show whether the route on view is saved, on the field's star (setStar()'s `saved`). */
export const showRouteStar = (saved) => setStar(document.getElementById("route-star"), saved);

/**
 * Make the routes list fold, a badge open its route, and the field's buttons save it and clear it.
 *
 * @param onPick called with a route's key when its badge is picked.
 * @param onSave called when the star of the route on view is picked.
 * @param onClear called when the route on view is cleared.
 */
export function setUpRoutes({ onPick, onSave, onClear }) {
  const section = document.getElementById("routes");
  section.addEventListener("click", (e) => {
    const badge = e.target.closest(".badge");
    if (badge !== null) onPick(badge.dataset.route);
    if (e.target.closest(".opener") === null) return;
    unfolded = document.getElementById("routes-list").hidden;
    foldRoutes();
    // Unfolded near the sheet's foot it grows out of sight, so it is brought into view.
    if (unfolded) section.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
  matchMedia(WIDE).addEventListener("change", foldRoutes);
  const star = starButton("Save this route", null);
  star.id = "route-star";
  star.addEventListener("click", onSave);
  const clear = document.getElementById("route-clear");
  clear.before(star);
  clear.addEventListener("click", onClear);
}
