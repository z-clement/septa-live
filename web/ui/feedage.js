// The map's chip giving the vehicles feed's age (docs/design.md, "The map").

import { element, setText } from "./dom.js";

/**
 * Show the feed's age on the map, or hide the chip. Written in place, so
 * a second's tick doesn't rebuild it.
 *
 * @param age feedAge()'s `{label, stale}`, or null to hide it.
 */
export function showFeedAge(age) {
  const chip = document.getElementById("feed-age");
  chip.hidden = age === null;
  if (age === null) return;
  if (chip.firstChild === null) {
    const dot = element("span", "feed-age-dot");
    dot.setAttribute("aria-hidden", "true");
    chip.append(dot, element("span", "feed-age-text"));
  }
  chip.classList.toggle("stale", age.stale);
  setText(chip.querySelector(".feed-age-text"), age.label);
}
