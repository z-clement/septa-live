// The vehicle panel's map: the trip's way ahead and the way behind it
// (docs/design.md, "The vehicle panel").

import { diagramSpans } from "./detours.js";
import { positionOf } from "./directions.js";
import { offset, placeVehicle } from "./placement.js";
import { leadingLayers } from "./route.js";
import { FRAME_MAX_ZOOM, STREET_ZOOM } from "./stopmap.js";
import { currentTrip, goesOn, tripKey } from "./vehicle.js";

/** How near, in metres, a stop must be to a piece of a route's line to count as on it. */
export const STOP_ON_LINE_METRES = 40;

export const VEHICLE_LINES_SOURCE = "vehicle-lines";

/** The index in `stops` of `stopId` when it is listed once, else null. */
function indexOnce(stops, stopId) {
  const found = stops.flatMap((s, i) => (s.stop_id === stopId ? [i] : []));
  return found.length === 1 ? found[0] : null;
}

/** A cut at stop `k`, or null when it has no position. */
function atStop(stops, k) {
  const at = stops[k]?.position ?? null;
  return at === null ? null : { lo: k, hi: k, at };
}

/**
 * Where the trip's way ahead starts and ends along its direction's stops.
 *
 * It starts at the vehicle where placeVehicle() puts it on a stretch. On a
 * detour's branch, or with a next stop a detour bypasses, it starts where
 * the detour rejoins; with no place, at the trip's next stop. It ends at
 * the trip's last listed stop, or at the direction's end when that is the
 * direction's last stop or the trip goes on past it, so the line's own
 * end past the last stop isn't left behind.
 *
 * @param vehicle one of `/bus/vehicles`' vehicles.
 * @param trip currentTrip()'s.
 * @param direction routeDirections()'s entry for the trip's direction.
 * @param spans diagramSpans()'s for the direction.
 * @param later goesOn() of the trip.
 * @returns `{from, to}`, each a cut `{lo, hi, at}`: between `stops[lo]`
 *   and `stops[hi]`, at `[lon, lat]`; `to` null for the direction's end.
 *   Null when it can't be told: the trip's next or last stop isn't listed
 *   once in the direction, or a stop the cut needs has no position.
 */
export function wayAhead({ vehicle, trip, direction, spans, later }) {
  const stops = Array.isArray(direction.stops) ? direction.stops : [];
  const listed = (Array.isArray(trip.stops) ? trip.stops : []).filter((s) => typeof s?.stop_id === "string");
  if (listed.length === 0) return null;
  const last = indexOnce(stops, listed.at(-1).stop_id);
  if (last === null) return null;

  const place = placeVehicle(vehicle, [trip], direction, spans);
  let from;
  if (place?.stretch !== undefined) {
    from = { lo: place.stretch, hi: place.stretch + 1, at: positionOf(vehicle) };
  } else {
    const next = place?.branch !== undefined ? spans[place.branch].first : indexOnce(stops, listed[0].stop_id);
    if (next === null) return null;
    const bypass = spans.find(({ first, last: end }) => next >= first && next <= end);
    from = atStop(stops, bypass === undefined ? next : bypass.last + 1);
  }
  const toEnd = later || last === stops.length - 1;
  const to = toEnd ? null : atStop(stops, last);
  if (from === null || (!toEnd && to === null)) return null;
  return { from, to };
}

/** Each point's distance along `line`, in metres from its start. */
function measures(line) {
  const out = [0];
  for (let i = 1; i < line.length; i++) out.push(out[i - 1] + Math.hypot(...offset(line[i - 1], line[i])));
  return out;
}

/**
 * The point of `line` nearest `at` between the distances `lo` and `hi`.
 *
 * @returns `{m, metres}`: its distance along the line and from `at`; null
 *   when the line has no stretch there.
 */
