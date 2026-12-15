/** The routes and stops near the rider: which, in what order, their keys, and the rider's mark (DESIGN.md, "Near you"). */

import { listedOnce, routeBadge } from "./routes.js";
import { NO_LIVE_DATA, rowDisplay, stopRows } from "./stop.js";

/** The most stops listed near the rider; one key letter each. */
export const NEARBY_COUNT = 8;
/** A stop this close, in metres, is near. */
export const NEAR_METRES = 400;
/** With no stop near, this many of the nearest are listed instead. */
export const FALLBACK_COUNT = 3;
/** Past this distance, in metres, a stop is not listed at all. */
export const FARTHEST_METRES = 3000;

const EARTH_METRES = 6_371_008.8;
const FEET_PER_METRE = 1 / 0.3048;
const FEET_PER_MILE = 5280;
const radians = (degrees) => (degrees * Math.PI) / 180;

/** The great-circle distance in metres between two `[lon, lat]` points. */
export function metresBetween([lon1, lat1], [lon2, lat2]) {
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_METRES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Whether every route a stop lists has no live data, as at a metro station. */
const noLiveTimes = (entry) => entry.routes.length > 0 && entry.routes.every((key) => NO_LIVE_DATA.has(key));

/**
 * The stops to list near the rider, nearest first, then those with no
 * live times.
 *
 * @param entries stopEntries()'s Map; stops with no position are skipped.
 * @param position the rider's `[lon, lat]`.
 * @returns `[{stop_id, key, metres, position}]`, `key` "A" onward in list
 *   order: up to NEARBY_COUNT within NEAR_METRES; else up to
 *   FALLBACK_COUNT within FARTHEST_METRES; else empty. A stop whose routes
 *   all lack live data keeps its place in the cut but is listed after the
 *   rest. Equal distances are ordered by `stop_id`, so the keys don't
 *   change between identical fixes.
 */
export function nearbyStops(entries, position) {
  const all = [];
  for (const entry of entries.values()) {
    if (entry.position === null) continue;
    const metres = metresBetween(position, entry.position);
    if (metres <= FARTHEST_METRES) all.push({ entry, metres });
  }
  all.sort((a, b) => a.metres - b.metres || (a.entry.stop_id < b.entry.stop_id ? -1 : a.entry.stop_id > b.entry.stop_id ? 1 : 0));
  const near = all.filter((s) => s.metres <= NEAR_METRES);
  const cut = near.length > 0 ? near.slice(0, NEARBY_COUNT) : all.slice(0, FALLBACK_COUNT);
  const listed = [...cut.filter((s) => !noLiveTimes(s.entry)), ...cut.filter((s) => noLiveTimes(s.entry))];
  return listed.map((s, i) => ({ stop_id: s.entry.stop_id, key: String.fromCharCode(65 + i), metres: s.metres, position: s.entry.position }));
}

/**
 * The routes to list near the rider, by each route's nearest stop that
 * lists it, then those with no live data.
 *
 * @param entries stopEntries()'s Map; stops with no position are skipped.
 * @param position the rider's `[lon, lat]`.
 * @returns `[{key, metres}]`: every route with a stop within NEAR_METRES;
 *   else the nearest FALLBACK_COUNT within FARTHEST_METRES; else empty.
 *   A route with no live data keeps its place in the cut but is listed
 *   after the rest. Equal distances are ordered by key, so the order
 *   doesn't change between identical fixes.
 */
export function nearbyRoutes(entries, position) {
  const nearest = new Map();
  for (const entry of entries.values()) {
    if (entry.position === null) continue;
    const metres = metresBetween(position, entry.position);
    if (metres > FARTHEST_METRES) continue;
    for (const key of entry.routes) if (!(nearest.get(key) <= metres)) nearest.set(key, metres);
  }
  const all = [...nearest].map(([key, metres]) => ({ key, metres }));
  all.sort((a, b) => a.metres - b.metres || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const near = all.filter((r) => r.metres <= NEAR_METRES);
  const cut = near.length > 0 ? near : all.slice(0, FALLBACK_COUNT);
  return [...cut.filter((r) => !NO_LIVE_DATA.has(r.key)), ...cut.filter((r) => NO_LIVE_DATA.has(r.key))];
}

/**
 * Each of a route's directions with its stop nearest the rider, however
 * far: a one-way pair or a loop's end can put it past NEAR_METRES.
 *
 * @param directions routeDirections()'s, or null or undefined while the
 *   route's file is missing.
 * @param position the rider's `[lon, lat]`.
 * @returns null without directions; else the directions in order, each
 *   with `stop` `{stop_id, name, position, metres}`, or null when none of
 *   its stops has a position. Equal distances go to the lower `stop_id`.
 */
export function directionsNear(directions, position) {
  if (directions === null || directions === undefined) return null;
  return directions.map(({ stops, ...direction }) => {
    let stop = null;
    for (const s of stops ?? []) {
      if (s.position === null) continue;
      const metres = metresBetween(position, s.position);
      if (stop === null || metres < stop.metres || (metres === stop.metres && s.stop_id < stop.stop_id)) {
        stop = { stop_id: s.stop_id, name: s.name, position: s.position, metres };
      }
    }
    return { ...direction, stop };
  });
}

/** The stops Near you's items read times at: each listed route's directions' nearest, each once. */
export function nearbyItemStopIds(listed, directions, position) {
  const ids = new Set();
  for (const { key } of listed) for (const d of directionsNear(directions.get(key), position) ?? []) if (d.stop !== null) ids.add(d.stop.stop_id);
  return [...ids];
}

/**
 * Near you's route items, closed: each route's badge and a line per
 * direction.
 *
 * @param listed nearbyRoutes()'s.
 * @param position the rider's `[lon, lat]`.
 * @param routes phldetours.fyi's `routes.json`.
 * @param directions a Map from route key to routeDirections()'s, or null
 *   when that route's file can't be read; a key not in it is loading.
 * @param detours a Map from route key to its file's `detours`.
 * @param arrivals `/bus/arrivals`'s `arrivals` at nearbyItemStopIds().
 * @param timesKnown whether those arrivals have come, as rowDisplay() takes it.
 * @param positioned the `vehicle_id`s with a position on the map.
 * @param {Date} now
 * @returns `[{key, badge, state, lines}]` in `listed`'s order: `state`
 *   "loading", "failed" or "ready"; `lines` (empty unless ready) as
 *   `[{direction_id, destination, compass, stop_id, distance, display,
 *   closed}]`, `display` rowDisplay()'s at that direction's nearest stop
 *   and `closed` whether a closure is near it. A route routes.json
 *   doesn't list once is left out; a direction with no placed stop is
 *   left off.
 */
export function nearbyItems({ listed, position, routes, directions, detours, arrivals, timesKnown, positioned, now }) {
  const badges = new Map(listedOnce(routes).map((r) => [r.key, routeBadge(r)]));
  return listed.flatMap(({ key }) => {
    const badge = badges.get(key);
    if (!badge) return [];
    if (!directions.has(key)) return [{ key, badge, state: "loading", lines: [] }];
    const near = directionsNear(directions.get(key), position);
    if (near === null) return [{ key, badge, state: "failed", lines: [] }];
    const lines = near.filter((d) => d.stop !== null).map((d) => {
      const rows = stopRows({ stopId: d.stop.stop_id, position: d.stop.position, keys: [key], routes, directions, detours, arrivals, positioned, now });
      const row = rows.find((r) => r.direction_id === d.direction_id) ?? null;
      return {
        direction_id: d.direction_id,
        destination: d.destination,
        compass: d.compass,
        stop_id: d.stop.stop_id,
        distance: distanceLabel(d.stop.metres),
        display: row === null ? null : rowDisplay(row, now.getTime() / 1000, timesKnown),
        closed: row !== null && row.closures.length > 0,
      };
    });
    return [{ key, badge, state: "ready", lines }];
  });
}

/** The vertices of the accuracy disc's outline. */
const DISC_STEPS = 48;

/** The point `metres` from `[lon, lat]` along `bearing` radians from north. */
function offset([lon, lat], metres, bearing) {
  const d = metres / EARTH_METRES;
  const lat1 = radians(lat);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(bearing));
  const lon2 = radians(lon) + Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return [(lon2 * 180) / Math.PI, (lat2 * 180) / Math.PI];
}

/**
 * The rider's mark as a FeatureCollection: the accuracy disc, then the
 * point.
 *
 * @param position the rider's `[lon, lat]`, or null for an empty collection.
 * @param accuracy the fix's accuracy radius in metres; no disc when it
 *   isn't a positive number.
 * @returns a Polygon with `part: "accuracy"` (DISC_STEPS vertices, closed)
 *   and a Point with `part: "rider"`.
 */
export function riderCollection(position, accuracy) {
  if (position === null) return { type: "FeatureCollection", features: [] };
  const features = [];
  if (Number.isFinite(accuracy) && accuracy > 0) {
    const ring = Array.from({ length: DISC_STEPS }, (_, i) => offset(position, accuracy, (2 * Math.PI * i) / DISC_STEPS));
    ring.push(ring[0]);
    features.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: { part: "accuracy" } });
  }
  features.push({ type: "Feature", geometry: { type: "Point", coordinates: position }, properties: { part: "rider" } });
  return { type: "FeatureCollection", features };
}

