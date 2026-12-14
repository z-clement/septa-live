// The sheet under the map (the panel beside it on a wide screen), the
// routes list in it, and the field holding the route on view.

/**
 * Make the handle switch the sheet between its resting height and nearly
 * full, a badge open its route, and the field's button clear it.
 *
 * @param onPick called with a route's key when its badge is picked.
 * @param onClear called when the route on view is cleared.
 */
export function setUpSheet({ onPick, onClear }) {
  const sheet = document.getElementById("sheet");
  const handle = document.getElementById("sheet-handle");
  handle.addEventListener("click", () => {
    const expanded = sheet.classList.toggle("expanded");
    handle.setAttribute("aria-expanded", String(expanded));
    handle.setAttribute("aria-label", expanded ? "Show less of the list" : "Show more of the list");
  });
  document.getElementById("routes").addEventListener("click", (e) => {
    const badge = e.target.closest(".badge");
    if (badge !== null) onPick(badge.dataset.route);
  });
  document.getElementById("route-clear").addEventListener("click", onClear);
}

/** A badge's look: the route's colours, or the stylesheet's neutral grey when they can't be read. */
function paintBadge(element, { label, color, text_color, faded }) {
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

/** Fill the routes list from routeGroups()'s groups, and show it. */
export function showRoutes(groups) {
  const section = document.getElementById("routes");
  section.querySelectorAll(".mode").forEach((old) => old.remove());
  for (const { mode, name, routes } of groups) {
    const group = document.createElement("div");
    group.className = "mode";
    const heading = document.createElement("h3");
    heading.id = `mode-${mode}`;
    heading.textContent = name;
    const list = document.createElement("div");
    list.className = "badges";
    list.setAttribute("role", "group");
    list.setAttribute("aria-labelledby", heading.id);
    list.append(...routes.map(badgeButton));
    group.append(heading, list);
    section.append(group);
  }
  section.hidden = false;
}

/**
 * Show the route on view in the field, or hide the field for the overview.
 *
 * @param route a `routeBadge` with `name` (its long name, or null), or null.
 */
export function showRoute(route) {
  document.body.classList.toggle("has-route", route !== null);
  document.getElementById("route-field").hidden = route === null;
  // A faded route has no line or stops to show, and the rider should know why.
  document.getElementById("route-note").hidden = route === null || !route.faded;
  if (route === null) return;
  // The field's badge names the route; fading it would say the name is uncertain.
  paintBadge(document.getElementById("route-badge"), { ...route, faded: false });
  const name = document.getElementById("route-name");
  name.textContent = route.name ?? "";
  name.hidden = route.name === null;
}
