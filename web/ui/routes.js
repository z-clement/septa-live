// The routes list in the sheet, and a route's badge (docs/design.md, "The
// network overview").

import { sinksInDark } from "../lib/routes.js";
import { element, focusWithin, refocus } from "./dom.js";
import { openerRow } from "./opener.js";
import { WIDE } from "./sheet.js";

/** Whether the rider has unfolded the routes list (true) or folded it (false); null until then, while the screen decides. */
let unfolded = null;

/**
 * Give `node` its route's colour, for the live dots and the diagram's line
 * in it. In dark mode a colour that would sink into the sheet gives way to
 * the ink.
 *
 * @param color a routeBadge()'s; null gives the neutral grey.
 */
export function paintRoute(node, color) {
  const shown = color ?? "var(--no-trip)";
  node.style.setProperty("--route", shown);
  node.style.setProperty("--dark-route", color !== null && sinksInDark(color) ? "var(--ink)" : shown);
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
 * Make the routes list fold, and a badge open its route.
 *
 * @param onPick called with a route's key when its badge is picked.
 */
export function setUpRoutes({ onPick }) {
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
}