/**
 * The listed stops' keys as a FeatureCollection, A drawn on top.
 *
 * @param listed nearbyStops()'s.
 * @returns Points with `key` (the letter) and `order` (its place, for a
 *   sort key that puts A last, so on top).
 */
export function nearbyKeyCollection(listed) {
  const features = listed.map((s, i) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: s.position },
    properties: { key: s.key, order: listed.length - i },
  }));
  return { type: "FeatureCollection", features };
}

/**
 * How the map frames the rider and the listed stops.
 *
 * @param position the rider's `[lon, lat]`.
 * @param listed nearbyStops()'s.
 * @returns `{center, zoom}` at `streetZoom` when none is listed; else
 *   `{bounds: [[west, south], [east, north]], maxZoom}`.
 */
export function nearbyFrame(position, listed, { streetZoom, maxZoom }) {
  if (listed.length === 0) return { center: position, zoom: streetZoom };
  const lons = [position[0], ...listed.map((s) => s.position[0])];
  const lats = [position[1], ...listed.map((s) => s.position[1])];
  return {
    bounds: [
      [Math.min(...lons), Math.min(...lats)],
      [Math.max(...lons), Math.max(...lats)],
    ],
    maxZoom,
  };
}

export const RIDER_SOURCE = "rider";
export const NEARBY_KEYS_SOURCE = "nearby-keys";
export const RIDER_LAYER = "rider";

