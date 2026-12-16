// Where a route's vehicles sit on its direction's stop diagram (docs/design.md,
// "A vehicle on the diagram is where the map shows it").

import { isOld } from "./capsule.js";
import { METRES_PER_DEGREE_LAT, METRES_PER_DEGREE_LON_AT_EQUATOR } from "./detours.js";
import { positionOf } from "./directions.js";
import { isRunning } from "./times.js";

/** How near, in metres, a vehicle must be to a stretch or a detour's path to sit on it. */
export const MATCH_METRES = 50;

/** Metres from `origin` to `point`, `[x east, y north]`, on a flat approximation: fine across a few hundred metres. */
export function offset([lon0, lat0], [lon, lat]) {
  const east = METRES_PER_DEGREE_LON_AT_EQUATOR * Math.cos((lat0 * Math.PI) / 180);
  return [(lon - lon0) * east, (lat - lat0) * METRES_PER_DEGREE_LAT];
}

const metresTo = (at, point) => Math.hypot(...offset(at, point));

/** How near, in metres, a vehicle the feed says is stopped at a stop must be to it to count as there: the feed sometimes names a stop kilometres off. */
export const AT_STOP_METRES = 50;

/**
 * The stops of a direction a vehicle is at now: the feed says it is
 * STOPPED_AT the stop, and its position, not old, is within AT_STOP_METRES
 * of it.
 *
 * @param vehicles the Worker's vehicles.
 * @param routeId the route's `route_id` in the bus feed.
 * @param direction routeDirections()'s `{direction_id, stops}`.
 * @param now POSIX seconds, to tell an old position.
 * @returns a Set of `stop_id`s.
 */
export function stopsWithVehicle(vehicles, routeId, direction, now) {
  return new Set(vehicles.map((v) => stopIdAt(v, routeId, direction, now)).filter((id) => id !== null));
}

/** The `stop_id` of the direction's stop the vehicle is at, by stopsWithVehicle()'s rule; else null. */
function stopIdAt(vehicle, routeId, direction, now) {
  if (vehicle.route_id !== routeId || vehicle.direction_id !== direction.direction_id || vehicle.current_status !== "STOPPED_AT") return null;
  const stop = (direction.stops ?? []).find((s) => s.stop_id === vehicle.stop_id);
  const position = positionOf(vehicle);
  if (stop?.position == null || position === null || isOld(vehicle.timestamp, now)) return null;
  return metresTo(stop.position, position) <= AT_STOP_METRES ? vehicle.stop_id : null;
}

/**
 * Where a vehicle at a stop sits on the direction's diagram: on that
 * stop's row, so its capsule is beside the stop's "Now".
 *
 * @param vehicle one of `/bus/vehicles`'s.
 * @param routeId the route's `route_id` in the bus feed.
 * @param direction routeDirections()'s `{direction_id, stops}`.
 * @param now POSIX seconds, to tell an old position.
 * @returns `{stop: i}`, on `stops[i]`; or null when the vehicle isn't at
 *   a stop (stopsWithVehicle()), or the direction lists its stop other
 *   than once (a loop), so the row would be a guess.
 */
export function stopPlace(vehicle, routeId, direction, now) {
  const id = stopIdAt(vehicle, routeId, direction, now);
  if (id === null) return null;
  const found = direction.stops.flatMap((s, i) => (s.stop_id === id ? [i] : []));
  return found.length === 1 ? { stop: found[0] } : null;
}

/** Metres from `at` to the nearest point of the segment from `a` to `b`. */
function toSegment(at, a, b) {
  const [ax, ay] = offset(at, a);
  const [bx, by] = offset(at, b);
  const dx = bx - ax;
  const dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length2));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Metres from `at` to the nearest point of any of `paths`; Infinity for none. */
function toPaths(at, paths) {
  let nearest = Infinity;
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) nearest = Math.min(nearest, toSegment(at, path[i - 1], path[i]));
  }
  return nearest;
}

