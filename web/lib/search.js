// Search: routes by number or name, and places by the streets their stops name (docs/design.md, "Search").

import { metresBetween } from "./nearby.js";
import { listedOnce, MODES, routeBadge, routeGroups } from "./routes.js";
import { savedRoutes } from "./saved.js";

/** Stops naming the same streets this close, in metres, are one place. */
export const PLACE_METRES = 150;

/** City Hall's `[lon, lat]`: places are measured from it when the rider's location isn't known, so same-named places in different towns can be told apart. */
export const CITY_HALL = [-75.1636, 39.9525];

/** Words a rider types that a stop's name leaves out. */
const IGNORED = new Set(["and", "at"]);

/** SEPTA's abbreviations, with the spelling riders type in full. */
const LONG_FORMS = new Map([
  ["av", "avenue"],
  ["st", "street"],
  ["rd", "road"],
  ["pk", "pike"],
  ["blvd", "boulevard"],
]);
const SHORT_FORMS = new Map([...LONG_FORMS].map(([short, long]) => [long, short]));
// "Ave" appears in a few names beside SEPTA's usual "Av".
SHORT_FORMS.set("ave", "av");

const byName = new Intl.Collator("en", { numeric: true }).compare;

/** The lowercase words of a text, split at anything but a letter or digit. */
const wordsOf = (text) => text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w !== "");

/**
 * What a rider typed, as words to match.
 *
 * @returns lowercase words, "and" and "at" left out; empty when nothing
 *   is left to match.
 */
export function queryWords(query) {
  return typeof query === "string" ? wordsOf(query).filter((w) => !IGNORED.has(w)) : [];
}

/** The ways a name's word may be typed: itself, and the full spelling of an abbreviation. */
const spellings = (word) => (LONG_FORMS.has(word) ? [word, LONG_FORMS.get(word)] : [word]);

/** Whether every typed word starts a word of the name, in any order. */
function matchesWords(typed, nameWords) {
  return typed.length > 0 && typed.every((t) => nameWords.some((w) => spellings(w).some((s) => s.startsWith(t))));
}

/** A route name's words without its "to" ("Broad-Erie to Cheltenham-Ogontz"), which would match any typed "t". */
const routeNameWords = (name) => wordsOf(name).filter((w) => w !== "to");

/**
 * The routes that match what was typed, best first.
 *
 * @param routes phldetours.fyi's `routes.json`.
 * @returns routeBadge()s with `mode` and `name` (the long name, or null),
 *   for the modes the routes list shows: first a label equal to what was
 *   typed, then labels that start with it, then routes whose name matches
 *   word by word; in label order within each. Empty when nothing is typed.
 */
export function matchRoutes(routes, query) {
  const typed = typeof query === "string" ? query.trim().toLowerCase().replace(/\s+/g, " ") : "";
  if (typed === "") return [];
  const words = queryWords(typed);
  const modes = new Set(MODES.map(([mode]) => mode));
  const ranked = [];
  for (const entry of listedOnce(routes)) {
    if (!modes.has(entry.mode)) continue;
    const badge = routeBadge(entry);
    if (badge === null) continue;
    const label = badge.label.trim().toLowerCase().replace(/\s+/g, " ");
    const name = typeof entry.long_name === "string" && entry.long_name.trim() !== "" ? entry.long_name.trim() : null;
    const rank = label === typed ? 0 : label.startsWith(typed) ? 1 : name !== null && matchesWords(words, routeNameWords(name)) ? 2 : null;
    if (rank !== null) ranked.push({ rank, route: { ...badge, mode: entry.mode, name } });
  }
  ranked.sort((a, b) => a.rank - b.rank || byName(a.route.label, b.route.label));
  return ranked.map((r) => r.route);
}

/**
 * A stop's name split into the streets it names and what follows them.
 *
 * @returns `{streets, suffix}`: `streets` the names joined by "&", in
 *   order; `suffix` what follows a " - " or a closing parenthesis ("- 1",
 *   "(midblock)"), with its separator, or "".
 */
