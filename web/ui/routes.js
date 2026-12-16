// The routes list in the sheet, and the field holding the route on view
// (docs/design.md, "The network overview", "A route's view").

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

/**
 * Make a badge open its route, and the field's button clear it.
 *
 * @param onPick called with a route's key when its badge is picked.
 * @param onClear called when the route on view is cleared.
 */
export function setUpRoutes({ onPick, onClear }) {
  document.getElementById("routes").addEventListener("click", (e) => {
    const badge = e.target.closest(".badge");
    if (badge !== null) onPick(badge.dataset.route);
  });
  document.getElementById("route-clear").addEventListener("click", onClear);
}
