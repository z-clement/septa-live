// The next time at each stop of a route's direction, from its trip updates,
// and how times and the data's age read (docs/design.md, "Live times").

/** A stop that every upcoming visit in the feed skips. */
export const NOT_SERVED = "not-served";

/** Trip statuses whose stops are served; a cancelled or deleted trip's, or one the feed's status can't be read for, aren't. */
const RUNNING = new Set(["SCHEDULED", "ADDED", "UNSCHEDULED", "REPLACEMENT", "DUPLICATED", "NEW"]);
/** Stop statuses whose time is a visit. */
const VISITED = new Set(["SCHEDULED", "UNSCHEDULED"]);

const isTime = (t) => Number.isFinite(t);

/**
 * A visit's time: `arrival`, else `departure`, POSIX seconds.
 *
 * @param status the visit's `schedule_relationship` (a trip's stop) or
 *   `status` (an arrival).
 * @returns the time, or null when the visit has none or its status isn't
 *   one whose time is a visit (a skipped stop, NO_DATA, or unreadable).
 */
export function visitTime(status, arrival, departure) {
  if (!VISITED.has(status)) return null;
  return isTime(arrival) ? arrival : isTime(departure) ? departure : null;
}

/** Whether a trip from the Worker's trips runs: not cancelled or deleted, and with a status that can be read. */
export const isRunning = (trip) => RUNNING.has(trip?.schedule_relationship);

/** The id SEPTA gives a trip not yet started, whose times are the schedule's: no vehicle has it. */
const PLACEHOLDER = /^block_\d+_schedBasedVehicle$/;

/** Whether a trip has a vehicle behind it, so its times are live: a `vehicle_id` that isn't empty or a placeholder. */
export const hasVehicle = (trip) => {
  const id = trip?.vehicle_id;
  return typeof id === "string" && id !== "" && !PLACEHOLDER.test(id);
};

/**
 * Whether a trip's time at a stop is shown, and as what.
 *
 * @param at the visit's time (visitTime()'s), POSIX seconds, or null.
 * @param now POSIX seconds.
 * @returns "live" for a trip with a vehicle (a passed time stays, since the
 *   feed lags); "scheduled" for a placeholder trip's time not yet passed,
 *   since no vehicle says the trip is late; else null, as for a trip with
 *   no vehicle id at all.
 */
export function timeKind(trip, at, now) {
  if (at === null) return null;
  if (hasVehicle(trip)) return "live";
  return PLACEHOLDER.test(trip?.vehicle_id ?? "") && at >= now ? "scheduled" : null;
}

/**
 * The next time at each stop of one direction.
 *
 * @param trips the Worker's `/bus/routes/<route_id>` trips.
 * @param directionId the direction's `direction_id`.
 * @param now POSIX seconds, for timeKind().
 * @returns a Map from `stop_id` to its earliest time as `{at, scheduled}`
 *   (`at` the `arrival`, else `departure`, POSIX seconds; `scheduled` when
 *   timeKind() says so, a live time winning a tie), or NOT_SERVED when
 *   every visit to it is skipped. A stop with no visits, or with no time,
 *   isn't in it. A trip whose direction can't be read is left out. Any
 *   running trip's visit that isn't skipped, timed or not, means the stop
 *   is served.
 */
export function nextTimes(trips, directionId, now) {
  const next = new Map();
  const skipped = new Set();
  const visited = new Set();
  for (const trip of Array.isArray(trips) ? trips : []) {
    if (trip?.direction_id !== directionId || !isRunning(trip)) continue;
    for (const stop of Array.isArray(trip.stops) ? trip.stops : []) {
      const id = stop?.stop_id;
      if (typeof id !== "string") continue;
      if (stop.schedule_relationship === "SKIPPED") skipped.add(id);
      else visited.add(id);
      const at = visitTime(stop.schedule_relationship, stop.arrival, stop.departure);
      const kind = timeKind(trip, at, now);
      if (kind === null) continue;
      const scheduled = kind === "scheduled";
      const earliest = next.get(id);
      if (earliest === undefined || at < earliest.at || (at === earliest.at && earliest.scheduled && !scheduled)) {
        next.set(id, { at, scheduled });
      }
    }
  }
  for (const id of skipped) if (!visited.has(id)) next.set(id, NOT_SERVED);
  return next;
}

const SECONDS_PER_MINUTE = 60;
const CLOCK_FROM = 60 * SECONDS_PER_MINUTE;

const clock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", hour12: true });

/**
 * How a time reads: whole minutes, rounded down; "Due" under a minute, and
 * for a time already past, since the feed lags; a clock time from an hour.
 *
 * @param at POSIX seconds.
 * @param now POSIX seconds.
 * @returns `{value, unit}`: `{value: "4", unit: "min"}`, `{value: "Due",
 *   unit: null}` or `{value: "5:42", unit: null}` (Philadelphia time,
 *   without am or pm).
 */
export function timeLabel(at, now) {
  const ahead = at - now;
  if (ahead < SECONDS_PER_MINUTE) return { value: "Due", unit: null };
  if (ahead < CLOCK_FROM) return { value: String(Math.floor(ahead / SECONDS_PER_MINUTE)), unit: "min" };
  return { value: clockTime(at), unit: null };
}

/**
 * How a scheduled time reads: always a clock time, marked, so it never
 * reads as live: `{value: "5:12", unit: "sched."}`.
 */
export const scheduledLabel = (at) => ({ value: clockTime(at), unit: "sched." });

/** A moment (POSIX seconds) as Philadelphia's clock reads it, without am or pm: "5:42". */
export function clockTime(at) {
  const parts = clock.formatToParts(new Date(at * 1000));
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part("hour")}:${part("minute")}`;
}

/**
 * What a stop's row says.
 *
 * @param next nextTimes()'s Map.
 * @param atStop whether a vehicle is at the stop (stopsWithVehicle()).
 * @returns `{value, unit, quiet, scheduled}`: "Now" when a vehicle is at
 *   the stop, else timeLabel()'s, or scheduledLabel()'s with `scheduled:
 *   true`, with `quiet: false`; or "Not served" or "No live time" with
 *   `unit: null, quiet: true`.
 */
export function stopLabel(next, stopId, now, atStop = false) {
  if (atStop) return { value: "Now", unit: null, quiet: false, scheduled: false };
  const time = next.get(stopId);
  if (time === undefined) return { value: "No live time", unit: null, quiet: true, scheduled: false };
  if (time === NOT_SERVED) return { value: "Not served", unit: null, quiet: true, scheduled: false };
  if (time.scheduled) return { ...scheduledLabel(time.at), quiet: false, scheduled: true };
  return { ...timeLabel(time.at, now), quiet: false, scheduled: false };
}

/**
 * How old the live data is: "Updated 8 s ago", "Updated 3 min ago".
 *
 * @param timestamp the feed's time, POSIX seconds, or null.
 * @param now POSIX seconds.
 * @returns the label, or null when the feed gives no time. A feed time
 *   ahead of the device's clock reads as 0 s.
 */
export function ageLabel(timestamp, now) {
  if (!isTime(timestamp)) return null;
  const age = Math.max(0, Math.floor(now - timestamp));
  return age < SECONDS_PER_MINUTE ? `Updated ${age} s ago` : `Updated ${Math.floor(age / SECONDS_PER_MINUTE)} min ago`;
}