/** The rider's ring, in CSS pixels: its centre's radius, the ring's width, and the casing past it. */
export const RIDER_RADIUS = 6;
export const RIDER_RING = 3;
export const RIDER_CASING = 1.5;

/**
 * The layers of the rider's mark (riderCollection()'s): the accuracy disc,
 * then an ink ring around a sheet-coloured centre, cased in the land's
 * colour so it stands off the streets.
 */
export function riderLayers(t) {
  const rider = ["==", ["get", "part"], "rider"];
  return [
    { id: "rider-accuracy", type: "fill", source: RIDER_SOURCE, filter: ["==", ["get", "part"], "accuracy"], paint: { "fill-color": t.youHalo } },
    {
      id: "rider-casing",
      type: "circle",
      source: RIDER_SOURCE,
      filter: rider,
      paint: { "circle-radius": RIDER_RADIUS + RIDER_RING + RIDER_CASING, "circle-color": t.halo, "circle-pitch-alignment": "map" },
    },
    {
      id: RIDER_LAYER,
      type: "circle",
      source: RIDER_SOURCE,
      filter: rider,
      paint: {
        "circle-radius": RIDER_RADIUS,
        "circle-color": t.sheet,
        "circle-stroke-width": RIDER_RING,
        "circle-stroke-color": t.ink,
        "circle-pitch-alignment": "map",
      },
    },
  ];
}

/**
 * The layer of the listed stops' keys (nearbyKeyCollection()'s): each
 * stop's mark and lettered key, at every zoom, never hidden by a name,
 * A on top.
 *
 * @param keyIdPrefix letterKeyId() with an empty letter: the id each
 *   stop's letter completes.
 */
export function nearbyKeyLayers(keyIdPrefix) {
  return [
    {
      id: "nearby-keys",
      type: "symbol",
      source: NEARBY_KEYS_SOURCE,
      layout: {
        "icon-image": ["concat", keyIdPrefix, ["get", "key"]],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
        "symbol-sort-key": ["get", "order"],
      },
    },
  ];
}

/**
 * The listed stop a tap on the map picks.
 *
 * A key the tap lands on wins, A first, since A is drawn on top; else,
 * when `reach` is above 0, the stop whose key or square is nearest the
 * tap within `reach`.
 *
 * @param listed nearbyStops()'s.
 * @param project from `[lon, lat]` to `{x, y}` on the screen.
 * @param point the tap, `{x, y}`.
 * @param keyOffset how far a key's centre sits right of and above its
 *   stop, in CSS pixels.
 * @param keyHalf half a key's side, its outline included.
 * @param reach the farthest a tap may be from a key's centre or a stop.
 * @returns the stop's `stop_id`, or null.
 */
export function tappedStop(listed, project, point, { keyOffset, keyHalf, reach }) {
  const marks = listed.map((s) => {
    const stop = project(s.position);
    return { stop_id: s.stop_id, stop, key: { x: stop.x + keyOffset, y: stop.y - keyOffset } };
  });
  const on = marks.find(({ key }) => Math.abs(point.x - key.x) <= keyHalf && Math.abs(point.y - key.y) <= keyHalf);
  if (on !== undefined) return on.stop_id;
  if (reach <= 0) return null;
  let best = null;
  let bestDistance = Infinity;
  for (const { stop_id, stop, key } of marks) {
    // Strictly nearer, so on a tie the stop drawn on top wins.
    const distance = Math.min(Math.hypot(point.x - key.x, point.y - key.y), Math.hypot(point.x - stop.x, point.y - stop.y));
    if (distance <= reach && distance < bestDistance) {
      best = stop_id;
      bestDistance = distance;
    }
  }
  return best;
}

/** The times a stop's sign shows on a row: the next, and one after it. */
export const signDisplay = (display) => ({ ...display, later: display.later.slice(0, 1) });

/**
 * A distance in metres as the rider reads it.
 *
 * @returns "40 ft", rounded to 10 ft, under 1,000 ft ("0 ft" never shows,
 *   the least is "10 ft"); from there "0.2 mi", to a tenth of a mile.
 */
export function distanceLabel(metres) {
  const feet = metres * FEET_PER_METRE;
  if (feet >= 995) return `${(feet / FEET_PER_MILE).toFixed(1)} mi`;
  return `${Math.max(10, Math.round(feet / 10) * 10)} ft`;
}