function nearest(line, along, at, lo, hi) {
  let best = null;
  for (let i = 1; i < line.length; i++) {
    const [m0, m1] = [along[i - 1], along[i]];
    if (m1 < lo || m0 > hi) continue;
    const [ax, ay] = offset(at, line[i - 1]);
    const [bx, by] = offset(at, line[i]);
    const [dx, dy] = [bx - ax, by - ay];
    const length = m1 - m0;
    const tLo = length === 0 ? 0 : Math.max(0, (lo - m0) / length);
    const tHi = length === 0 ? 0 : Math.min(1, (hi - m0) / length);
    const square = dx * dx + dy * dy;
    const t = Math.min(tHi, Math.max(tLo, square === 0 ? 0 : -(ax * dx + ay * dy) / square));
    const metres = Math.hypot(ax + t * dx, ay + t * dy);
    if (best === null || metres < best.metres) best = { m: m0 + t * length, metres };
  }
  return best;
}

/**
 * Where the direction's stops lie along a piece: each in order, searched
 * only past the one before, so a line that doubles back matches each stop
 * on its own pass.
 *
 * @returns `[{k, m}]`: the stop's index and its distance along the line,
 *   for each stop within STOP_ON_LINE_METRES of it.
 */
function stopsAlong(line, along, stops) {
  const knots = [];
  let from = 0;
  for (const [k, stop] of stops.entries()) {
    if (stop.position === null) continue;
    const found = nearest(line, along, stop.position, from, along.at(-1));
    if (found !== null && found.metres <= STOP_ON_LINE_METRES) {
      knots.push({ k, m: found.m });
      from = found.m;
    }
  }
  return knots;
}

/** A cut's distance along the piece: 0 when the piece holds only stops past it, the piece's length when only stops before. */
function cutAlong(line, along, knots, { lo, hi, at }) {
  const before = knots.findLast((n) => n.k <= lo);
  const after = knots.find((n) => n.k >= hi);
  if (before === undefined) return 0;
  if (after === undefined) return along.at(-1);
  return nearest(line, along, at, before.m, after.m)?.m ?? before.m;
}

/** The part of `line` between the distances `m0` and `m1`, or null when it is a point. */
function slice(line, along, m0, m1) {
  if (!(m1 > m0)) return null;
  const pointAt = (m) => {
    const found = along.findIndex((x) => x >= m);
    // Rounding can put the piece's own end a hair past its last distance.
    const i = found === -1 ? line.length - 1 : Math.max(1, found);
    const [a, b] = [line[i - 1], line[i]];
    const share = along[i] === along[i - 1] ? 0 : (m - along[i - 1]) / (along[i] - along[i - 1]);
    return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
  };
  const inside = line.filter((_, i) => along[i] > m0 && along[i] < m1);
  return [pointAt(m0), ...inside, pointAt(m1)];
}

/**
 * The trip's direction's line, cut into the way ahead and the way behind.
 *
 * Each piece is cut by where the direction's stops lie along it. A piece
 * that holds no stop of the direction is behind, since nothing says the
 * trip runs on it; rare pieces are left whole.
 *
 * @param lines routeLines()'s for the trip's route.
 * @param direction routeDirections()'s entry for the trip's direction.
 * @param way wayAhead()'s, or null: then every usual piece is ahead.
 * @returns a FeatureCollection of LineStrings with `direction_id`, `rare`
 *   and `ahead`.
 */
