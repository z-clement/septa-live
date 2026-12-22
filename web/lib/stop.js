// The stop panel's stop and rows: one per route and direction serving it, with its live times
// (docs/design.md, "The stop panel").

import { noticeWords, stopClosurePlaces, stopDetourNotices } from "./detours.js";
import { positionOf, stopName } from "./directions.js";
import { listedOnce, routeBadge } from "./routes.js";
import { isRunning, scheduledLabel, timeKind, timeLabel, visitTime } from "./times.js";
import { ROW_TIMES, joinsFeed, timetableTimes } from "./timetable.js";

/** The address's query parameter naming the stop in the panel, a `stop_id`. */
const PARAM = "stop";

/**
 * Routes in neither live feed: the metro and the Media and Sharon Hill
 * trolleys. A fixed list, since a bus route with nothing running looks
 * the same in the feeds as one never in them.
 */
export const NO_LIVE_DATA = new Set(["bus-B1", "bus-B2", "bus-B3", "bus-L1", "bus-D1", "bus-D2"]);

/**
 * The note at the head of a route's view, saying why something the rider
 * would look for is missing, or null when nothing is.
 *
 * @param key the route's key.
 * @param faded whether routeBadge() fades it: it has no line or stops.
 */
export function routeNote(key, faded) {
  if (faded) return "SEPTA publishes no line or stops for this route.";
  if (NO_LIVE_DATA.has(key)) return "SEPTA's live feeds don't include this line, so no times are shown.";
  return null;
}

/** The `stop_id` in the panel in a `location.search`, or null when there is none. */
export function stopParam(search) {
  const id = new URLSearchParams(search).get(PARAM);
  return id === null || id === "" ? null : id;
}

