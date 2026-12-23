// What the views in the sheet share: their head, a stop's key and its sign in
// a list, a row's times, and a route's row at a stop (docs/design.md, "A
// view's head", "The stop panel").

import { paintBadge, paintRoute } from "./routes.js";
import { element, svg } from "./dom.js";

/** The × at the right of a view's head: back to the overview, however deep the views go. */
function closeButton() {
  const close = element("button", "panel-close");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  close.append(svg("0 0 22 22", ["M7 7l8 8M15 7l-8 8"]));
  return close;
}

/** The chevron at the left of a view's head, with the name of what it returns to; null when that isn't known. */
function backButton(to) {
  const back = element("button", "panel-back");
  back.type = "button";
  if (to !== null) back.setAttribute("aria-label", `Back to ${to}`);
  back.append(svg("0 0 12 20", ["M9 2L2 10l7 8"]), element("span", null, to ?? "Back"));
  return back;
}

/**
 * A view's head: the back chevron and the ×, over the view's sign.
 *
 * @param back the name of what the chevron returns to (backName()'s).
 * @param sign `{kind, badge, mark, name, quiet, star}`: `kind` "stop",
 *   "detours" or "route", which gives the sign its colours, a route's from
 *   `badge` (routeBadge()'s; null, or without colours, for the neutral
 *   grey); `mark` the node leading it; `name` its words, `quiet` when they
 *   stand in for a name that isn't known; `star` starButton()'s, or absent.
 */
export function panelHead(back, { kind, badge = null, mark, name, quiet = false, star = null }) {
  const head = element("div", "panel-head");
  const bar = element("div", "panel-bar");
  bar.append(backButton(back), closeButton());
  const sign = element("div", `panel-sign ${kind}-sign`);
  if (badge !== null && badge.color !== null) {
    sign.style.setProperty("--sign-face", badge.color);
    sign.style.setProperty("--sign-ink", badge.text_color);
  }
  const column = element("span", "panel-mark");
  column.append(mark);
  sign.append(column, element("h2", quiet ? "panel-name quiet" : "panel-name", name));
  if (star !== null) sign.append(star);
  head.append(bar, sign);
  return head;
}

/**
 * A stop's key: `letter` for a stop near the rider, as on the map; else a
 * stop's square, for one opened from a route's diagram, which has no letters.
 */
export function stopKey(letter = null) {
  const key = element("span", letter === null ? "panel-key" : "panel-key lettered", letter ?? undefined);
  key.setAttribute("aria-hidden", "true");
  return key;
}

/**
 * A stop's or route's sign in a list, over its rows: a key, its name, and a word at its right.
 *
 * @param tag "button" for one that opens the stop itself; else "span".
 * @param key stopKey()'s, or null for a route.
 * @param name null for a stop with no name.
 * @param side the word at its right, or null.
 */
export function listSign(tag, { key, name, side }) {
  const sign = element(tag, "list-sign");
  if (tag === "button") sign.type = "button";
  if (key !== null) sign.append(key);
  sign.append(element("span", name === null ? "list-sign-name unnamed" : "list-sign-name", name ?? "Unnamed stop"));
  if (side !== null) sign.append(element("span", "list-sign-side", side));
  return sign;
}

/**
 * A time: its value, its unit, and a dot in the route's colour when its
 * vehicle is on the map. A time with a dot is a button that follows the
 * vehicle.
 *
 * @param spoken the time as said aloud, for a time with a dot: a later
 *   time shows its unit only once, after the last.
 */
function timeNode(className, { value, unit, follow, scheduled }, spoken) {
  if (follow === null) {
    const node = element("span", scheduled ? `${className} scheduled` : className);
    node.append(element("span", "time-value", value));
    if (unit !== null) node.append(element("span", "time-unit", unit));
    return node;
  }
  const node = element("button", `${className} time-follow`);
  node.type = "button";
  node.dataset.vehicle = follow;
  node.setAttribute("aria-label", `${spoken}, follow the vehicle`);
  const mark = element("span", "time-dot");
  mark.setAttribute("aria-hidden", "true");
  node.append(mark, element("span", "time-value", value));
  if (unit !== null) node.append(element("span", "time-unit", unit));
  return node;
}

const spokenTime = ({ value, unit }) => (unit === null ? value : `${value} ${unit}`);

/**
 * A row's times: the next large, the rest under it in time order, with
 * "min" once after each run of countdowns and "sched." after each
 * scheduled time. Time order puts any "Due" before the countdowns and
 * clock times after them, but a scheduled time can fall anywhere.
 */
export function rowTimes({ next, later, reason }) {
  const box = element("div", "row-times");
  if (reason !== null) {
    box.append(element("span", reason.quiet ? "row-reason quiet" : "row-reason", reason.text));
    return box;
  }
  if (next === null) return box;
  box.append(timeNode("row-next", next, spokenTime(next)));
  if (later.length > 0) {
    const line = element("span", "row-later");
    later.forEach((t, i) => {
      if (t.scheduled) {
        line.append(timeNode("later-time", t, spokenTime(t)));
        return;
      }
      line.append(timeNode("later-time", { ...t, unit: null }, spokenTime(t)));
      const after = later[i + 1];
      if (t.unit !== null && (after === undefined || after.scheduled || after.unit !== t.unit)) {
        line.append(element("span", "time-unit", t.unit));
      }
    });
    box.append(line);
  }
  return box;
}

/**
 * A route and direction at the stop: its badge, destination and direction, and its times.
 *
 * @param detourLines whether each detour that skips the stop is named under the row; the stop panel names them in its notices instead.
 */
export function panelRow({ row, display }, detourLines) {
  const item = element("li", "panel-row");
  item.dataset.route = row.key;
  item.dataset.direction = row.direction_id === null ? "" : String(row.direction_id);
  paintRoute(item, row.badge.color);
  const badge = element("span");
  paintBadge(badge, { ...row.badge, faded: false });
  const open = element("button", "row-open");
  open.type = "button";
  const text = element("span", "direction-text");
  if (row.direction_id === null) {
    text.append(element("span", "row-title quiet", "Directions unavailable right now"));
  } else {
    const { title, under } = row.destination !== null
      ? { title: row.destination, under: row.name }
      : { title: row.name ?? "Unnamed direction", under: null };
    text.append(element("span", "row-title", title));
    if (under !== null) {
      const line = element("span", "row-under");
      const arrow = element("span", "compass");
      arrow.setAttribute("aria-hidden", "true");
      if (row.compass !== null) arrow.dataset.compass = row.compass;
      line.append(arrow, document.createTextNode(under));
      text.append(line);
    }
  }
  const labels = detourLines ? new Set(row.detours.map((n) => (n.via === null ? "Detour" : `Detour ${n.via}`))) : [];
  for (const label of labels) {
    const line = element("span", "row-detour");
    const diamond = element("span", "detour-diamond");
    diamond.setAttribute("aria-hidden", "true");
    line.append(diamond, element("span", null, label));
    text.append(line);
  }
  // The notice names no stop, so the rider is given SEPTA's name for the place to judge by.
  for (const place of row.closures) {
    const line = element("span", "row-closure");
    const mark = element("span", "closure-mark");
    mark.setAttribute("aria-hidden", "true");
    const words = element("span", "closure-text");
    words.append(element("span", null, "A stop near here is closed"));
    if (place !== null) words.append(element("span", "closure-place", `SEPTA names it “${place}”`));
    line.append(mark, words);
    text.append(line);
  }
  open.append(badge, text);
  item.append(open, rowTimes(display));
  return item;
}
