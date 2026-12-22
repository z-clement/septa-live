// Scheduled times from phldetours.fyi's timetable files, where the live
// feed gives none (docs/design.md, "Live times").

import { isRunning, visitTime } from "./times.js";

/** How far ahead, in seconds, a scheduled time is shown. */
export const LOOKAHEAD = 8 * 60 * 60;

/** A stop panel row's times, at most, unless more than this are live: scheduled ones fill a row, never lengthen it. */
export const ROW_TIMES = 3;

/**
 * How long before its start, in seconds, the live feed gives times for a
 * trip that runs: one with none by then may not run.
 */
export const FEED_LEAD = 45 * 60;

/**
 * The least share of the live feed's scheduled visits a route's timetable
 * must hold, `stop_id` at `stop_sequence`, to be read: one that disagrees
 * with the feed is from another schedule, and its times would be wrong.
 */
export const MIN_JOIN = 0.9;

/**
 * How long after its start a service date's file is read. A day's trips
 * past this (noon the next day) would be missed, never misplaced.
 */
const DAY_SPAN = 36 * 60 * 60;

const HOUR = 60 * 60;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const newYork = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/**
 * When a service date's times count from, POSIX seconds: noon in
 * Philadelphia minus 12 hours, as GTFS defines it, so a clock-change day
 * starts an hour off midnight.
 *
 * @param date `YYYY-MM-DD`.
 * @returns the moment, or null when `date` isn't a date.
 */
export function serviceStart(date) {
  const match = typeof date === "string" ? DATE.exec(date) : null;
  if (match === null) return null;
  const [y, m, d] = match.slice(1).map(Number);
  const guess = Date.UTC(y, m - 1, d, 12);
  const check = new Date(guess);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  const part = Object.fromEntries(newYork.formatToParts(check).map((p) => [p.type, Number(p.value)]));
  const local = Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
  return (2 * guess - local) / 1000 - 12 * HOUR;
}

/**
 * The service dates whose files can hold a time shown now.
 *
 * @param timetables `status.json`'s `timetables`; missing in data from
 *   before timetables were published, which then has none.
 * @param now POSIX seconds.
 * @returns `[{date, version}]` in date order: each date with a release
 *   that starts by `now + LOOKAHEAD` and started less than DAY_SPAN
 *   before `now`. A date that can't be read is left out.
 */