export function tripLines(lines, direction, way) {
  const stops = Array.isArray(direction.stops) ? direction.stops : [];
  const features = [];
  const add = (coordinates, rare, ahead) =>
    features.push({ type: "Feature", geometry: { type: "LineString", coordinates }, properties: { direction_id: direction.direction_id, rare, ahead } });
  for (const f of lines.features) {
    if (f.properties.direction_id !== direction.direction_id) continue;
    const line = f.geometry.coordinates;
    if (f.properties.rare || way === null) {
      add(line, f.properties.rare, !f.properties.rare);
      continue;
    }
    const along = measures(line);
    const knots = stopsAlong(line, along, stops);
    if (knots.length === 0) {
      add(line, false, false);
      continue;
    }
    const start = cutAlong(line, along, knots, way.from);
    const end = way.to === null ? along.at(-1) : cutAlong(line, along, knots, way.to);
    const parts = [
      [0, start, false],
      [start, end, true],
      [Math.max(start, end), along.at(-1), false],
    ];
    for (const [m0, m1, ahead] of parts) {
      const part = slice(line, along, m0, m1);
      if (part !== null) add(part, false, ahead);
    }
  }
  return { type: "FeatureCollection", features };
}

/** The route's pieces in other directions than `directionId`, none of them ahead: where the route's other vehicles run. */
function otherDirections(lines, directionId) {
  return lines.features
    .filter((f) => f.properties.direction_id !== directionId)
    .map((f) => ({ type: "Feature", geometry: f.geometry, properties: { direction_id: f.properties.direction_id, rare: f.properties.rare, ahead: false } }));
}

/**
 * The open vehicle's trip on the map: its direction's line cut into the
 * way ahead and the way behind (tripLines), over the route's other
 * direction, which is drawn like the way behind.
 *
 * @param vehicle one of `/bus/vehicles`' vehicles.
 * @param trips `/bus/vehicles/<vehicle_id>/trips`' trips.
 * @param feedTime their `feed_timestamp`.
 * @param routes phldetours.fyi's `routes.json`.
 * @param directions a Map from route key to routeDirections()'s, or null
 *   when that route's file can't be read.
 * @param lines a Map from route key to routeLines()'s, or null likewise.
 * @param detours a Map from route key to its file's `detours`.
 * @param {Date} now
 * @param riderStop the `stop_id` the panel was opened from, or null.
 * @returns `{key, direction_id, collection, stops}`: `stops`
 *   stopsToRider()'s. Null when there is no current trip, its route isn't
 *   in routes.json once, its file isn't loaded or can't be read, or it
 *   doesn't list the trip's direction.
 */
export function vehicleLines({ vehicle, trips, feedTime, routes, directions, lines, detours, now, riderStop = null }) {
  const trip = currentTrip(trips, vehicle);
  const key = trip === null ? null : tripKey(trip, routes);
  const listed = key === null ? null : directions.get(key) ?? null;
  const pieces = key === null ? null : lines.get(key) ?? null;
  const direction = listed?.find((d) => d.direction_id === trip.direction_id) ?? null;
  if (direction === null || pieces === null) return null;
  const spans = diagramSpans(detours.get(key), direction, now);
  const way = wayAhead({ vehicle, trip, direction, spans, later: goesOn(trip, listed, feedTime) });
  const own = tripLines(pieces, direction, way).features;
  return {
    key,
    direction_id: direction.direction_id,
    collection: { type: "FeatureCollection", features: [...otherDirections(pieces, direction.direction_id), ...own] },
    stops: stopsToRider({ trip, direction, spans, riderStop }),
  };
}

/**
 * The stops the trip still serves before the rider's stop, so the rider
 * can count them on the map.
 *
 * @param trip currentTrip()'s.
 * @param direction routeDirections()'s entry for the trip's direction.
 * @param spans diagramSpans()'s for the direction.
 * @param riderStop the `stop_id` the panel was opened from, or null.
 * @returns a FeatureCollection of Points with `stop_id`, in the trip's
 *   order up to the first visit to `riderStop`; empty without one, or when
 *   the trip doesn't list it. A stop the trip skips or a detour bypasses
 *   is left off, as is one not listed once in the direction or without a
 *   position.
 */
