// The vehicle panel's sign and its trip's stops still ahead (DESIGN.md, "The vehicle panel").

import { isOld } from "./capsule.js";
import { listedOnce, routeBadge } from "./routes.js";
import { keysByRouteId } from "./stop.js";
import { isRunning, timeLabel, visitTime } from "./times.js";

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
 * @param trips `/bus/vehicles/<vehicle_id>/trips`' trips.
 * @returns the trip, or null when the position names none, the feed has
 *   no update for it, or it isn't running (isRunning).
 */
export function currentTrip(trips, vehicle) {
  if (vehicle.trip_id === null) return null;
  const trip = (Array.isArray(trips) ? trips : []).find((t) => t?.trip_id === vehicle.trip_id);
  return trip !== undefined && isRunning(trip) ? trip : null;
}

/**
 * The trip's stops still ahead, as the feed lists them.
 *
 * @param trip currentTrip()'s.
 * @param directions routeDirections() of the trip's route, or null when its
 *   file can't be read.
 * @param stops stopEntries()'s, or null while not loaded: names a stop the
 *   direction doesn't list.
 * @param riderStop the `stop_id` the panel was opened from, or null.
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

/**
 * What a stop on the trip says.
 *
 * @param row tripStops()'s.
 * @param now POSIX seconds.
 * @returns timeLabel()'s `{value, unit}` with `quiet: false`, or "Not
 *   served" or "No live time" with `unit: null, quiet: true`.
 */
export function tripStopLabel(row, now) {
  if (row.skipped) return { value: "Not served", unit: null, quiet: true };
  if (row.at === null) return { value: "No live time", unit: null, quiet: true };
  return { ...timeLabel(row.at, now), quiet: false };
}