export function timetableDates(timetables, now) {
  if (typeof timetables !== "object" || timetables === null || Array.isArray(timetables)) return [];
  return Object.entries(timetables)
    .filter(([date, version]) => {
      const start = serviceStart(date);
      return typeof version === "string" && version !== "" && start !== null && start <= now + LOOKAHEAD && now < start + DAY_SPAN;
    })
    .map(([date, version]) => ({ date, version }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * Read one route's timetable file for a service date.
 *
 * @param list the parsed `timetable/<key>/<date>.json`.
 * @param date and `version` the date and release `status.json` names.
 * @returns a Map from `trip_id` to `{direction_id, stop_times}`
 *   (`direction_id` null when it isn't 0 or 1; `stop_times` the file's
 *   rows). A trip whose `stop_times` isn't a list, or whose `trip_id`
 *   isn't text or is listed twice, is left out.
 * @throws {Error} when the file isn't a list, or a trip names another
 *   date or release: a file from another export, whose times can't be
 *   trusted with this status.
 */
export function readTimetable(list, date, version) {
  if (!Array.isArray(list)) throw new Error(`timetable for ${date} is not a list`);
  const trips = new Map();
  const twice = new Set();
  for (const trip of list) {
    if (trip?.service_date !== date || trip?.feed_version !== version) {
      throw new Error(`timetable for ${date} holds a trip of ${trip?.service_date} from ${trip?.feed_version}, not ${version}`);
    }
    if (typeof trip.trip_id !== "string" || trip.trip_id === "" || !Array.isArray(trip.stop_times)) continue;
    if (trips.has(trip.trip_id)) twice.add(trip.trip_id);
    const direction = trip.direction_id === 0 || trip.direction_id === 1 ? trip.direction_id : null;
    trips.set(trip.trip_id, { direction_id: direction, stop_times: trip.stop_times });
  }
  for (const id of twice) trips.delete(id);
  return trips;
}

const isRow = (row) => Array.isArray(row) && row.length === 7;

/** `pickup_type`s that let a rider board: regular, by phone, by asking the driver. */
const PICKUP = new Set([0, 2, 3]);

/**
 * Whether a route's timetable agrees with the live feed.
 *
 * @param files readTimetable()'s, one per date read.
 * @param visits the route's visits from `/bus/arrivals`.
 * @returns true when at least MIN_JOIN of the visits of trips the feed
 *   calls `SCHEDULED` find their trip in a file with the visit's
 *   `stop_id` at its `stop_sequence`, or when there are none to check.
 *   Other trips (added, replacements) aren't in a timetable.
 */
export function joinsFeed(files, visits) {
  const checked = (Array.isArray(visits) ? visits : []).filter(
    (v) => v?.trip_status === "SCHEDULED" && typeof v.trip_id === "string" && Number.isInteger(v.stop_sequence),
  );
  const joined = checked.filter((v) =>
    files.some((file) => file.get(v.trip_id)?.stop_times.some((row) => isRow(row) && row[1] === v.stop_sequence && row[0] === v.stop_id)),
  );
  return joined.length >= MIN_JOIN * checked.length;
}

/**
 * How far along each trip the live feed gives times, for timetableTimes().
 *
 * @param trips the Worker's `/bus/routes/<route_id>` trips, of any routes.
 * @returns a Map from `trip_id` to the `stop_sequence` of the last stop the
 *   feed gives a time, live or a placeholder's; null for a trip that doesn't
 *   run, or whose times can't be placed along it. A running trip with no
 *   times isn't in it: on a route with a detour the feed lists the whole
 *   day's trips by the stops they skip, which doesn't say when they run.
 */
export function lastTimedStops(trips) {
  const last = new Map();
  for (const trip of trips) {
    if (!isRunning(trip)) {
      last.set(trip.trip_id, null);
      continue;
    }
    const timed = (Array.isArray(trip.stops) ? trip.stops : []).filter((s) => visitTime(s?.schedule_relationship, s?.arrival, s?.departure) !== null);
    if (timed.length === 0) continue;
    const placed = timed.every((s) => Number.isInteger(s.stop_sequence));
    last.set(trip.trip_id, placed ? Math.max(...timed.map((s) => s.stop_sequence)) : null);
  }
  return last;
}

/**
 * A running trip's stops before one of its visits, from the timetable,
 * since the trip feed drops a stop soon after the vehicle passes it.
 *
 * @param files readTimetable()'s for the trip's route, one per date read:
 *   a trip can run on more than one date's file.
 * @param trip a trip update as `/bus/trips` gives it, every stop the feed
 *   lists.
 * @param before the `stop_sequence` of the visit the stops come before.
 * @param stopId the stop the vehicle's position names, or null: the feed
 *   can drop it before the vehicle reaches it, so the stops end before it
 *   too.
 * @returns the `stop_id`s in order, leaving out a stop with neither pickup
 *   nor drop-off. Null unless the trip is `SCHEDULED`, every visit the feed
 *   lists has a `stop_sequence`, one of them is `before`, and each file
 *   holding the trip has it in the trip's direction, with each visit's
 *   `stop_id` at its `stop_sequence`, `stopId` once, and every earlier row
 *   readable, the files agreeing. A stop the trip skips on a detour can't
 *   be told from the timetable, so it is listed.
 */
export function stopsBefore({ files, trip, before, stopId }) {
  if (trip?.schedule_relationship !== "SCHEDULED") return null;
  const visits = Array.isArray(trip.stops) ? trip.stops : [];
  if (visits.length === 0 || !visits.every((v) => Number.isInteger(v?.stop_sequence)) || !visits.some((v) => v.stop_sequence === before)) return null;
  let found = null;
  for (const file of files) {
    const listed = file.get(trip.trip_id);
    if (listed === undefined) continue;
    if (listed.direction_id !== trip.direction_id) return null;
    const rows = listed.stop_times;
    const at = new Map(rows.filter(isRow).map((row) => [row[1], row[0]]));
    if (!visits.every((v) => at.get(v.stop_sequence) === v.stop_id)) return null;
    const named = stopId === null ? [] : rows.filter((row) => isRow(row) && row[0] === stopId);
    if (stopId !== null && (named.length !== 1 || !Number.isInteger(named[0][1]))) return null;
    const end = stopId === null ? before : Math.min(before, named[0][1]);
    const earlier = rows.filter((row) => !isRow(row) || !Number.isInteger(row[1]) || row[1] < end);
    if (!earlier.every((row) => isRow(row) && Number.isInteger(row[1]) && typeof row[0] === "string" && row[0] !== "")) return null;
    const ids = earlier
      .toSorted((a, b) => a[1] - b[1])
      .filter((row) => !(row[4] === 1 && row[5] === 1))
      .map((row) => row[0]);
    if (found !== null && (found.length !== ids.length || found.some((id, i) => id !== ids[i]))) return null;
    found = ids;
  }
  return found;
}

/** When a timetable trip leaves its first stop, POSIX seconds; null when a row can't be read or the first has no time. */
function tripStart(stopTimes) {
  if (stopTimes.length === 0 || !stopTimes.every((row) => isRow(row) && Number.isInteger(row[1]))) return null;
  const first = stopTimes.reduce((a, b) => (b[1] < a[1] ? b : a));
  return Number.isFinite(first[3]) ? first[3] : Number.isFinite(first[2]) ? first[2] : null;
}

/**
 * The scheduled times the timetable has for a stop panel row where the live
 * feed gives none.
 *
 * @param files readTimetable()'s for the row's route, one per date read.
 * @param stopId and `directionId` the row's.
 * @param now POSIX seconds.
 * @param atStop the trips the feed has a visit of at the stop: theirs come
 *   from the feed, even untimed or skipped.
 * @param feed `{time, last}`: when the feed's trips were made, POSIX
 *   seconds, and lastTimedStops() of the route's; or null for a route the
 *   feed doesn't carry, every trip of which is taken to run.
 * @returns `[{at, trip_id}]`, soonest first: each visit's arrival, else
 *   departure, later than `now` and within LOOKAHEAD of it. With a feed,
 *   only a visit past the last stop the feed times on its trip, or one of a
 *   trip the feed gives no times that starts FEED_LEAD or more after
 *   `feed.time`. A visit with no pickup (`pickup_type` 1), or one unknown
 *   or with no time, is left out.
 */
export function timetableTimes({ files, stopId, directionId, now, atStop, feed }) {
  const comes = (tripId, trip, row) => {
    if (feed === null) return true;
    const last = feed.last.get(tripId);
    if (last !== undefined) return last !== null && row[1] > last;
    const start = tripStart(trip.stop_times);
    return start !== null && start >= feed.time + FEED_LEAD;
  };
  const times = [];
  for (const file of files) {
    for (const [tripId, trip] of file) {
      if (trip.direction_id !== directionId || atStop.has(tripId)) continue;
      for (const row of trip.stop_times) {
        if (!isRow(row) || row[0] !== stopId || !PICKUP.has(row[4])) continue;
        const at = Number.isFinite(row[2]) ? row[2] : Number.isFinite(row[3]) ? row[3] : null;
        if (at !== null && at > now && at <= now + LOOKAHEAD && comes(tripId, trip, row)) times.push({ at, trip_id: tripId });
      }
    }
  }
  return times.sort((a, b) => a.at - b.at || (a.trip_id < b.trip_id ? -1 : 1));
}
