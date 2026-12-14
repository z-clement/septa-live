// The sheet under the map (the panel beside it on a wide screen), and the routes list in it.

/** Make the handle switch the sheet between its resting height and nearly full. */
export function setUpSheet() {
  const sheet = document.getElementById("sheet");
  const handle = document.getElementById("sheet-handle");
  handle.addEventListener("click", () => {
    const expanded = sheet.classList.toggle("expanded");
    handle.setAttribute("aria-expanded", String(expanded));
    handle.setAttribute("aria-label", expanded ? "Show less of the list" : "Show more of the list");
  });
}

function badge({ key, label, color, text_color }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "badge";
  button.dataset.route = key;
  button.textContent = label;
  // A colour that can't be read leaves the badge in the stylesheet's neutral grey.
  if (color !== null) {
    button.style.setProperty("--route", color);
    button.style.setProperty("--route-text", text_color);
  }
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
    list.append(...routes.map(badge));
    group.append(heading, list);
    section.append(group);
  }
  section.hidden = false;
}
