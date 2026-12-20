// A detour notice: a plate keyed in magenta that unfolds to SEPTA's own
// words (docs/design.md, "Detour notices").

import { element } from "./dom.js";
import { paintBadge } from "./routes.js";

/**
 * A detour notice. Its head is the button that folds it; unfolded, the
 * reason and SEPTA's message, and an action when one is given.
 *
 * @param view `{key, badge, title, under, about, message, action}`: `key`
 *   tells notices apart; `badge` routeBadge()'s to lead the title, or
 *   null; `under` the line under the title, or null; `about` and
 *   `message` (SEPTA's words) shown unfolded, or null; `action` the
 *   words of a button under them, or null.
 * @param open whether it is unfolded.
 */
export function detourNotice({ key, badge, title, under, about, message, action }, open) {
  const notice = element("div", open ? "detour-notice open" : "detour-notice");
  const head = element("button", "detour-notice-head");
  head.type = "button";
  head.dataset.notice = key;
  head.setAttribute("aria-expanded", String(open));
  const diamond = element("span", "detour-diamond");
  diamond.setAttribute("aria-hidden", "true");
  const text = element("span", "detour-notice-text");
  const titleLine = element("span", "detour-notice-title");
  if (badge !== null) {
    const plate = element("span");
    paintBadge(plate, { ...badge, faded: false });
    titleLine.append(plate);
  }
  titleLine.append(document.createTextNode(title));
  text.append(titleLine);
  if (under !== null) text.append(element("span", "detour-notice-under", under));
  const chevron = element("span", "detour-notice-chevron");
  chevron.setAttribute("aria-hidden", "true");
  head.append(diamond, text, chevron);
  notice.append(head);
  if (open) {
    const body = element("div", "detour-notice-body");
    if (about !== null) body.append(element("p", "detour-notice-about", about));
    if (message !== null) body.append(element("p", "detour-notice-message", `SEPTA: “${message}”`));
    if (action !== null) {
      const button = element("button", "detour-notice-action", action);
      button.type = "button";
      button.dataset.noticeAction = key;
      body.append(button);
    }
    notice.append(body);
  }
  return notice;
}

/**
 * A panel's detour notices, one under another.
 *
 * @param views detourNotice()'s views.
 * @param open the keys of those unfolded.
 */
export function noticeSection(views, open) {
  const section = element("section", "detour-notices");
  section.setAttribute("aria-label", "Detours");
  section.append(...views.map((view) => detourNotice(view, open.includes(view.key))));
  return section;
}
