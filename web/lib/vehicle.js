// The vehicle panel's sign and its trip's stops still ahead (docs/design.md, "The vehicle panel").

import { isOld } from "./capsule.js";
import { noticeWords, runIndex } from "./detours.js";
import { listedOnce, routeBadge } from "./routes.js";
import { keysByRouteId } from "./stop.js";
import { isRunning, timeLabel, visitTime } from "./times.js";
import { stopsBefore } from "./timetable.js";

/** The address's query parameter naming the vehicle in the panel, a `vehicle_id`. */
const PARAM = "vehicle";

/** The `vehicle_id` in the panel in a `location.search`, or null when there is none. */
export function vehicleParam(search) {
  const id = new URLSearchParams(search).get(PARAM);
  return id === null || id === "" ? null : id;
}

/** A `location.search` with the vehicle in the panel set to `id`, or removed for null; other parameters stay. */
export function withVehicle(search, id) {
  const params = new URLSearchParams(search);
  if (id === null) params.delete(PARAM);
  else params.set(PARAM, id);
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

/**
 * The open vehicle: its entry in the feed, else, once the feed has
 * dropped it, the entry last seen while it was open.
 *
 * @param vehicles the Worker's vehicles.
 * @param last this function's previous result, or null; one for another
 *   vehicle is ignored.
 * @returns the vehicle, with `gone: true` when the feed no longer lists
 *   it; or null when the feed hasn't listed it since it was opened.
 */
export function keptVehicle(vehicles, id, last) {
  const live = vehicles.find((v) => v.vehicle_id === id);
  if (live !== undefined) return live;
  if (last === null || last.vehicle_id !== id) return null;
  return last.gone === true ? last : { ...last, gone: true };
}

/** How a vehicle of each mode is named; the metro is in neither live feed. */
const MODE_WORDS = new Map([
  ["bus", "Bus"],
  ["trolley", "Trolley"],
  ["trackless", "Trackless trolley"],
]);

/**
 * The vehicle panel's sign and the vehicle's name under it.
 *
 * @param vehicle one of `/bus/vehicles`' vehicles.
 * @param routes phldetours.fyi's `routes.json`.
 * @param directions routeDirections() of the vehicle's route, or null
 *   when its file can't be read.
 * @returns `{key, badge, direction, fleet}`: `key` and `badge`
 *   (routeBadge()'s) null when the vehicle has no trip or its route isn't
 *   in the bus feed's routes once with a label; `direction` the
 *   direction its position names (`{direction_id, name, destination,
 *   compass}`, as routeDirections() gives them), or null when it isn't
 *   listed; `fleet` the mode and fleet number ("Bus 3237"), "Vehicle"
 *   for a vehicle whose mode isn't known.
 */
export function vehicleSign(vehicle, routes, directions) {
  const byId = vehicle.trip_id === null ? null : keysByRouteId(routes).get(vehicle.route_id);
  const entry = byId === undefined || byId === null ? null : listedOnce(routes).find((r) => r.key === byId);
  const badge = entry ? routeBadge(entry) : null;
  const key = badge === null ? null : byId;
  const listed = key === null ? null : directions?.find((d) => d.direction_id === vehicle.direction_id) ?? null;
  const direction =
    listed === null ? null : { direction_id: listed.direction_id, name: listed.name, destination: listed.destination, compass: listed.compass };
  const word = (key === null ? null : MODE_WORDS.get(entry.mode)) ?? "Vehicle";
  return { key, badge, direction, fleet: `${word} ${vehicle.vehicle_id}` };
}

const SECONDS_PER_MINUTE = 60;

/**
 * How old a vehicle's position is: "Position 2 s old", "Position 1 min
 * old", or, once old (isOld), "Last position 6 min ago".
 *
 * @param timestamp the position's time, POSIX seconds, or null.
 * @param now POSIX seconds.
 * @returns `{text, old}`. A position with no time is old, and says its
 *   time isn't known. One ahead of the device's clock reads as 0 s.
 */
export function positionLabel(timestamp, now) {
  if (!Number.isFinite(timestamp)) return { text: "Position time not known", old: true };
  const age = Math.max(0, Math.floor(now - timestamp));
  const minutes = Math.floor(age / SECONDS_PER_MINUTE);
  if (isOld(timestamp, now)) return { text: `Last position ${minutes} min ago`, old: true };
  return { text: age < SECONDS_PER_MINUTE ? `Position ${age} s old` : `Position ${minutes} min old`, old: false };
}

/**
 * The trip the vehicle is on now: the one its position names, since a
 * trip update naming the vehicle may be its next.
 *
 * The trip feed keeps a stop for a while after the vehicle has passed it,
 * so the trip's stops start at the one the position names (the stop the
 * vehicle is at or heading to), when the trip lists that stop once.
 *
 * @param trips `/bus/vehicles/<vehicle_id>/trips`' trips.
 * @returns the trip, its stops from the vehicle's own on; all of them when
 *   the position names no stop, or one the trip lists twice or not at all.
 *   Null when the position names no trip, the feed has no update for it,
 *   or it isn't running (isRunning).
 */
export function currentTrip(trips, vehicle) {
  if (vehicle.trip_id === null) return null;
  const trip = (Array.isArray(trips) ? trips : []).find((t) => t?.trip_id === vehicle.trip_id);
  if (trip === undefined || !isRunning(trip)) return null;
  const stops = Array.isArray(trip.stops) ? trip.stops : [];
  const at = typeof vehicle.stop_id === "string" ? stops.flatMap((s, i) => (s?.stop_id === vehicle.stop_id ? [i] : [])) : [];
  return at.length === 1 && at[0] > 0 ? { ...trip, stops: stops.slice(at[0]) } : trip;
}

/**
 * The trip's stops still ahead, as the feed lists them.
 *
 * @param trip currentTrip()'s.
 * @param directions routeDirections() of the trip's route, or null when its
 *   file can't be read.
 * @param stops stopEntries()'s, or null while not loaded: names a stop the
 *   direction doesn't list.
 * @param riderStop the `stop_id` of the rider's stop, or null.
 * @returns `[{stop_id, name, at, skipped, rider, after}]`: `name` null when
 *   neither names it; `at` visitTime()'s; `skipped` whether the trip skips
 *   it; `rider` true for the first visit to `riderStop`, `after` for each
 *   stop past it. A stop without an id is left off.
 */
export function tripStops({ trip, directions, stops, riderStop }) {
  const listed = directions?.find((d) => d.direction_id === trip.direction_id)?.stops ?? [];
  const names = new Map(listed.map((s) => [s.stop_id, s.name]));
  const visits = (Array.isArray(trip.stops) ? trip.stops : []).filter((s) => typeof s?.stop_id === "string" && s.stop_id !== "");
  const riderAt = riderStop === null ? -1 : visits.findIndex((s) => s.stop_id === riderStop);
  return visits.map((s, i) => ({
    stop_id: s.stop_id,
    name: names.get(s.stop_id) ?? stops?.get(s.stop_id)?.name ?? null,
    at: visitTime(s.schedule_relationship, s.arrival, s.departure),
    skipped: s.schedule_relationship === "SKIPPED",
    rider: i === riderAt,
    after: riderAt !== -1 && i > riderAt,
  }));
}

/** The route key of a trip, or null when its route isn't in the bus feed's routes once. */
export function tripKey(trip, routes) {
  return keysByRouteId(routes).get(trip.route_id) ?? null;
}

/** A trip's visits that have a time, in order. */
const timesOf = (trip) =>
  (Array.isArray(trip.stops) ? trip.stops : []).map((s) => visitTime(s?.schedule_relationship, s?.arrival, s?.departure)).filter((t) => t !== null);

/**
 * The trip the vehicle runs after its current one.
 *
 * @param trips `/bus/vehicles/<vehicle_id>/trips`' trips.
 * @param current currentTrip()'s.
 * @returns the running trip that starts soonest at or after the current
 *   trip's last time, the first listed on a tie; or null when there is
 *   none or the current trip has no time. A trip the feed still lists
 *   that ends as the current one begins is the one before, not the next.
 */
export function nextTrip(trips, current) {
  const end = timesOf(current).at(-1);
  if (end === undefined) return null;
  let next = null;
  let nextStart = Infinity;
  for (const trip of Array.isArray(trips) ? trips : []) {
    if (trip === current || trip?.trip_id === current.trip_id || !isRunning(trip)) continue;
    const start = timesOf(trip)[0];
    if (start !== undefined && start >= end && start < nextStart) {
      next = trip;
      nextStart = start;
    }
  }
  return next;
}

/**
 * How far past the trips feed's time a trip's last time must be for its
 * end to be taken as the feed's horizon (about 45 minutes) rather than
 * where the trip ends. A short trip that turns back partway ends sooner.
 */
const HORIZON_S = 40 * 60;

/**
 * Whether a trip goes on past its last listed stop, with no live times
 * there yet: it ends before its direction's last stop, at the feed's
 * horizon.
 *
 * @param directions routeDirections() of the trip's route, or null.
 * @param feedTime the trips feed's `feed_timestamp`, POSIX seconds, or null.
 * @returns false whenever it can't be told: no direction listed, a last
 *   stop the direction doesn't list, or no time.
 */
export function goesOn(trip, directions, feedTime) {
  const listed = directions?.find((d) => d.direction_id === trip.direction_id)?.stops ?? [];
  const last = (Array.isArray(trip.stops) ? trip.stops : []).findLast((s) => typeof s?.stop_id === "string")?.stop_id;
  const lastAt = timesOf(trip).at(-1);
  if (listed.length === 0 || last === undefined || lastAt === undefined || !Number.isFinite(feedTime)) return false;
  if (last === listed.at(-1).stop_id || !listed.some((s) => s.stop_id === last)) return false;
  return lastAt - feedTime >= HORIZON_S;
}

/**
 * The turn row before the next trip's stops.
 *
 * @param trip nextTrip()'s.
 * @param current currentTrip()'s.
 * @param directions routeDirections() of the next trip's route, or null.
 * @param stops stopEntries()'s, or null.
 * @returns `{badge, direction, leaves}`: `badge` routeBadge()'s when the
 *   next trip is on another route, else null (also when that route isn't
 *   listed once with a label); `direction` as vehicleSign() gives it, or
 *   null when not listed; `leaves` `{stop_id, name, at}` for the trip's
 *   first stop it serves (`at` its departure, else arrival, or null), or
 *   null when it serves none.
 */
export function turnOf({ trip, current, routes, directions, stops }) {
  const key = tripKey(trip, routes);
  const entry = key === null || trip.route_id === current.route_id ? null : listedOnce(routes).find((r) => r.key === key);
  const listed = directions?.find((d) => d.direction_id === trip.direction_id) ?? null;
  const direction =
    listed === null ? null : { direction_id: listed.direction_id, name: listed.name, destination: listed.destination, compass: listed.compass };
  const first = (Array.isArray(trip.stops) ? trip.stops : []).find((s) => typeof s?.stop_id === "string" && s.schedule_relationship !== "SKIPPED");
  const name = (id) => listed?.stops?.find((s) => s.stop_id === id)?.name ?? stops?.get(id)?.name ?? null;
  return {
    badge: entry ? routeBadge(entry) : null,
    direction,
    leaves: first === undefined ? null : { stop_id: first.stop_id, name: name(first.stop_id), at: visitTime(first.schedule_relationship, first.departure, first.arrival) },
  };
}

/**
 * The current trip's stops behind the vehicle, named, from its route's
 * timetable (stopsBefore), or null when they can't be told.
 *
 * @param files readTimetable()'s for the trip's route, or undefined while
 *   they aren't all loaded.
 */
function earlierStops({ trip, current, vehicle, files, directions, stops }) {
  const before = current.stops[0]?.stop_sequence;
  if (files === undefined || !Number.isInteger(before)) return null;
  const stopId = typeof vehicle.stop_id === "string" && vehicle.stop_id !== "" ? vehicle.stop_id : null;
  const ids = stopsBefore({ files, trip, before, stopId });
  if (ids === null) return null;
  const listed = directions?.find((d) => d.direction_id === trip.direction_id)?.stops ?? [];
  const names = new Map(listed.map((s) => [s.stop_id, s.name]));
  return ids.map((id) => ({ stop_id: id, name: names.get(id) ?? stops?.get(id)?.name ?? null }));
}

/**
 * The vehicle panel's diagram: the current trip's stops behind the vehicle
 * and ahead, then the next trip's after a turn row, and whether stops
 * follow with no live times yet.
 *
 * @param vehicle one of `/bus/vehicles`' vehicles.
 * @param trips `/bus/vehicles/<vehicle_id>/trips`' trips.
 * @param feedTime their `feed_timestamp`.
 * @param directions a Map from route key to routeDirections()'s, or null
 *   when that route's file can't be read.
 * @param stops stopEntries()'s, or null.
 * @param riderStop the `stop_id` of the rider's stop, or null: its
 *   first visit on either trip is marked.
 * @param timetables loadedTimetables()'s, a Map from route key to its
 *   files; a route not in it has no earlier stops.
 * @returns `{earlier, rows, next, later}`, or null when there is no
 *   current trip: `earlier` `[{stop_id, name}]` behind the vehicle, `name`
 *   null when unnamed, or null when they can't be told; `rows`
 *   tripStops()'s; `next` `{key, turn, rows}` (turnOf()'s `turn`; `key`
 *   the next trip's route key, or null; `rows` without its first stop when
 *   that is where the current trip ends) or null; `later` goesOn() of the
 *   last trip shown.
 */
export function vehicleDiagram({ vehicle, trips, feedTime, routes, directions, stops, riderStop, timetables = new Map() }) {
  const current = currentTrip(trips, vehicle);
  if (current === null) return null;
  const directionsOf = (trip) => {
    const key = tripKey(trip, routes);
    return key === null ? null : directions.get(key) ?? null;
  };
  const raw = trips.find((t) => t?.trip_id === vehicle.trip_id);
  const key = tripKey(current, routes);
  const earlier = earlierStops({ trip: raw, current, vehicle, files: key === null ? undefined : timetables.get(key), directions: directionsOf(current), stops });
  const rows = tripStops({ trip: current, directions: directionsOf(current), stops, riderStop });
  const found = rows.some((r) => r.rider);
  const trip = nextTrip(trips, current);
  if (trip === null) return { earlier, rows, next: null, later: goesOn(current, directionsOf(current), feedTime) };
  // A next trip that leaves from where this one ends would list that stop twice; the turn row says when it leaves.
  const ending = rows.at(-1)?.stop_id;
  const listed = (Array.isArray(trip.stops) ? trip.stops : []).filter((s, i) => !(i === 0 && s?.stop_id === ending));
  const nextRows = tripStops({ trip: { ...trip, stops: listed }, directions: directionsOf(trip), stops, riderStop: found ? null : riderStop }).map((r) =>
    found ? { ...r, after: true } : r,
  );
  return {
    earlier,
    rows,
    next: {
      key: tripKey(trip, routes),
      turn: turnOf({ trip, current, routes, directions: directionsOf(trip), stops }),
      rows: nextRows,
    },
    later: goesOn(trip, directionsOf(trip), feedTime),
  };
}

/**
 * The vehicle panel's detour notices: the detours in effect in its current
 * trip's direction that the trip still has ahead.
 *
 * A detour is ahead when its skipped stretch and the trip's stops ahead
 * overlap in the direction's stop list, placing the first and last of
 * those stops where the list has them once. A detour the trip has passed
 * or won't reach has none.
 *
 * @param notices detourNotices()'s for the trip's route.
 * @param directionId the current trip's `direction_id`.
 * @param directions routeDirections() of the trip's route, or null.
 * @param rows vehicleDiagram()'s `rows`.
 * @returns detourNotice()'s views, with no badge or action: "Detour
 *   ahead" over its streets for a detour ahead, "On detour" once the
 *   trip's next stop is one it skips; "Southbound is on detour" over its
 *   hours and end when the detour or the trip's stops can't be placed.
 */
export function vehicleNotices({ notices, directionId, directions, rows }) {
  const direction = Number.isInteger(directionId) ? directions?.find((d) => d.direction_id === directionId) : undefined;
  if (direction === undefined) return [];
  const listed = Array.isArray(direction.stops) ? direction.stops.map((s) => s.stop_id) : [];
  const once = (id) => (id !== undefined && listed.indexOf(id) === listed.lastIndexOf(id) ? listed.indexOf(id) : -1);
  const from = once(rows[0]?.stop_id);
  const to = once(rows.at(-1)?.stop_id);
  const placed = from !== -1 && to !== -1 && from <= to;
  return notices
    .filter((n) => n.direction_id === directionId)
    .flatMap((n) => {
      const first = n.bypassed === null ? -1 : runIndex(listed, n.bypassed);
      if (placed && first !== -1) {
        if (from > first + n.bypassed.length - 1 || to < first) return [];
        // A next stop the detour skips is one the vehicle has left its route for.
        const title = from >= first ? "On detour" : "Detour ahead";
        return [{ key: n.key, badge: null, title, ...noticeWords(n), message: n.message, action: null }];
      }
      const about = [n.reason, n.when === null ? null : n.via].filter((w) => w !== null).join(" · ");
      return [
        {
          key: n.key,
          badge: null,
          title: `${direction.name ?? "This direction"} is on detour`,
          under: n.when ?? n.via,
          about: about === "" ? null : about,
          message: n.message,
          action: null,
        },
      ];
    });
}

/**
 * Which of the current trip's stops a tap can make the rider's stop.
 *
 * @param rows vehicleDiagram()'s `rows`.
 * @param stops stopEntries()'s, or null while not loaded: a stop it
 *   doesn't list can't be opened.
 * @returns a boolean for each row: false for a stop the trip skips, the
 *   rider's stop, a stop listed on an earlier row (the rider's is its
 *   first visit), and one `stops` doesn't list.
 */
export function choosableRows(rows, stops) {
  return rows.map((row, i) => !row.skipped && !row.rider && stops?.has(row.stop_id) === true && rows.findIndex((r) => r.stop_id === row.stop_id) === i);
}

/**
 * The rider's stop as the open vehicle's panel shows it.
 *
 * The trip feed lists only the stops still ahead, so a stop it doesn't
 * list may be passed or may never have been listed; it is taken as passed
 * only once an earlier call saw it ahead on the then-current trip.
 *
 * @param diagram vehicleDiagram()'s, or null.
 * @param tripId the `trip_id` the vehicle's position names.
 * @param riderStop the `stop_id` of the rider's stop, or null.
 * @param name the stop's name, for when the diagram doesn't list it, or null.
 * @param seenOn the last call's `seenOn`, or null for a newly opened panel.
 * @returns `{pin, seenOn}`: `pin` null when there is no rider's stop or no
 *   diagram; else the diagram's row for it with `passed: false`, or, when
 *   the diagram lists none, `{stop_id, name, at: null, skipped: false,
 *   passed}`. `seenOn` is `tripId` while the current trip lists the stop,
 *   else unchanged: pass it to the next call.
 */
export function riderPin({ diagram, tripId, riderStop, name, seenOn }) {
  if (riderStop === null || diagram === null) return { pin: null, seenOn };
  const current = diagram.rows.find((r) => r.rider);
  if (current !== undefined) return { pin: { ...current, passed: false }, seenOn: tripId };
  const next = diagram.next?.rows.find((r) => r.rider);
  if (next !== undefined) return { pin: { ...next, passed: false }, seenOn };
  return { pin: { stop_id: riderStop, name, at: null, skipped: false, passed: seenOn !== null }, seenOn };
}

/**
 * What a stop on the trip says.
 *
 * @param row tripStops()'s, or riderPin()'s `pin`.
 * @param now POSIX seconds.
 * @returns timeLabel()'s `{value, unit}` with `quiet: false`, or "Passed",
 *   "Not served" or "No live time" with `unit: null, quiet: true`.
 */
export function tripStopLabel(row, now) {
  if (row.passed) return { value: "Passed", unit: null, quiet: true };
  if (row.skipped) return { value: "Not served", unit: null, quiet: true };
  if (row.at === null) return { value: "No live time", unit: null, quiet: true };
  return { ...timeLabel(row.at, now), quiet: false };
}
