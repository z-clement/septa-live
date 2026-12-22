// The opening sheet's plates: one kind of row for each thing a rider can open
// from it (docs/design.md, "The network overview").

import { element } from "./dom.js";

/**
 * A plate's button: its mark, its words, a count and a chevron. The caller
 * gives it the plate's edge (`.plate`), or puts it in an element that has it.
 *
 * @param mark the element at its left, hidden from screen readers.
 * @param title its name.
 * @param under text or an element for the line under the title, or null.
 * @param count text at the title's right, or null.
 * @param open whether what it folds is unfolded; null for a plate that
 *   opens something in the sheet's place, whose chevron points right.
 */
export function plateButton({ mark, title, under = null, count = null, open = null }) {
  const button = element("button", "plate-button");
  button.type = "button";
  mark.classList.add("plate-mark");
  mark.setAttribute("aria-hidden", "true");
  const text = element("span", "plate-text");
  const head = element("span", "plate-head");
  head.append(element("span", "plate-title", title));
  if (count !== null) head.append(element("span", "plate-count", count));
  text.append(head);
  if (under !== null) {
    const line = element("span", "plate-under");
    line.append(under);
    text.append(line);
  }
  const chevron = element("span", "plate-chevron");
  chevron.setAttribute("aria-hidden", "true");
  button.append(mark, text, chevron);
  if (open !== null) button.setAttribute("aria-expanded", String(open));
  return button;
}