export function nameParts(name) {
  const dash = name.indexOf(" - ");
  const paren = /\s*\([^()]*\)\s*$/.exec(name);
  const cut = dash >= 0 ? dash : paren !== null ? paren.index : name.length;
  const streets = name
    .slice(0, cut)
    .split("&")
    .map((s) => s.trim())
    .filter((s) => s !== "");
  return { streets, suffix: name.slice(cut).trim() };
}

/**
 * The streets a place's stops name, in the order most of them use.
 *
 * @param names the stops' names, in `stop_id` order; null for a stop
 *   with no name.
 * @returns nameParts()'s `streets` in that order, a tie going to the
 *   earlier stop; empty when no name names a street.
 */
export function commonStreets(names) {
  const counts = new Map();
  for (const name of names) {
    if (name === null) continue;
    const { streets } = nameParts(name);
    if (streets.length === 0) continue;
    const key = streets.join(" & ");
    const count = counts.get(key);
    counts.set(key, { streets, n: (count?.n ?? 0) + 1 });
  }
  let best = null;
  // A Map keeps the order keys were first set, so the first of equal counts is the earlier stop's.
  for (const count of counts.values()) if (best === null || count.n > best.n) best = count;
  return best?.streets ?? [];
}

/** A text compared without case, punctuation or SEPTA's choice of abbreviation. */
const keyOf = (text) => wordsOf(text).map((w) => SHORT_FORMS.get(w) ?? w).join(" ");

/**
 * The stops grouped into places: those naming the same streets, in either
 * order, each within PLACE_METRES of the others. What follows the streets
 * ("- 2", "(midblock)") doesn't part them: such a stop stands at the same
 * corner, and its own sign keeps its full name.
 *
 * @param entries stopEntries()'s Map; stops with no name or position are
 *   left out, since they can't be found or shown.
 * @returns `[{streets, stops, routes, position, words}]`: `streets`
 *   commonStreets()'s for the place's stops;
 *   `stops` the `stop_id`s; `routes` the route keys of any of them, each
 *   once; `position` the stops' mean `[lon, lat]`; `words` those of every
 *   stop's full name, each once, for matching.
 */
export function places(entries) {
  const byKey = new Map();
  const sorted = [...entries.values()].filter((e) => e.name !== null && e.position !== null).sort((a, b) => (a.stop_id < b.stop_id ? -1 : a.stop_id > b.stop_id ? 1 : 0));
  for (const entry of sorted) {
    const { streets } = nameParts(entry.name);
    if (streets.length === 0) continue;
    const key = streets.map(keyOf).sort().join(" & ");
    const groups = byKey.get(key) ?? [];
    byKey.set(key, groups);
    // Every stop near every other, so a long street of same-named stops doesn't chain into one place.
    const group = groups.find((g) => g.every((member) => metresBetween(member.position, entry.position) <= PLACE_METRES));
    if (group !== undefined) group.push(entry);
    else groups.push([entry]);
  }
  const all = [];
  for (const groups of byKey.values()) {
    for (const group of groups) {
      all.push({
        streets: commonStreets(group.map((e) => e.name)),
        stops: group.map((e) => e.stop_id),
        routes: [...new Set(group.flatMap((e) => e.routes))],
        position: [mean(group.map((e) => e.position[0])), mean(group.map((e) => e.position[1]))],
        words: [...new Set(group.flatMap((e) => wordsOf(e.name)))],
      });
    }
  }
  return all;
}

const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;

/**
 * A place's name with its streets in the order the rider typed them; a
 * street nothing typed matches keeps its place after those that do.
 */
export function placeName(place, query) {
  const typed = queryWords(query);
  const firstTyped = (street) => {
    const words = wordsOf(street);
    const i = typed.findIndex((t) => words.some((w) => spellings(w).some((s) => s.startsWith(t))));
    return i < 0 ? typed.length : i;
  };
  const streets = place.streets.map((street, i) => ({ street, at: firstTyped(street), i }));
  streets.sort((a, b) => a.at - b.at || a.i - b.i);
  return streets.map((s) => s.street).join(" & ");
}

