// The panel of a detour's or closed stop's mark: every one at its place, by
// route (docs/design.md, "A detour's place").

import { detourEntry } from "./detour.js";
import { element, focusWithin, refocus } from "./dom.js";
import { backButton, closeButton } from "./panel.js";
import { routeLead } from "./detourlist.js";
import { liftFromPeek } from "./sheet.js";
import { nameView } from "./title.js";

/** What the sign says until the place's name is known, by the mark's kind. */
const UNNAMED = { detour: "Detour", stop_closure: "Closed stop" };

/** A route at the place: its badge, and beside it each of its detours and closed stops there. */
function placeRow({ key, badge, entries, failed }) {
  const row = element("li", "detour-row beside");
  row.dataset.row = key;
  row.append(routeLead(key, badge));
  if (failed) row.append(element("p", "detour-row-note", "Couldn't load this route's detours."));
  if (entries !== null) {
    const list = element("ul", "detour-entries");
    list.append(...entries.map((entry) => detourEntry(entry, entry.open)));
    row.append(list);
  }
  return row;
}

/**
 * Show the panel in the sheet, or hide it.
 *
 * @param view `{id, kind, title, facts, rows, note}`: the open mark's id,
 *   whose change shows the panel from its top; its kind, for the sign's
 *   key; SEPTA's name for the place, or null; a line under it, or null;
 *   `rows` as `[{key, badge, entries, failed}]` (`entries` detourEntry()'s
 *   views, each with its own `open`, or null until its route's file is in;
 *   `failed` when it can't be read), or null while they load; `note` text
 *   in place of the rows, or null. Or null to hide it.
 */
export function showDetourPanel(view) {
  const panel = document.getElementById("detour-panel");
  nameView("detour", view === null ? null : view.title ?? UNNAMED[view.kind]);
  document.body.classList.toggle("has-detour", view !== null);
  panel.hidden = view === null;
  const key = JSON.stringify(view);
  if (panel.dataset.shown === key) return;
  const opening = panel.dataset.mark !== view?.id;
  panel.dataset.shown = key;
  const kept = focusWithin(panel);
  panel.replaceChildren();
  if (view === null) {
    delete panel.dataset.mark;
    return;
  }
  panel.dataset.mark = view.id;
  const head = element("div", "panel-head");
  const sign = element("div", "panel-sign solid");
  const mark = element("span", view.kind === "detour" ? "panel-key detours" : "panel-key closure");
  mark.setAttribute("aria-hidden", "true");
  sign.append(mark, element("h2", view.title === null ? "panel-name unnamed" : "panel-name", view.title ?? UNNAMED[view.kind]));
  head.append(backButton(), sign, closeButton());
  panel.append(head);
  if (view.facts !== null) {
    const facts = element("div", "panel-facts");
    facts.append(element("p", null, view.facts));
    panel.append(facts);
  }
  if (view.note !== null) panel.append(element("p", "direction-empty", view.note));
  if (view.rows !== null) {
    const list = element("ul", "detour-rows");
    list.append(...view.rows.map(placeRow));
    panel.append(list);
  }
  refocus(panel, kept);
  if (opening) {
    document.getElementById("sheet-body").scrollTop = 0;
    liftFromPeek();
  }
}

/**
 * Make the panel's × and back chevron close it, its entries fold, and a
 * badge open its route.
 *
 * @param onClose called when the × is picked.
 * @param onBack called when the back chevron is picked.
 * @param onRoute called with a route's key when its badge is picked.
 * @param onEntry called with a route's key, an entry's key and whether it is unfolded, when the entry is picked.
 */
export function setUpDetourPanel({ onClose, onBack, onRoute, onEntry }) {
  document.getElementById("detour-panel").addEventListener("click", (e) => {
    if (e.target.closest(".panel-close") !== null) return onClose();
    if (e.target.closest(".panel-back") !== null) return onBack();
    const route = e.target.closest(".detour-row-route");
    if (route !== null) return onRoute(route.dataset.route);
    const entry = e.target.closest(".detour-entry-head[data-entry]");
    if (entry !== null) onEntry(entry.closest(".detour-row").dataset.row, entry.dataset.entry, entry.getAttribute("aria-expanded") === "true");
  });
}
