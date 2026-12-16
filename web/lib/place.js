// A place picked in search: its stops keyed A, B and on, on the map and as signs in the sheet
// (docs/design.md, "Search").

import { metresBetween } from "./nearby.js";
import { commonStreets } from "./search.js";
import { letterKeyId, STREET_ZOOM } from "./stopmap.js";

/** The address's query parameter naming the place's stops, `stop_id`s joined by commas. */
const PARAM = "place";

/** The most stops a place opens with: the Worker's arrivals take at most this many at once. */
export const MAX_PLACE_STOPS = 20;

export const PLACE_SOURCE = "place-keys";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * The place's `stop_id`s in a `location.search`.
 *
 * @returns the ids, each once, in the order given; null when there are
 *   none or more than MAX_PLACE_STOPS, since the page can't show them all.
 */
export function placeParam(search) {
  const text = new URLSearchParams(search).get(PARAM);
  if (text === null) return null;
  const ids = [...new Set(text.split(",").map((id) => id.trim()).filter((id) => id !== ""))];
  return ids.length === 0 || ids.length > MAX_PLACE_STOPS ? null : ids;
}

/** A `location.search` with the place set to the `stop_id`s `ids`, or removed for null; other parameters stay. */
export function withPlace(search, ids) {
  const params = new URLSearchParams(search);
  if (ids === null) params.delete(PARAM);
  else params.set(PARAM, ids.join(","));
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

const byName = new Intl.Collator("en", { numeric: true }).compare;

/**
 * The place's stops as the sheet and map key them.
 *
 * @param ids placeParam()'s.
 * @param entries stopEntries()'s Map.
 * @param position the rider's `[lon, lat]`, or null when unknown.
 * @returns `[{stop_id, letter, name, position, metres}]`: nearest the rider
 *   first when `position` is known, else by name (an unnamed stop last),
 *   then `stop_id`; lettered A, B and on in that order. `metres` is from
 *   the rider, or null. A stop the entries don't list, or list with no
 *   position, is left out: it couldn't be put on the map.
 */
export function placeSigns(ids, entries, position) {
  const known = ids
    .map((id) => entries.get(id))
    .filter((e) => e !== undefined && e.position !== null)
    .map((e) => ({ stop_id: e.stop_id, name: e.name, position: e.position, metres: position === null ? null : metresBetween(position, e.position) }));
  const named = (a, b) => (a.name === null) - (b.name === null) || byName(a.name ?? "", b.name ?? "");
  known.sort((a, b) => (position !== null ? a.metres - b.metres : 0) || named(a, b) || byName(a.stop_id, b.stop_id));
  return known.slice(0, LETTERS.length).map((sign, i) => ({ ...sign, letter: LETTERS[i] }));
}

/**
 * The place's name: the streets its stops name, in the order most of them
 * use, as places() names a place. A link holds only the stops, so this
 * reads the same however the place was opened.
 *
 * @returns the name; the first named stop's whole name when none names a
 *   street; null when no stop has a name.
 */
export function placeTitle(signs) {
  // Ordered as places() orders a place's stops, so a tie goes the same way in search and here.
  const names = [...signs].sort((a, b) => (a.stop_id < b.stop_id ? -1 : a.stop_id > b.stop_id ? 1 : 0)).map((s) => s.name);
  const streets = commonStreets(names);
  if (streets.length > 0) return streets.join(" & ");
  return names.find((n) => n !== null) ?? null;
}

/** The signs' stops as a FeatureCollection for the keys' layer, each with its lettered key's `image`. */
export function placeCollection(t, signs) {
  return {
    type: "FeatureCollection",
    features: signs.map((s) => ({ type: "Feature", geometry: { type: "Point", coordinates: s.position }, properties: { image: letterKeyId(t, s.letter) } })),
  };
}

/** The keys' layer: each stop's mark and lettered key, at every zoom, never hidden by a name. */
export function placeLayers() {
  return [
    {
      id: "place-keys",
      type: "symbol",
      source: PLACE_SOURCE,
      layout: {
        "icon-image": ["get", "image"],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
      },
    },
  ];
}

/**
 * How the map frames the place: at street scale on its one stop, else on
 * all of them, no closer than street scale.
 *
 * @returns `{center, zoom}`, `{bounds: [[west, south], [east, north]],
 *   maxZoom}`, or null for no signs.
 */
export function placeFrame(signs) {
  if (signs.length === 0) return null;
  if (signs.length === 1) return { center: signs[0].position, zoom: STREET_ZOOM };
  const lons = signs.map((s) => s.position[0]);
  const lats = signs.map((s) => s.position[1]);
  return {
    bounds: [
      [Math.min(...lons), Math.min(...lats)],
      [Math.max(...lons), Math.max(...lats)],
    ],
    maxZoom: STREET_ZOOM,
  };
}