/**
 * The places that match what was typed.
 *
 * @param all places()'s.
 * @param position the rider's `[lon, lat]`, or null when unknown.
 * @returns `[{place, name, metres, fromCityHall}]`, nearest first when
 *   `position` is known, else by name: `name` placeName()'s; `metres` to
 *   the place's position from the rider, or from CITY_HALL when
 *   `position` is null, and then `fromCityHall` is true. Empty when
 *   nothing is left to match.
 */
export function matchPlaces(all, query, position) {
  const typed = queryWords(query);
  if (typed.length === 0) return [];
  const fromCityHall = position === null;
  const from = position ?? CITY_HALL;
  const found = all
    .filter((place) => matchesWords(typed, place.words))
    .map((place) => ({ place, name: placeName(place, query), metres: metresBetween(from, place.position), fromCityHall }));
  found.sort((a, b) => (fromCityHall ? 0 : a.metres - b.metres) || byName(a.name, b.name) || byName(a.place.stops[0], b.place.stops[0]));
  return found;
}

/** The routeBadge()s of the routes the routes list shows, by key. */
function listedBadges(routes) {
  const modes = new Set(MODES.map(([mode]) => mode));
  const badges = new Map();
  for (const entry of listedOnce(routes)) {
    const badge = modes.has(entry.mode) ? routeBadge(entry) : null;
    if (badge !== null) badges.set(entry.key, badge);
  }
  return badges;
}

/** The badges of the routes among `keys`, from listedBadges(), in label order. */
const badgesOf = (keys, badges) => keys.filter((key) => badges.has(key)).map((key) => badges.get(key)).sort((a, b) => byName(a.label, b.label));

/**
 * The saved stops and routes, as search lists them before anything is
 * typed: in the order saved, without any SEPTA's data no longer has, which
 * the opening sheet tells of.
 *
 * @param saved savedFrom()'s, or null when the browser refuses its storage.
 * @param routes phldetours.fyi's `routes.json`, or null while it loads.
 * @param entries stopEntries()'s Map, or null while the stops load: they
 *   then have their saved names alone.
 * @param position the rider's `[lon, lat]`, or null when unknown.
 * @returns `{stops, routes}`: `[{stop_id, name, metres, badges}]`, `metres`
 *   from the rider or null when either's position isn't known, `badges` the
 *   routeBadge()s of the routes listed that stop there, in label order; and
 *   savedRoutes()'s `badges`.
 */
export function savedResults(saved, routes, entries, position) {
  if (saved === null) return { stops: [], routes: [] };
  const badges = routes === null ? new Map() : listedBadges(routes);
  const stops = saved.stops
    .filter(({ id }) => entries === null || entries.has(id))
    .map(({ id, name }) => {
      const entry = entries?.get(id) ?? { name: null, position: null, routes: [] };
      return {
        stop_id: id,
        name: entry.name ?? name ?? "Unnamed stop",
        metres: position === null || entry.position === null ? null : metresBetween(position, entry.position),
        badges: badgesOf(entry.routes, badges),
      };
    });
  return { stops, routes: savedRoutes(saved.routes, routes).badges };
}

/**
 * What search lists for the field's text.
 *
 * @param routes phldetours.fyi's `routes.json`, or null while it loads.
 * @param all places()'s, or null while the stops load.
 * @param position the rider's `[lon, lat]`, or null when unknown.
 * @returns `{typed: false, groups}` when the text is blank: routeGroups()'s,
 *   to pick from. Else `{typed: true, routes, places, placesLoaded}`:
 *   matchRoutes()'s, and matchPlaces()'s each with `badges`, the
 *   routeBadge()s of the routes listed that stop there, in label order;
 *   each list empty while its data loads; `placesLoaded` false until the
 *   places are built.
 */
export function searchView(routes, all, query, position) {
  if (typeof query !== "string" || query.trim() === "") return { typed: false, groups: routes === null ? [] : routeGroups(routes) };
  const badges = routes === null ? new Map() : listedBadges(routes);
  return {
    typed: true,
    routes: routes === null ? [] : matchRoutes(routes, query),
    places: all === null ? [] : matchPlaces(all, query, position).map((found) => ({ ...found, badges: badgesOf(found.place.routes, badges) })),
    placesLoaded: all !== null,
  };
}
