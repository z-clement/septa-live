// The list of the detours and closed stops in effect across the network, by
// route (docs/design.md, "Detours now").

import { closureNotices, detourInEffect, detourNotices, inEffect, noticeWords } from "./detours.js";
import { routeGroups } from "./routes.js";

/** The address's query parameter for the list, and its one value. */
const PARAM = "detours";
const NOW = "now";

/** Whether a `location.search` opens the list. */
export const detourListParam = (search) => new URLSearchParams(search).get(PARAM) === NOW;

/** A `location.search` with the list open or closed; other parameters stay. */
export function withDetourList(search, open) {
  const params = new URLSearchParams(search);
  if (open) params.set(PARAM, NOW);
  else params.delete(PARAM);
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

/** Compare two routes' labels: numbers in order, then letters. */
export const labelOrder = new Intl.Collator("en", { numeric: true }).compare;

/**
 * The `source_key`s of the marks in effect, by route and kind. A closed
 * stop or a detour can have two marks, and counts once.
 *
 * @param starts `starts.geojson`'s features.
 * @param {Date} now
 * @returns a Map of route key to `{detour, stop_closure}`, each a Set.
 */
function markedKeys(starts, now) {
  const marked = new Map();
  for (const { properties } of starts) {
    const { key, kind, source_key } = properties ?? {};
    if ((kind !== "detour" && kind !== "stop_closure") || !inEffect(properties, now)) continue;
    if (!marked.has(key)) marked.set(key, { detour: new Set(), stop_closure: new Set() });
    marked.get(key)[kind].add(source_key);
  }
  return marked;
}

/**
 * The routes with a detour or a closed stop in effect, in number order.
 *
 * @param routes `routes.json`'s list.
 * @param starts `starts.geojson`'s features.
 * @param {Date} now
 * @returns `[{key, badge, detours, closures, unplaced}]`: `badge`
 *   routeBadge()'s; how many of its detours and closed stops the map marks;
 *   and how many more are in effect with no mark, of a kind only the
 *   route's file tells. A route the routes list leaves out is left out.
 */
export function detourRows(routes, starts, now) {
  const marked = markedKeys(starts, now);
  const windows = new Map(routes.map((r) => [r.key, Array.isArray(r.detours?.windows) ? r.detours.windows : []]));
  return routeGroups(routes)
    .flatMap((group) => group.routes)
    .map((badge) => {
      const [detours, closures] = [marked.get(badge.key)?.detour.size ?? 0, marked.get(badge.key)?.stop_closure.size ?? 0];
      const running = windows.get(badge.key).filter((w) => Array.isArray(w) && detourInEffect({ start: w[0], end: w[1], hours: w[2] }, now)).length;
      return { key: badge.key, badge, detours, closures, unplaced: Math.max(0, running - detours - closures) };
    })
    .filter((row) => row.detours + row.closures + row.unplaced > 0)
    .sort((a, b) => labelOrder(a.badge.label, b.badge.label));
}

const joined = (words, by) => {
  const known = words.filter((w) => w !== null);
  return known.length === 0 ? null : known.join(by);
};

/**
 * One route's detours and closed stops in effect, in words.
 *
 * @param detours its file's `detours`.
 * @param directions its file's routeDirections()'s, or null when not read.
 * @param starts `starts.geojson`'s features.
 * @param key the route's.
 * @param {Date} now
 * @returns `[{key, kind, title, under, about, message, onMap}]`, those with
 *   a mark first, and detours before closed stops: `key` its `source_key`;
 *   `kind` "detour" or "stop_closure"; `title` detourNotices()'s, or
 *   "Closed stop"; `under` the streets it takes, or the stop's place and
 *   direction, or null; `about` its reason, hours and end, or null;
 *   `message` SEPTA's words, or null; `onMap` whether the map marks it.
 */
export function detourEntries(detours, directions, starts, key, now) {
  const marked = markedKeys(starts, now).get(key);
  const entries = [
    ...detourNotices(detours, directions, now).map((n) => ({
      key: n.key,
      kind: "detour",
      title: n.title,
      ...noticeWords(n),
      message: n.message,
    })),
    ...closureNotices(detours, directions, now).map((n) => ({
      key: n.key,
      kind: "stop_closure",
      title: "Closed stop",
      under: n.place === null ? n.direction : joined([n.place, n.direction?.toLowerCase() ?? null], ", "),
      about: joined([n.reason, n.when], " · "),
      message: n.message,
    })),
  ].map((entry) => ({ ...entry, onMap: marked?.[entry.kind].has(entry.key) ?? false }));
  return [...entries.filter((e) => e.onMap), ...entries.filter((e) => !e.onMap)];
}

/** SEPTA's codes for a notice's direction. */
const DIRECTIONS = new Map([["NB", "Northbound"], ["SB", "Southbound"], ["EB", "Eastbound"], ["WB", "Westbound"]]);

/**
 * SEPTA's detours and closed stops in effect for route names its schedules
 * don't have, by name.
 *
 * @param unmatched `status.json`'s `unmatched`.
 * @param {Date} now
 * @returns `[{name, entries}]` in name order: `name` SEPTA's ("G" for
 *   "bus_route_G"), never matched to a route's; `entries` as
 *   detourEntries()'s, none on the map. One with no name is left out.
 */
export function unmatchedRows(unmatched, now) {
  const rows = new Map();
  for (const detour of Array.isArray(unmatched) ? unmatched : []) {
    if (typeof detour?.route !== "string" || detour.route.trim() === "") continue;
    const name = detour.route.trim().replace(/^[a-z]+_route_(?=.)/, "");
    // Without a route there are no directions to look its up in, so SEPTA's own code names it.
    const direction_id = 0;
    const directions = [{ direction_id, name: DIRECTIONS.get(detour.direction) ?? null, stops: [] }];
    const entries = detourEntries([{ ...detour, direction_id }], directions, [], null, now);
    if (entries.length > 0) rows.set(name, [...(rows.get(name) ?? []), ...entries]);
  }
  return [...rows].map(([name, entries]) => ({ name, entries })).sort((a, b) => labelOrder(a.name, b.name));
}
