// The star that saves a stop or a route (docs/design.md, "Saved stops and
// routes").

import { element, svg } from "./dom.js";

/** The star, outlined; the stylesheet fills it. */
export function starIcon() {
  const icon = svg("-11 -11.9 22 22", ["M0,-9L2.4,-3.3L8.6,-2.8L3.9,1.3L5.3,7.3L0,4.1L-5.3,7.3L-3.9,1.3L-8.6,-2.8L-2.4,-3.3Z"]);
  icon.classList.add("star");
  return icon;
}

/** Show on a star's button whether what it saves is saved; `saved` null, when nothing can be, hides it. */
export function setStar(button, saved) {
  button.hidden = saved === null;
  button.setAttribute("aria-pressed", String(saved === true));
}

/**
 * A star's button.
 *
 * @param label what it does when not pressed, such as "Save this stop".
 * @param saved as setStar()'s.
 */
export function starButton(label, saved) {
  const button = element("button", "star-button");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.append(starIcon());
  setStar(button, saved);
  return button;
}
