// The stops and routes the rider has saved: as the browser stores them, and
// what the opening sheet says of them (docs/design.md, "Saved stops and routes").

import { listedOnce, routeBadge } from "./routes.js";
import { rowDisplay } from "./stop.js";

/** The `localStorage` key they are stored under. */
export const SAVED_KEY = "saved";

const named = (name) => (typeof name === "string" && name !== "" ? name : null);

/** A stored list's entries that have an id, each id once. */
function entries(value) {
  const byId = new Map();
  for (const entry of Array.isArray(value) ? value : []) {
    const id = named(entry?.id);
    if (id !== null && !byId.has(id)) byId.set(id, { id, name: named(entry.name) });
  }
  return [...byId.values()];
}

/**
 * What the stored text holds: `{stops, routes}`, each a list of `{id,
 * name}` in the order saved. `id` is a `stop_id` or a route key; `name`,
 * a stop's name or a route's label when it was saved (or null), is for
 * when SEPTA's data doesn't give one: not loaded yet, or no longer there.
 * Nothing stored, or text that can't be read, holds none.
 */
export function savedFrom(text) {
  let stored = null;
  try {
    stored = JSON.parse(text);
  } catch {
    // Not this page's text, so there is nothing in it to keep.
  }
  return { stops: entries(stored?.stops), routes: entries(stored?.routes) };
}

/** The text to store for savedFrom()'s `{stops, routes}`. */
export const savedText = ({ stops, routes }) => JSON.stringify({ stops, routes });

/**
 * Whether `id` is in savedFrom()'s `saved`; null when that is null, since nothing can be saved then.
 *
 * @param kind "stops" or "routes".
 */
export const isSaved = (saved, kind, id) => (saved === null ? null : saved[kind].some((entry) => entry.id === id));

/**
 * `saved` with an entry added after the others of its kind, or taken out if its id is there.
 *
 * @param kind "stops" or "routes".
 */
export function withToggled(saved, kind, { id, name }) {
  return { ...saved, [kind]: isSaved(saved, kind, id) ? saved[kind].filter((entry) => entry.id !== id) : [...saved[kind], { id, name }] };
}

/** How many saved stops show before the rest fold behind a row. */
export const FOLDED_STOPS = 2;
/** How many of a saved stop's routes have a row each. */
const ROUTE_ROWS = 2;
/** How many badges fit in a row beside one reason they share. */
const ALIKE_BADGES = 4;

/**
 * What the opening sheet says under a saved stop: each route once, with the
 * next time it has there and where that one goes. A route that doesn't
 * serve the stop now comes first, since the rider may be on the way to it;
 * then the soonest.
 *
 * @param rows stopRows()'s at the stop.
 * @param now POSIX seconds.
 * @param timesKnown whether the stop's arrivals have come, as rowDisplay() takes it.
 * @returns `{way, routes, more}`: `way` the direction every row runs, or
 *   null when they differ or one isn't known; `routes` as `[{badges,
 *   destination, time, reason, detour}]`, `badges` routeBadge()'s,
 *   `destination` the direction's name when it has none, or null, `time`
 *   `{value, unit, dot, scheduled}` or null, `reason` why there is none or
 *   null, and `detour` whether one skips the stop; one badge each, unless
 *   no route has a time and all say the same, which is then said once, with
 *   no destination; `more` how many routes there wasn't room for.
 */
export function savedStopTimes(rows, now, timesKnown) {
  const byRoute = new Map();
  for (const row of rows) if (!byRoute.has(row.key)) byRoute.set(row.key, row);
  const unserved = (row) => row.state === "not-served";
  const each = [...byRoute.values()];
  const routes = [...each.filter(unserved), ...each.filter((row) => !unserved(row))].map((row) => {
    const { next, reason } = rowDisplay(row, now, timesKnown);
    return {
      badges: [row.badge],
      destination: row.destination ?? row.name,
      time: next === null ? null : { value: next.value, unit: next.unit, dot: next.follow !== null, scheduled: next.scheduled },
      // A line in neither live feed can have times in its timetable, which the stop's panel reads.
      reason: reason === null ? null : unserved(row) ? "Not served" : "No live time",
      detour: row.detours.length > 0,
    };
  });
  const [first] = routes;
  const alike = routes.length > 1 && routes.every((r) => r.time === null && r.reason === first.reason && r.detour === first.detour);
  const shown = alike ? [{ ...first, badges: routes.slice(0, ALIKE_BADGES).flatMap((r) => r.badges), destination: null }] : routes.slice(0, ROUTE_ROWS);
  const ways = new Set(rows.map((row) => row.name));
  return {
    way: ways.size === 1 ? [...ways][0] : null,
    routes: shown,
    more: routes.length - shown.flatMap((r) => r.badges).length,
  };
}

/**
 * The saved routes as badges, and those routes.json no longer lists.
 *
 * @param saved savedFrom()'s `routes`.
 * @param routes phldetours.fyi's `routes.json`, or null until it is loaded:
 *   the badges then have the saved names and no colours, and none is gone.
 * @returns `{badges, gone}`: routeBadge()'s, and savedFrom()'s entries. One
 *   listed twice, or with no label, is in neither: it can't be shown, but
 *   it isn't gone.
 */
export function savedRoutes(saved, routes) {
  if (routes === null) return { badges: saved.map(({ id, name }) => ({ key: id, label: name ?? "?", color: null, text_color: null, faded: false })), gone: [] };
  const listed = new Map(listedOnce(routes).map((r) => [r.key, routeBadge(r)]));
  const keys = new Set(routes.map((r) => r.key));
  return { badges: saved.map(({ id }) => listed.get(id) ?? null).filter((badge) => badge !== null), gone: saved.filter(({ id }) => !keys.has(id)) };
}
