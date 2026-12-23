// The stop panel: a stop's sign and facts, and its routes with their times
// (docs/design.md, "The stop panel").

import { noticeSection } from "./detour.js";
import { SVG, element, focusWithin, refocus, setText, svg } from "./dom.js";
import { backButton, closeButton, panelRow, stopKey } from "./panel.js";
import { liftFromPeek } from "./sheet.js";
import { starButton } from "./star.js";
import { nameView } from "./title.js";

/** The access symbol with a slash through it, drawn in the text's colour. */
function noAccessSymbol() {
  const node = svg("-7 -10 16 18", ["M0.8,-3.6V0.8H4.6L6.2,5", "M-2,-1.2A4.6,4.6 0 1 0 4.4,3.8", "M-5,6L7.5,-8.5"]);
  node.classList.add("no-access");
  const head = document.createElementNS(SVG, "circle");
  head.setAttribute("cx", "1.5");
  head.setAttribute("cy", "-6.5");
  head.setAttribute("r", "1.6");
  node.append(head);
  return node;
}

/** The panel's head: the back chevron and the stop's sign, on the solid plate, with its star. */
function panelHead(name, letter, saved) {
  const head = element("div", "panel-head");
  const sign = element("div", "panel-sign solid");
  const title = element("h2", name === null ? "panel-name unnamed" : "panel-name", name ?? "Unnamed stop");
  sign.append(stopKey(letter), title, starButton("Save this stop", saved));
  head.append(backButton(), sign, closeButton());
  return head;
}

/** The facts under the sign: a line for the data's age when `aged`, and step-free access when it isn't the usual yes. */
function panelFacts(aged, wheelchair) {
  const facts = element("div", "panel-facts");
  if (aged) facts.append(element("p", "panel-age"));
  if (wheelchair === false) {
    const line = element("p", "panel-access");
    line.append(noAccessSymbol(), document.createTextNode("No step-free boarding"));
    facts.append(line);
  } else if (wheelchair === null) {
    facts.append(element("p", "panel-access quiet", "Step-free access not known"));
  }
  return facts;
}

/**
 * Show the stop panel in the sheet, in place of what it holds, or hide it.
 * The data's age is written in place each second; the rest is rebuilt only
 * when it changes, since a press on a row is lost when the row is replaced
 * under it.
 *
 * @param view `{name, letter, saved, wheelchair, age, notices, open, rows,
 *   note}`: the stop's name (null when unknown), its key's letter (null
 *   for a stop's square), whether it is `saved` (null for no star) and
 *   `wheelchair` (true, false or null); the age
 *   line (null to leave it out); `notices` detourNotice()'s views above
 *   the rows, and `open` the keys of those unfolded; `rows` as `[{row,
 *   display}]`, stopRows()'s and rowDisplay()'s, or null while they load;
 *   `note` text in place of rows, or null. Or null to hide the panel.
 */
export function showStopPanel(view) {
  const panel = document.getElementById("stop-panel");
  nameView("stop", view?.name ?? null);
  document.body.classList.toggle("has-stop", view !== null);
  panel.hidden = view === null;
  const aged = view !== null && view.age !== null;
  const key = JSON.stringify(view === null ? null : { ...view, age: aged });
  if (panel.dataset.shown !== key) {
    const opening = panel.dataset.shown === undefined || panel.dataset.shown === "null";
    panel.dataset.shown = key;
    const kept = focusWithin(panel);
    panel.replaceChildren();
    if (view === null) return;
    panel.append(panelHead(view.name, view.letter, view.saved),panelFacts(aged, view.wheelchair));
    if (view.note !== null) panel.append(element("p", "direction-empty", view.note));
    if (view.notices.length > 0) panel.append(noticeSection(view.notices, view.open));
    if (view.rows !== null) {
      const list = element("ul", "panel-rows");
      list.append(...view.rows.map((row) => panelRow(row, false)));
      panel.append(list);
    }
    refocus(panel, kept);
    // A stop opens at the panel's head.
    if (opening) {
      document.getElementById("sheet-body").scrollTop = 0;
      liftFromPeek();
    }
  }
  if (aged) setText(panel.querySelector(".panel-age"), view.age);
}

/**
 * Make the stop panel's × and back chevron work, a notice fold, a time
 * with a dot follow its vehicle, and a row open its route.
 *
 * @param onClose called when the × is picked.
 * @param onStopBack called when the back chevron is picked.
 * @param onSave called when the sign's star is picked.
 * @param onNotice called with a notice's key when its head is picked.
 * @param onFollow called with a `vehicle_id` when a time with a dot is picked.
 * @param onStopRow called with a route key and `direction_id` (or null) when a row is picked.
 */
export function setUpStopPanel({ onClose, onStopBack, onSave, onNotice, onFollow, onStopRow }) {
  document.getElementById("stop-panel").addEventListener("click", (e) => {
    if (e.target.closest(".panel-close") !== null) {
      onClose();
      return;
    }
    if (e.target.closest(".star-button") !== null) {
      onSave();
      return;
    }
    const notice = e.target.closest("[data-notice]");
    if (notice !== null) {
      onNotice(notice.dataset.notice);
      return;
    }
    if (e.target.closest(".panel-back") !== null) {
      onStopBack();
      return;
    }
    const time = e.target.closest("[data-vehicle]");
    if (time !== null) {
      onFollow(time.dataset.vehicle);
      return;
    }
    // The whole row opens the route; its button is the way in for a keyboard or screen reader.
    const row = e.target.closest(".panel-row");
    if (row !== null) onStopRow(row.dataset.route, row.dataset.direction === "" ? null : Number(row.dataset.direction));
  });
}
