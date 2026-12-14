// The routes list: every route a rider can pick, grouped by mode.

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

function badgeOf(entry) {
  const { key, short_name: label, color, text_color } = entry;
  const colored = HEX_COLOR.test(color) && HEX_COLOR.test(text_color);
  return { key, label, color: colored ? color : null, text_color: colored ? text_color : null };
}

/**
 * Group routes.json's routes for the routes list.
 *
 * @param routes phldetours.fyi's `routes.json`.
 * @returns `[{mode, name, routes}]` in MODES order, leaving out empty
 *   groups; `routes` are `{key, label, color, text_color}` in number
 *   order. A route with no label, or whose key is listed twice, is left
 *   off; one whose colours can't be read has null for both.
 */
export function routeGroups(routes) {
  const counts = new Map();
  for (const { key } of routes) counts.set(key, (counts.get(key) ?? 0) + 1);
  const listed = routes.filter(
    (r) => typeof r.key === "string" && counts.get(r.key) === 1 && typeof r.short_name === "string" && r.short_name.trim() !== "",
  );
  return MODES.map(([mode, name]) => ({
    mode,
    name,
    routes: listed
      .filter((r) => r.mode === mode)
      .map(badgeOf)
      .sort((a, b) => byLabel(a.label, b.label)),
  })).filter((group) => group.routes.length > 0);
}