/** The vehicle's trip: the one running trip of the direction with its `trip_id`, else null. */
function tripOf(vehicle, trips, directionId) {
  if (typeof vehicle.trip_id !== "string" || !Array.isArray(trips)) return null;
  const found = trips.filter((t) => t?.trip_id === vehicle.trip_id);
  if (found.length !== 1) return null;
  const [trip] = found;
  return trip.direction_id === directionId && isRunning(trip) ? trip : null;
}

/**
 * The index in `stops` of the trip's next stop: its first listed stop,
 * skipped or not, since a skipped stop still says where along the line the
 * trip is. Null when the trip lists none, or the direction lists that stop
 * other than once.
 */
function nextIndex(trip, stops) {
  const id = trip.stops?.[0]?.stop_id;
  if (typeof id !== "string") return null;
  const found = stops.flatMap((s, i) => (s.stop_id === id ? [i] : []));
  return found.length === 1 ? found[0] : null;
}

/** Whether two candidates share a stop, so neither makes the other unclear. */
const touch = (a, b) => a.from <= b.to && b.from <= a.to;

/**
 * Where a vehicle sits on a direction's stop diagram.
 *
 * It sits on the stretch between two stops, or on a detour's branch, within
 * MATCH_METRES of its position. Stretches before the one leading to its
 * trip's next stop are ruled out, and so is a branch that rejoins before
 * then, since the trip feed lags the position. The nearest wins; a branch
 * only when its path is nearer than every stretch, so where a detour shares
 * the route's street the route's stretch wins. A match is unclear when
 * another candidate within MATCH_METRES shares no stop with it (the route
 * doubles back); then, or with no match, the vehicle sits on the stretch
 * just before its next stop.
 *
 * @param vehicle one of `/bus/vehicles`'s `{trip_id, direction_id, lon, lat}`.
 * @param trips the Worker's `/bus/routes/<route_id>` trips.
 * @param direction routeDirections()'s `{direction_id, stops}`.
 * @param spans diagramSpans()'s spans for the direction.
 * @returns `{stretch: i}`, between `stops[i]` and `stops[i + 1]`;
 *   `{branch: j}`, on `spans[j]`'s branch; or null, on the map only: the
 *   vehicle is of another direction, its position can't be read, its trip
 *   isn't running or listed once, its next stop isn't listed once in the
 *   direction, it hasn't started its trip (its next stop is the first, more
 *   than MATCH_METRES away), or nothing matches and its next stop is the
 *   first or one a detour bypasses.
 */
export function placeVehicle(vehicle, trips, direction, spans) {
  const { stops } = direction;
  if (vehicle.direction_id !== direction.direction_id || !Array.isArray(stops)) return null;
  const at = positionOf(vehicle);
  const trip = at === null ? null : tripOf(vehicle, trips, direction.direction_id);
  const next = trip === null ? null : nextIndex(trip, stops);
  if (next === null) return null;
  if (next === 0) {
    const first = stops[0].position;
    if (first === null || metresTo(at, first) > MATCH_METRES) return null;
  }

  const candidates = [];
  for (let i = Math.max(0, next - 1); i < stops.length - 1; i++) {
    const [a, b] = [stops[i].position, stops[i + 1].position];
    if (a !== null && b !== null) candidates.push({ place: { stretch: i }, from: i, to: i + 1, metres: toSegment(at, a, b) });
  }
  for (const [j, { first, last, paths }] of spans.entries()) {
    if (last >= next - 1) candidates.push({ place: { branch: j }, from: first - 1, to: last + 1, metres: toPaths(at, paths) });
  }

  // The sort keeps stretches ahead of branches as far, so on a tie the route's own street wins.
  const near = candidates.filter((c) => c.metres <= MATCH_METRES).sort((a, b) => a.metres - b.metres);
  if (near.length > 0 && near.every((c) => touch(c, near[0]))) return near[0].place;
  const bypassed = spans.some(({ first, last }) => next >= first && next <= last);
  return next === 0 || bypassed ? null : { stretch: next - 1 };
}
