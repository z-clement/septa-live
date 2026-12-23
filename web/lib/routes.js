// The routes list: every route a rider can pick, grouped by mode.

import { THEMES } from "./theme.js";
import { HEX_COLOR } from "./vehicles.js";

/** The modes listed, in order, with their headings; Regional Rail isn't in the live feeds. */
export const MODES = [
  ["metro", "Metro"],
  ["trolley", "Trolley"],
  ["trackless", "Trackless trolley"],
  ["bus", "Bus"],
];

// Numeric, so 9 comes before 12 and B2 before B10.
const byLabel = new Intl.Collator("en", { numeric: true }).compare;

/** The routes.json entries whose key is a string listed once: two entries for one key can't both be right. */
export function listedOnce(routes) {
  const counts = new Map();
  for (const { key } of routes) counts.set(key, (counts.get(key) ?? 0) + 1);
  return routes.filter((r) => typeof r.key === "string" && counts.get(r.key) === 1);
}

/**
 * A routes.json entry as the page shows it.
 *
 * @returns `{key, label, color, text_color, faded}`, or null when it has
 *   no label. `color` and `text_color` are both null when either can't be
 *   read; `faded` is true only when the entry says the route has no
 *   shapes, since there is then no line to draw.
 */
export function routeBadge(entry) {
  const { key, short_name: label, color, text_color } = entry;
  if (typeof label !== "string" || label.trim() === "") return null;
  const colored = HEX_COLOR.test(color) && HEX_COLOR.test(text_color);
  return {
    key,
    label,
    color: colored ? color : null,
    text_color: colored ? text_color : null,
    faded: entry.has_shapes === false,
  };
}

/** The least contrast with dark mode's sheet at which a dot in a route's colour shows. */
const MIN_DOT_CONTRAST = 2;

/** A `#RRGGBB` colour's relative luminance, as WCAG defines it: 0 for black to 1 for white. */
function luminance(color) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Whether a dot in a routeBadge()'s `color` would sink into dark mode's sheet, as SEPTA's near-black does. */
export function sinksInDark(color) {
  return (luminance(color) + 0.05) / (luminance(THEMES.dark.sheet) + 0.05) < MIN_DOT_CONTRAST;
}

/**
 * Group routes.json's routes for the routes list.
 *
 * @param routes phldetours.fyi's `routes.json`.
 * @returns `[{mode, name, routes}]` in MODES order, leaving out empty
 *   groups; `routes` are `routeBadge`s in number order. A route with no
 *   label, or whose key is listed twice, is left off.
 */
export function routeGroups(routes) {
  const listed = listedOnce(routes);
  return MODES.map(([mode, name]) => ({
    mode,
    name,
    routes: listed
      .filter((r) => r.mode === mode)
      .map(routeBadge)
      .filter((badge) => badge !== null)
      .sort((a, b) => byLabel(a.label, b.label)),
  })).filter((group) => group.routes.length > 0);
}
