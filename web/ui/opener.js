// The opening sheet's openers: one kind of row for each thing a rider can
// open from it (docs/design.md, "The network overview").

import { element } from "./dom.js";

/**
 * An opener: its mark, its words, a count and a chevron.
 *
 * @param mark the element at its left, hidden from screen readers.
 * @param title its name.
 * @param under text or an element for the line under the title, which the
 *   stylesheet leaves out when something is saved; or null.
 * @param count text at the title's right, or null.
 * @param open whether what it folds is unfolded; null for one that opens
 *   something in the sheet's place, whose chevron points right.
 */
export function openerRow({ mark, title, under = null, count = null, open = null }) {
  const button = element("button", "opener");
  button.type = "button";
  mark.classList.add("opener-mark");
  mark.setAttribute("aria-hidden", "true");
  const text = element("span", "opener-text");
  const head = element("span", "opener-head");
  head.append(element("span", "opener-title", title));
  if (count !== null) head.append(element("span", "opener-count", count));
  text.append(head);
  if (under !== null) {
    const line = element("span", "opener-under");
    line.append(under);
    text.append(line);
  }
  const chevron = element("span", "opener-chevron");
  chevron.setAttribute("aria-hidden", "true");
  button.append(mark, text, chevron);
  if (open !== null) button.setAttribute("aria-expanded", String(open));
  return button;
}
