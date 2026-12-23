// The list of the detours and closed stops in effect, by route, and the
// opening sheet's plate that opens it (docs/design.md, "Detours now").

import { detourEntry } from "./detour.js";
import { element, focusWithin, refocus, setText } from "./dom.js";
import { backButton, closeButton } from "./panel.js";
import { plateButton } from "./plate.js";
import { columnBadge } from "./routes.js";
import { liftFromPeek } from "./sheet.js";
import { nameView } from "./title.js";

/** A mark's element, by its class; the words beside it say what it stands for. */
function mark(className) {
  const node = element("span", className);
  node.setAttribute("aria-hidden", "true");
  return node;
}

/** What the map's marks stand for, on one line. Hidden from screen readers, which are given no map to read with it. */
function marksKey() {
  const key = mark("marks-key");
  for (const [className, words] of [["detour-diamond", "a detour"], ["detour-line", "its streets"], ["closure-mark", "a closed stop"]]) {
    const item = element("span", "marks-key-item");
    item.append(mark(className), words);
    key.append(item);
  }
  return key;
}

/** Show the plate with how many routes have detours or closed stops, or hide it for null, while that isn't known. */
export function showDetoursPlate(count) {
  const section = document.getElementById("detours-now");
  section.hidden = count === null;
  if (count === null || section.dataset.shown === String(count)) return;
  section.dataset.shown = String(count);
  const kept = focusWithin(section);
  const plate = plateButton({ mark: element("span", "detours-mark"), title: "Detours now", under: marksKey(), count: count === 0 ? "none" : `${count} ${count === 1 ? "route" : "routes"}` });
  plate.classList.add("plate");
  section.replaceChildren(plate);
  refocus(section, kept);
}

const plural = (count, one) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** What a row says before it is opened: a count beside each mark, then how many the map leaves out. */
function rowCounts(counts, unplaced) {
  const text = element("span", "detour-row-text");
  const known = counts.filter(([, count]) => count > 0);
  if (known.length > 0) {
    const line = element("span", "detour-counts");
    for (const [className, count, one] of known) {
      const item = element("span", "detour-count");
      if (className !== null) item.append(mark(className));
      item.append(plural(count, one));
      line.append(item);
    }
    text.append(line);
  }
  if (unplaced > 0) text.append(element("span", "detour-unplaced", `${unplaced} ${known.length > 0 ? "more " : ""}not on the map`));
  return text;
}

/** A row: what leads it, its counts as the button that unfolds it, and its entries once unfolded. */
function listRow({ key, open, entries }, lead, name, text) {
  const row = element("li", open ? "detour-row open" : "detour-row");
  row.dataset.row = key;
  const head = element("div", "detour-row-head");
  const toggle = element("button", "detour-row-toggle");
  toggle.type = "button";
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", `${name}: ${[...text.querySelectorAll(".detour-count, .detour-unplaced")].map((n) => n.textContent).join(", ")}`);
  toggle.append(text, mark("fold-chevron"));
  head.append(lead, toggle);
  row.append(head);
  if (open && entries !== null) {
    const list = element("ul", "detour-entries");
    list.append(...entries.map((entry) => detourEntry(entry, entry.open)));
    row.append(list);
  }
  return row;
}

/** A route's badge at the head of its row, a button that opens the route. */
export function routeLead(key, badge) {
  const lead = element("button", "detour-row-route");
  lead.type = "button";
  lead.dataset.route = key;
  lead.setAttribute("aria-label", `Open route ${badge.label}`);
  lead.append(columnBadge(badge));
  return lead;
}

function routeRow(view) {
  const { key, badge, detours, closures, unplaced, open, failed } = view;
  const row = listRow(view, routeLead(key, badge), `Route ${badge.label}`, rowCounts([["detour-diamond", detours, "detour"], ["closure-mark", closures, "closed stop"]], unplaced));
  if (open && failed) row.append(element("p", "detour-row-note", "Couldn't load this route's detours."));
  return row;
}

/** A row for a name SEPTA's schedules don't have, in plain text: a badge would say it is one of the routes. */
function unmatchedRow(view) {
  const count = (kind) => view.entries.filter((entry) => entry.kind === kind).length;
  return listRow(view, element("span", "detour-row-name", view.name), view.name, rowCounts([[null, count("detour"), "detour"], [null, count("stop_closure"), "closed stop"]], 0));
}

function rowList(rows) {
  const list = element("ul", "detour-rows");
  list.append(...rows);
  return list;
}

/** Where the rider had scrolled the list to, to return to from what they opened over it. */
let scrolledTo = 0;

