// Small builders and helpers the panels share: elements, SVG, text written in
// place, and the keyboard focus kept across a rebuild.

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * The control inside `container` that holds the keyboard focus, as a
 * selector and its index among the matches, or null when the focus is
 * elsewhere. A panel rebuilt as its times change would otherwise drop the
 * focus to the page.
 */
export function focusWithin(container) {
  const focused = document.activeElement;
  if (focused === null || focused === container || !container.contains(focused)) return null;
  const classes = [...focused.classList].map((c) => `.${CSS.escape(c)}`).join("");
  const data = Object.entries(focused.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${CSS.escape(v)}"]`);
  const selector = focused.tagName.toLowerCase() + classes + data.join("");
  return { selector, index: [...container.querySelectorAll(selector)].indexOf(focused) };
}

/** Give the focus back to focusWithin()'s control in the rebuilt `container`, when it is still there. */
export function refocus(container, kept) {
  if (kept === null) return;
  container.querySelectorAll(kept.selector)[kept.index]?.focus({ preventScroll: true });
}

/** A direction's title and the line under it: "To" its destination over its name, or its name alone. */
export function directionLabel({ name, destination }) {
  if (destination !== null) return { title: `To ${destination}`, under: name };
  return { title: name ?? "Unnamed direction", under: null };
}

/** Write `text` into `node` only when it differs, so a tick that changes nothing touches nothing. */
export function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

export const SVG = "http://www.w3.org/2000/svg";

export function svg(viewBox, paths) {
  const node = document.createElementNS(SVG, "svg");
  node.setAttribute("viewBox", viewBox);
  node.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    node.append(path);
  }
  return node;
}