/** A `location.search` with the stop in the panel set to `id`, or removed for null; other parameters stay. */
export function withStop(search, id) {
  const params = new URLSearchParams(search);
  if (id === null) params.delete(PARAM);
  else params.set(PARAM, id);
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

/**
 * The bus feed's stops, by id.
 *
 * @param geojson phldetours.fyi's `stops.geojson`.
 * @returns a Map from `stop_id` to `{stop_id, name, wheelchair, position,
 *   routes}`: `name` as stopName() gives it; `wheelchair` true, false or
 *   null when missing; `position` `[lon, lat]` or null; `routes` the route
 *   keys listed. A stop listed twice is left out: it couldn't be told
 *   apart.
 */
export function stopEntries(geojson) {
  const entries = new Map();
  const twice = new Set();
  for (const feature of Array.isArray(geojson?.features) ? geojson.features : []) {
    const p = feature?.properties;
    if (p?.feed !== "bus" || typeof p.stop_id !== "string" || p.stop_id === "") continue;
    if (entries.has(p.stop_id)) twice.add(p.stop_id);
    const [lon, lat] = feature.geometry?.type === "Point" && Array.isArray(feature.geometry.coordinates) ? feature.geometry.coordinates : [];
    entries.set(p.stop_id, {
      stop_id: p.stop_id,
      name: stopName(p.name),
      wheelchair: typeof p.wheelchair === "boolean" ? p.wheelchair : null,
      position: positionOf({ lon, lat }),
      routes: typeof p.routes === "string" ? p.routes.split(",").map((k) => k.trim()).filter((k) => k !== "") : [],
    });
  }
  for (const id of twice) entries.delete(id);
  return entries;
}

/** The bus feed's route keys by `route_id`; a `route_id` or key listed twice gives no key, since it can't be told apart. */
export function keysByRouteId(routes) {
  const once = new Set(listedOnce(routes).map((r) => r.key));
  const keys = new Map();
  for (const r of routes) {
    if (r.feed !== "bus") continue;
    keys.set(r.route_id, keys.has(r.route_id) || !once.has(r.key) ? null : r.key);
  }
  for (const [id, key] of keys) if (key === null) keys.delete(id);
  return keys;
}

/** The visits to the stop that can make a row: a running trip's, in a direction that can be read. */
const visitsAt = (stopId, arrivals) =>
  (Array.isArray(arrivals) ? arrivals : []).filter(
    (a) => a?.stop_id === stopId && Number.isInteger(a.direction_id) && isRunning({ schedule_relationship: a.trip_status }),
  );

/**
 * The routes serving a stop: those it lists, then any other with a
 * running trip's visit there, since a stop's list can leave out a route
 * whose trips serve it.
 *
 * @param stopId the stop's `stop_id`.
 * @param entry stopEntries()'s entry, or null when the stop isn't listed.
 * @param arrivals `/bus/arrivals`'s `arrivals` for this stop.
 * @param routes phldetours.fyi's `routes.json`.
 * @returns route keys, each once. A visit whose route isn't in the bus
 *   feed's routes is left out.
 */
export function stopRouteKeys({ stopId, entry, arrivals, routes }) {
  const keys = new Set(entry?.routes ?? []);
  const byRouteId = keysByRouteId(routes);
  for (const a of visitsAt(stopId, arrivals)) {
    const key = byRouteId.get(a.route_id);
    if (key !== undefined) keys.add(key);
  }
  return [...keys];
}

// Numeric, so 9 comes before 12 and B2 before B10.
const byLabel = new Intl.Collator("en", { numeric: true }).compare;

/** A row's times to show: all through the last live one, then the soonest scheduled ones up to ROW_TIMES in all, so none between them is left out. */
function shownTimes(times) {
  const sorted = times.toSorted((a, b) => a.at - b.at);
  return sorted.slice(0, Math.max(ROW_TIMES, sorted.findLastIndex((t) => !t.scheduled) + 1));
}

/**
 * The stop panel's rows.
 *
 * @param stopId the stop's `stop_id`.
 * @param position the stop's `[lon, lat]`, or null when unknown.
 * @param keys stopRouteKeys()'s.
 * @param routes phldetours.fyi's `routes.json`.
 * @param directions a Map from route key to routeDirections()'s, or null
 *   when that route's file can't be read.
 * @param detours a Map from route key to its file's `detours`; a route
 *   missing from it has none.
 * @param arrivals `/bus/arrivals`'s `arrivals` for this stop.
 * @param timetables a Map from route key to readTimetable()'s files, one
 *   per date timetableDates() names; a route missing from it adds no
 *   scheduled times, nor one whose files joinsFeed() refuses. Only for
 *   routes in NO_LIVE_DATA and those whose trips are in `feed`.
 * @param feed timetableTimes()'s `feed` for these routes' trips, or null
 *   while it isn't known: then only routes in NO_LIVE_DATA get timetable
 *   times.
 * @param positioned the `vehicle_id`s with a position on the map.
 * @param {Date} now the moment detours and scheduled times are checked against.
 * @returns `[{key, badge, direction_id, name, destination, compass, times,
 *   detours, closures, state}]` (`name`, `destination` and `compass` as
 *   routeDirections() gives them): a row for each direction that lists the
 *   stop or has a running trip's visit there; for a route whose file can't
 *   be read and that has no visits, one row with `direction_id`, `name` and
 *   `destination` null. `badge` is routeBadge()'s; a route routes.json
 *   doesn't list once is left out. `times` are the feed's live and
 *   scheduled times (timeKind()) and the timetable's (timetableTimes()),
 *   soonest first and cut by shownTimes(), as `{at, trip_id, vehicle_id,
 *   dot, scheduled}` (`dot`: a live time's vehicle has a position; a
 *   timetable's time has `vehicle_id` null). A row the feed skips the stop
 *   on, or a detour bypasses it on, gets no timetable times. `detours` is
 *   stopDetourNotices()'s and `closures` stopClosurePlaces()'s, for the
 *   row's direction; a closure leaves the state as it is, since it may be
 *   another stop's. `state` is "times" when there are any, else
 *   "not-served" when a detour bypasses the stop, "no-live-data" for a
 *   route in NO_LIVE_DATA, "not-served" when every running trip's visit
 *   skips the stop, or "no-live-time". Rows with a live time come first,
 *   by their first time; then rows whose times are all scheduled, the same
 *   way; the rest in route-number order, then by direction.
 */
export function stopRows({ stopId, position, keys, routes, directions, detours, arrivals, timetables = new Map(), feed = null, positioned, now }) {
  const byRouteId = keysByRouteId(routes);
  const badges = new Map(listedOnce(routes).map((r) => [r.key, routeBadge(r)]));
  const visits = visitsAt(stopId, arrivals);
  const seconds = now.getTime() / 1000;
  const atStop = new Set((Array.isArray(arrivals) ? arrivals : []).filter((a) => a?.stop_id === stopId).map((a) => a.trip_id));

  const rows = [];
  for (const key of keys) {
    const badge = badges.get(key);
    if (!badge) continue;
    const listed = directions.get(key) ?? null;
    const routeVisits = visits.filter((a) => byRouteId.get(a.route_id) === key);
    const files = timetables.get(key);
    const known = NO_LIVE_DATA.has(key) || feed !== null;
    const timetable = files !== undefined && known && joinsFeed(files, routeVisits) ? files : null;
    const ids = new Set((listed ?? []).filter((d) => d.stops?.some((s) => s.stop_id === stopId)).map((d) => d.direction_id));
    for (const a of routeVisits) ids.add(a.direction_id);
    if (ids.size === 0 && listed === null) ids.add(null);

    for (const id of ids) {
      const direction = id === null ? null : listed?.find((d) => d.direction_id === id) ?? null;
      const here = routeVisits.filter((a) => a.direction_id === id);
      const fed = here
        .map((a) => {
          const at = visitTime(a.status, a.arrival, a.departure);
          return { at, kind: timeKind(a, at, seconds), trip_id: a.trip_id, vehicle_id: a.vehicle_id };
        })
        .filter((t) => t.kind !== null)
        .map(({ kind, ...t }) => {
          const scheduled = kind === "scheduled";
          return { ...t, dot: !scheduled && positioned.has(t.vehicle_id), scheduled };
        });
      const skipped = here.length > 0 && here.every((a) => a.status === "SKIPPED");
      const bypassing = direction === null ? [] : stopDetourNotices(detours.get(key), listed, id, stopId, now);
      const added =
        timetable === null || id === null || skipped || bypassing.length > 0 ? []
        : timetableTimes({
          files: timetable,
          stopId,
          directionId: id,
          now: seconds,
          atStop,
          feed: NO_LIVE_DATA.has(key) ? null : feed,
        });
      const times = shownTimes([...fed, ...added.map((t) => ({ at: t.at, trip_id: t.trip_id, vehicle_id: null, dot: false, scheduled: true }))]);
      const state =
        times.length > 0 ? "times"
        : bypassing.length > 0 ? "not-served"
        : NO_LIVE_DATA.has(key) ? "no-live-data"
        : skipped ? "not-served"
        : "no-live-time";
      rows.push({
        key,
        badge,
        direction_id: id,
        name: direction?.name ?? null,
        destination: direction?.destination ?? null,
        compass: direction?.compass ?? null,
        times,
        detours: bypassing,
        closures: stopClosurePlaces(detours.get(key), id, position, now),
        state,
      });
    }
  }
  const live = (r) => r.times.some((t) => !t.scheduled);
  const byFirst = (a, b) => a.times[0].at - b.times[0].at;
  const timed = rows.filter(live).sort(byFirst);
  const scheduled = rows.filter((r) => r.times.length > 0 && !live(r)).sort(byFirst);
  const rest = rows
    .filter((r) => r.times.length === 0)
    .sort((a, b) => byLabel(a.badge.label, b.badge.label) || (a.direction_id ?? -1) - (b.direction_id ?? -1));
  return [...timed, ...scheduled, ...rest];
}

/**
 * The stop panel's detour notices: one for each detour that skips the stop
 * on a row, in route-number order then by direction, so they keep their
 * place as the rows reorder by time.
 *
 * @param rows stopRows()'s.
 * @returns detourNotice()'s views: `title` "doesn't stop here" after the
 *   row's badge, `under` "Detour via A and B" (else its hours and end),
 *   and no action.
 */
export function stopNotices(rows) {
  return rows
    .filter((r) => r.detours.length > 0)
    .sort((a, b) => byLabel(a.badge.label, b.badge.label) || a.direction_id - b.direction_id)
    .flatMap((row) =>
      row.detours.map((notice) => {
        const { under, about } = noticeWords(notice);
        return {
          key: `${row.key} ${notice.key}`,
          badge: row.badge,
          title: "doesn't stop here",
          under: notice.via === null ? under : `Detour ${notice.via}`,
          about,
          message: notice.message,
          action: null,
        };
      }),
    );
}

/**
 * What a row shows on its right.
 *
 * @param row stopRows()'s.
 * @param now POSIX seconds.
 * @param timesKnown whether the stop's arrivals have come: until then, or
 *   after a failed fetch, a row has no times and says why only when its
 *   route has no live data, since "No live time" or "Not served" would be
 *   a claim the page can't make. A route with no live data can gain no
 *   times, so its reason shows either way.
 * @returns `{next, later, reason}`: `next` the first time as timeLabel()'s
 *   `{value, unit}`, or scheduledLabel()'s for a scheduled time, with
 *   `follow`, the `vehicle_id` its dot opens when the vehicle is on the
 *   map, else null, and `scheduled`; or null for no time; `later` the
 *   rest the same way;
 *   `reason` `{text, quiet}` when there are no times and it is known, else
 *   null.
 */
export function rowDisplay(row, now, timesKnown) {
  const [next = null, ...later] = row.times.map((t) =>
    t.scheduled
      ? { ...scheduledLabel(t.at), follow: null, scheduled: true }
      : { ...timeLabel(t.at, now), follow: t.dot ? t.vehicle_id : null, scheduled: false });
  if (next !== null) return { next, later, reason: null };
  if (row.state === "no-live-data") return { next, later, reason: { text: "No times", quiet: true } };
  if (!timesKnown && !NO_LIVE_DATA.has(row.key)) return { next, later, reason: null };
  if (row.state === "not-served") return { next, later, reason: { text: "Not served", quiet: false } };
  return { next, later, reason: { text: "No live time", quiet: true } };
}