/**
 * Show the list in the sheet, or hide it. The facts, which hold the data's
 * age, are written in place; the rest is rebuilt only when it changes.
 *
 * @param view `{facts, routes, unmatched}`: a line under the title, or
 *   null; `routes` as `[{key, badge, detours, closures, unplaced, open,
 *   entries, failed}]` (detourRows()'s, `open` when unfolded, `entries`
 *   detourEntry()'s views, each with its own `open`, or null until its
 *   file is in, `failed` when it can't be read), or null while they load;
 *   `unmatched` as `[{key, name, open, entries}]`. Or null to hide it.
 */
export function showDetourList(view) {
  const panel = document.getElementById("detour-list");
  nameView("detours", view === null ? null : "Detours now");
  document.body.classList.toggle("has-detour-list", view !== null);
  panel.hidden = view === null;
  const hasFacts = view !== null && view.facts !== null;
  const key = JSON.stringify(view === null ? null : { ...view, facts: hasFacts });
  if (panel.dataset.shown !== key) {
    const opening = panel.dataset.shown === undefined || panel.dataset.shown === "null";
    panel.dataset.shown = key;
    const kept = focusWithin(panel);
    panel.replaceChildren();
    if (view === null) return;
    const head = element("div", "panel-head");
    const sign = element("div", "panel-sign solid");
    sign.append(mark("panel-key detours"), element("h2", "panel-name", "Detours now"));
    head.append(backButton(), sign, closeButton());
    panel.append(head);
    if (hasFacts) {
      const facts = element("div", "panel-facts");
      facts.append(element("p", "panel-age"));
      panel.append(facts);
    }
    if (view.routes?.length === 0) panel.append(element("p", "direction-empty", "No detours or closed stops on SEPTA's routes right now."));
    else if (view.routes !== null) panel.append(rowList(view.routes.map(routeRow)));
    if (view.unmatched.length > 0) {
      const names = element("section", "detour-unmatched");
      names.append(
        element("h3", "section-label", "Not in SEPTA's schedules"),
        element("p", "detour-unmatched-note", "SEPTA posts detours for these route names, but its schedules don't have them, so they aren't on the map."),
        rowList(view.unmatched.map(unmatchedRow)),
      );
      panel.append(names);
    }
    refocus(panel, kept);
    if (opening) {
      scrolledTo = 0;
      document.getElementById("sheet-body").scrollTop = 0;
      liftFromPeek();
    }
  }
  if (hasFacts) setText(panel.querySelector(".panel-age"), view.facts);
}

/**
 * Make the plate open the list, its × and back chevron close it, its rows
 * and entries fold, and a badge open its route.
 *
 * @param onOpen called when the plate is picked.
 * @param onClose called when the × is picked.
 * @param onBack called when the back chevron is picked.
 * @param onRoute called with a route's key when its badge is picked.
 * @param onRow called with a row's key when it is picked.
 * @param onEntry called with a row's key, an entry's key and whether it is unfolded, when the entry is picked.
 * @param onShow called with an entry's key when its "Show on the map" is picked.
 */
export function setUpDetourList({ onOpen, onClose, onBack, onRoute, onRow, onEntry, onShow }) {
  document.getElementById("detours-now").addEventListener("click", (e) => {
    if (e.target.closest(".plate-button") !== null) onOpen();
  });
  const panel = document.getElementById("detour-list");
  panel.addEventListener("click", (e) => {
    if (e.target.closest(".panel-close") !== null) return onClose();
    if (e.target.closest(".panel-back") !== null) return onBack();
    const route = e.target.closest(".detour-row-route");
    if (route !== null) return onRoute(route.dataset.route);
    const row = e.target.closest(".detour-row")?.dataset.row;
    if (e.target.closest(".detour-row-toggle") !== null) return onRow(row);
    const action = e.target.closest("[data-entry-action]");
    if (action !== null) return onShow(action.dataset.entryAction);
    const entry = e.target.closest(".detour-entry-head[data-entry]");
    if (entry !== null) onEntry(row, entry.dataset.entry, entry.getAttribute("aria-expanded") === "true");
  });

  // The sheet has one scroll for every view in it, so the list's own is kept while something is open over it.
  const body = document.getElementById("sheet-body");
  let shows = false;
  body.addEventListener("scroll", () => {
    if (shows && panel.checkVisibility()) scrolledTo = body.scrollTop;
  });
  new ResizeObserver(() => {
    const before = shows;
    shows = panel.checkVisibility();
    if (shows && !before) body.scrollTop = scrolledTo;
  }).observe(panel);
}