export function stopsToRider({ trip, direction, spans, riderStop }) {
  const visits = (Array.isArray(trip.stops) ? trip.stops : []).filter((s) => typeof s?.stop_id === "string");
  const riderAt = riderStop === null ? -1 : visits.findIndex((s) => s.stop_id === riderStop);
  const stops = Array.isArray(direction.stops) ? direction.stops : [];
  const features = visits.slice(0, Math.max(riderAt, 0)).flatMap((s) => {
    const k = s.schedule_relationship === "SKIPPED" ? null : indexOnce(stops, s.stop_id);
    if (k === null || stops[k].position === null || spans.some(({ first, last }) => k >= first && k <= last)) return [];
    return [{ type: "Feature", geometry: { type: "Point", coordinates: stops[k].position }, properties: { stop_id: s.stop_id } }];
  });
  return { type: "FeatureCollection", features };
}

export const WAY_STOPS_SOURCE = "vehicle-way-stops";
/** The stops before the rider's: smaller than a stop's square, which marks the rider's own. */
export const WAY_STOP_SIDE = 6;
/** From street scale, where the stops stand apart enough to count. */
export const WAY_STOP_ZOOM = 15;

const SEP = "|";

/** The image id of a stop before the rider's: a sheet-coloured square keyed in the route's colour. */
export const wayStopId = (t, route) => ["waystop", t.sheet, route.color ?? t.ink].join(SEP);

/** Read a stop before the rider's image id back: `{kind: "waystop", fill, edge}`, or null for any other id. */
export function parseWayStopId(id) {
  const [kind, ...parts] = id.split(SEP);
  return kind === "waystop" && parts.length === 2 ? { kind, fill: parts[0], edge: parts[1] } : null;
}

/** The stops before the rider's (stopsToRider()'s) on the open vehicle's way ahead, from WAY_STOP_ZOOM. */
export function wayStopLayers(t, route) {
  return [
    {
      id: "vehicle-way-stops",
      type: "symbol",
      source: WAY_STOPS_SOURCE,
      minzoom: WAY_STOP_ZOOM,
      layout: { "icon-image": wayStopId(t, route), "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-rotation-alignment": "viewport" },
    },
  ];
}

/**
 * How the map frames the open vehicle: on it and the rider's stop, else on
 * it at street scale.
 *
 * @param position the vehicle's `[lon, lat]`, or null.
 * @param stop the rider's stop's `[lon, lat]`, or null.
 * @returns null when the vehicle's position is unknown; `{center, zoom}`
 *   at STREET_ZOOM without a stop; else `{bounds: [[west, south], [east,
 *   north]], maxZoom}`.
 */
export function vehicleFrame(position, stop) {
  if (position === null) return null;
  if (stop === null) return { center: position, zoom: STREET_ZOOM };
  return {
    bounds: [
      [Math.min(position[0], stop[0]), Math.min(position[1], stop[1])],
      [Math.max(position[0], stop[0]), Math.max(position[1], stop[1])],
    ],
    maxZoom: FRAME_MAX_ZOOM,
  };
}

/** How near, in CSS pixels, a followed vehicle comes to the map's edge before the map glides to it. */
export const FOLLOW_EDGE = 60;

/**
 * Whether a followed vehicle is near enough the edge of the map's clear
 * area, or past it, for the map to glide to it.
 *
 * @param point the vehicle on the screen, `{x, y}` in CSS pixels from the
 *   map's top left.
 * @param size the map's `{width, height}`.
 * @param padding `{top, right, bottom, left}`: what covers the map's edges.
 */
export function nearEdge(point, size, padding) {
  return (
    point.x < padding.left + FOLLOW_EDGE ||
    point.x > size.width - padding.right - FOLLOW_EDGE ||
    point.y < padding.top + FOLLOW_EDGE ||
    point.y > size.height - padding.bottom - FOLLOW_EDGE
  );
}

/** The open vehicle's trip's layers: the way ahead leads, in the route's colour and cased; the way behind steps back under it. */
export function vehicleLineLayers(t, route) {
  return leadingLayers(t, "vehicle-route", VEHICLE_LINES_SOURCE, route, ["get", "ahead"]);
}
