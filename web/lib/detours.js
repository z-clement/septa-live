// Which of phldetours.fyi's detours are in effect at a moment, the marks
// the map draws for them, and the stretches they skip on the stop diagram.

import { DETOUR } from "./theme.js";

/** Daily hours are SEPTA's local times. */
const SEPTA_TIME_ZONE = "America/New_York";

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const WEEKDAYS = /^[0-6]+$/;
const WEEKDAY_INDEX = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

let localFormat = null;

/** The weekday (Monday = 0) and minutes since midnight at `now` in Philadelphia. */
function localClock(now) {
  // Made on first use, so a test's TZ, set after its imports, reaches it as
  // a device's zone would.
  localFormat ??= new Intl.DateTimeFormat("en-US", {
    timeZone: SEPTA_TIME_ZONE,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(localFormat.formatToParts(now).map(({ type, value }) => [type, value]));
  return { day: WEEKDAY_INDEX[parts.weekday], minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** Milliseconds since the epoch, or NaN unless `text` is an ISO 8601 time with a zone. */
function instantOf(text) {
  return typeof text === "string" && ISO_TIME.test(text) ? Date.parse(text) : NaN;
}

/** "07:30" -> 450, or NaN unless `text` is a 24-hour "HH:MM". */
function minutesOf(text) {
  if (typeof text !== "string" || !CLOCK_TIME.test(text)) return NaN;
  const [hours, minutes] = text.split(":").map(Number);
  return hours * 60 + minutes;
}

/**
 * The detour's daily hours as `{days, start, end}` in minutes, `"all day"`
 * when it has none, or null when they can't be read.
 */
function dailyHours({ hours_days: days, hours_start: start, hours_end: end }) {
  if (days === null && start === null && end === null) return "all day";
  if (typeof days !== "string" || !WEEKDAYS.test(days)) return null;
  const startMinutes = minutesOf(start);
  const endMinutes = minutesOf(end);
  // Equal times could mean all day or no time at all.
  if (Number.isNaN(startMinutes) || Number.isNaN(endMinutes) || startMinutes === endMinutes) return null;
  return { days: [...days].map(Number), start: startMinutes, end: endMinutes };
}

/** A route file's `hours` (`{days, start, end}`, null for all day) read as dailyHours() reads the flat ones. */
function routeFileHours(hours) {
  if (hours === null) return "all day";
  const { days, start, end } = hours ?? {};
  const isDay = (d) => Number.isInteger(d) && d >= 0 && d <= 6;
  if (!Array.isArray(days) || days.length === 0 || !days.every(isDay)) return null;
  return dailyHours({ hours_days: days.join(""), hours_start: start, hours_end: end });
}

/** Whether `now` falls within `start` through `end` and `hours`, dailyHours()'s shape. */
function runsAt(start, end, hours, now) {
  const at = now.getTime();
  // NaN compares false, so an unreadable date fails the range check too.
  if (!(at >= instantOf(start) && at <= instantOf(end))) return false;
  if (hours === null) return false;
  if (hours === "all day") return true;
  const { day, minutes } = localClock(now);
  if (hours.start < hours.end) return hours.days.includes(day) && minutes >= hours.start && minutes < hours.end;
  const dayBefore = (day + 6) % 7;
  return (hours.days.includes(day) && minutes >= hours.start) || (hours.days.includes(dayBefore) && minutes < hours.end);
}

/**
 * Whether a detour or stop closure is in effect at `now`.
 *
 * In effect from `start` through `end`, and, when it has daily hours,
 * from `hours_start` (inclusive) to `hours_end` (exclusive) in
 * Philadelphia on the weekdays in `hours_days` (Monday = 0). An
 * `hours_end` before `hours_start` runs overnight, counted on the day it
 * starts: `"0"` with `19:00`-`06:00` covers Monday evening and Tuesday
 * morning.
 *
 * @param properties a feature's properties from `starts.geojson` or
 *   `paths.geojson`.
 * @param {Date} now
 * @returns {boolean} false too when the dates or hours can't be read
 *   (missing, malformed, or ending before they start), since a detour
 *   drawn on a guess is worse than one left off.
 */
export function inEffect(properties, now) {
  return runsAt(properties.start, properties.end, dailyHours(properties), now);
}

/**
 * Whether a detour from a route file's `detours` is in effect at `now`, as
 * inEffect() decides, its daily hours read from `hours`: null for all day,
 * else `{days, start, end}`. A missing or malformed `hours` gives false.
 */
export function detourInEffect(detour, now) {
  return runsAt(detour.start, detour.end, routeFileHours(detour.hours), now);
}

/** The streets a detour's steps take off its route, shortened as SEPTA's stop names are ("Erie Ave" -> "Erie Av"). */
function detourStreets(steps) {
  if (!Array.isArray(steps) || steps.length === 0) return [];
  let streets = steps.map((s) => (typeof s?.street === "string" ? s.street.trim() : "")).filter((s) => s !== "");
  if (streets.length !== steps.length) return [];
  // A first "via" step names the route's own street, and a last step onto it is the way back.
  if (steps[0].turn === "via") {
    const own = streets[0];
    streets = streets.slice(1);
    if (streets.at(-1) === own) streets.pop();
  }
  return streets.map((s) => s.replace(/\bAve$/, "Av")).filter((s, i, all) => s !== all[i - 1]);
}

/** "via A, B and C", or null when no street is listed. */
function viaStreets(steps) {
  const streets = detourStreets(steps);
  if (streets.length === 0) return null;
  return `via ${streets.length === 1 ? streets[0] : `${streets.slice(0, -1).join(", ")} and ${streets.at(-1)}`}`;
}

/** "Detour via A, B and C", or "Detour" when no street is listed. */
function detourLabel(steps) {
  const via = viaStreets(steps);
  return via === null ? "Detour" : `Detour ${via}`;
}

/** 450 -> "7:30 am", 0 -> "midnight", 720 -> "noon". */
function clockWords(minutes) {
  if (minutes === 0) return "midnight";
  if (minutes === 720) return "noon";
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}${minute === 0 ? "" : `:${String(minute).padStart(2, "0")}`} ${hour < 12 ? "am" : "pm"}`;
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A route file's daily hours in words ("Weekdays 8 am to midnight"), or null for all day or hours that can't be read. */
function hoursWords(hours) {
  const read = routeFileHours(hours);
  if (read === null || read === "all day") return null;
  const days = [...new Set(read.days)].sort();
  const key = days.join("");
  const named = key === "01234" ? "Weekdays" : key === "56" ? "Weekends" : key === "0123456" ? "Daily" : days.map((d) => DAY_NAMES[d]).join(", ");
  return `${named} ${clockWords(read.start)} to ${clockWords(read.end)}`;
}

let dateFormat = null;

/** "until Jan 31", with the year when it isn't `now`'s and the time unless the day's last minute; null when `end` can't be read. */
function untilWords(end, now) {
  const at = instantOf(end);
  if (Number.isNaN(at)) return null;
  // Made on first use, as localClock()'s is.
  dateFormat ??= new Intl.DateTimeFormat("en-US", { timeZone: SEPTA_TIME_ZONE, year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const part = (date) => Object.fromEntries(dateFormat.formatToParts(date).map(({ type, value }) => [type, value]));
  const p = part(new Date(at));
  const minutes = Number(p.hour) * 60 + Number(p.minute);
  const year = p.year === part(now).year ? "" : `, ${p.year}`;
  const time = minutes === 23 * 60 + 59 ? "" : `, ${clockWords(minutes)}`;
  return `until ${p.month} ${p.day}${year}${time}`;
}

const text = (value) => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

/**
 * A notice's words, folded and unfolded.
 *
 * @param notice detourNotices()'s.
 * @returns `{under, about}`: `under` the line under its title, the
 *   streets it takes, else its hours and end, else null; `about` the
 *   first line unfolded, its reason and (when `under` gave the streets)
 *   its hours and end, joined by " · ", or null.
 */
export function noticeWords({ via, when, reason }) {
  const about = [reason, via === null ? null : when].filter((w) => w !== null).join(" · ");
  return { under: via ?? when, about: about === "" ? null : about };
}

/**
 * A route's detours in effect, as notices for its panels.
 *
 * @param detours a route file's `detours`.
 * @param directions routeDirections()'s, or null when not read.
 * @param {Date} now
 * @returns `[{key, direction_id, title, via, when, reason, message,
 *   bypassed}]` in the file's order, detours (`kind` "detour") in effect
 *   (detourInEffect) only: `key` its `source_key`, else its index, to
 *   tell it apart; `title` "Southbound detour", or "Detour" when its
 *   direction isn't listed; `via` "via A and B", or null with no street;
 *   `when` its daily hours and end ("Weekdays 8 am to midnight, until Dec
 *   21, 5 pm"), or null; `reason` and `message` SEPTA's words, or null;
 *   `bypassed` its bypassed `stop_id`s when they run unbroken, once,
 *   through its direction's stops (as the diagram draws it), else null.
 */
export function detourNotices(detours, directions, now) {
  return noticesOf("detour", detours, now).map(({ detour, words }) => {
    const direction = directionOf(detour, directions);
    const ids = detour.bypassed_stops;
    const listed = Array.isArray(direction?.stops) ? direction.stops.map((s) => s.stop_id) : [];
    const runs = Array.isArray(ids) && ids.length > 0 && ids.every((id) => typeof id === "string") && runIndex(listed, ids) !== -1;
    return {
      ...words,
      direction_id: direction === undefined ? null : direction.direction_id,
      title: direction?.name ? `${direction.name} detour` : "Detour",
      via: viaStreets(detour.route_steps),
      bypassed: runs ? [...ids] : null,
    };
  });
}

/**
 * A route's closed stops in effect, in words.
 *
 * @param detours a route file's `detours`.
 * @param directions routeDirections()'s, or null when not read.
 * @param {Date} now
 * @returns `[{key, direction, place, when, reason, message}]` in the file's
 *   order, closures (`kind` "stop_closure") in effect (detourInEffect)
 *   only: `direction` "Southbound", or null when its direction isn't
 *   listed; `place` SEPTA's name for where the stop is, or null; the rest
 *   as detourNotices()'s.
 */
export function closureNotices(detours, directions, now) {
  return noticesOf("stop_closure", detours, now).map(({ detour, words }) => ({
    ...words,
    direction: directionOf(detour, directions)?.name ?? null,
    place: text(detour.location_start),
  }));
}

/** The listed direction a route file's detour names, or undefined. */
const directionOf = (detour, directions) =>
  Number.isInteger(detour.direction_id) ? (directions ?? []).find((d) => d.direction_id === detour.direction_id) : undefined;

/** A route file's detours of `kind` in effect, each with the `words` every kind has: `{key, when, reason, message}`. */
function noticesOf(kind, detours, now) {
  if (!Array.isArray(detours)) return [];
  const found = [];
  detours.forEach((detour, i) => {
    if (detour?.kind !== kind || !detourInEffect(detour, now)) return;
    const when = [hoursWords(detour.hours), untilWords(detour.end, now)].filter((w) => w !== null).join(", ");
    found.push({
      detour,
      words: {
        key: text(detour.source_key) ?? String(i),
        when: when === "" ? null : when.charAt(0).toUpperCase() + when.slice(1),
        reason: text(detour.reason),
        message: text(detour.message),
      },
    });
  });
  return found;
}

/** A route file's detour `path` as `[lon, lat]` points, or null when it has fewer than two or any can't be read. */
function pathOf(path) {
  if (!Array.isArray(path) || path.length < 2 || !path.every(isPosition)) return null;
  return path.map(([lon, lat]) => [lon, lat]);
}

/** The index of the one place `ids` run unbroken through `stopIds`, or -1 if none or more than one. */
export function runIndex(stopIds, ids) {
  let found = -1;
  for (let i = 0; i + ids.length <= stopIds.length; i++) {
    if (!ids.every((id, j) => stopIds[i + j] === id)) continue;
    if (found !== -1) return -1;
    found = i;
  }
  return found;
}

/**
 * The stretch of a direction's stops that each detour in effect skips, unjoined, in the detours' order.
 *
 * A detour counts when its `kind` is "detour", its `direction_id` is the
 * direction's (so not null), it is in effect (detourInEffect), and its
 * `bypassed_stops` run unbroken through the direction's stops in exactly
 * one place. Any other detour is left off: drawn on a guess, it would be
 * worse than missing.
 */
function bypassSpans(detours, direction, now) {
  if (!Array.isArray(detours) || !Array.isArray(direction.stops)) return [];
  const stopIds = direction.stops.map((s) => s.stop_id);
  const spans = [];
  for (const detour of detours) {
    if (detour?.kind !== "detour" || detour.direction_id !== direction.direction_id) continue;
    const ids = detour.bypassed_stops;
    if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === "string")) continue;
    if (!detourInEffect(detour, now)) continue;
    const first = runIndex(stopIds, ids);
    if (first === -1) continue;
    const path = pathOf(detour.path);
    spans.push({ first, last: first + ids.length - 1, labels: [detourLabel(detour.route_steps)], paths: path === null ? [] : [path] });
  }
  return spans;
}

/**
 * The notices of detours in effect that skip a stop in one direction, as
 * diagramSpans() counts them: a detour whose bypassed stops aren't placed
 * is left off, since it may not touch the stop.
 *
 * @param detours a route file's `detours`.
 * @param directions routeDirections()'s, or null when not read.
 * @param directionId the direction's `direction_id`.
 * @param stopId the stop's `stop_id`.
 * @param {Date} now
 * @returns detourNotices()'s.
 */
export function stopDetourNotices(detours, directions, directionId, stopId, now) {
  return detourNotices(detours, directions, now).filter((n) => n.direction_id === directionId && n.bypassed !== null && n.bypassed.includes(stopId));
}

/**
 * The stretches of a direction's stop list that detours in effect skip.
 *
 * Which detours count is set out at bypassSpans(). Stretches that overlap
 * or touch are joined.
 *
 * @param detours a route file's `detours`.
 * @param direction routeDirections()'s `{direction_id, stops}`.
 * @param {Date} now
 * @returns `[{first, last, labels, paths}]` in stop order: the indices in
 *   `stops` of the first and last stop skipped, each detour's "Detour via
 *   …" text, in stop order, and each detour's `path` (`[lon, lat]` points),
 *   left out when it has fewer than two points or any that can't be read.
 */
export function diagramSpans(detours, direction, now) {
  const spans = bypassSpans(detours, direction, now);
  spans.sort((a, b) => a.first - b.first || a.last - b.last);
  const joined = [];
  for (const span of spans) {
    const prev = joined.at(-1);
    if (prev !== undefined && span.first <= prev.last + 1) {
      prev.last = Math.max(prev.last, span.last);
      prev.labels.push(...span.labels);
      prev.paths.push(...span.paths);
    } else {
      joined.push(span);
    }
  }
  return joined;
}

/** Marks of one kind closer than this, in metres, draw as one. */
export const SAME_PLACE_METRES = 30;

const KINDS = new Set(["detour", "stop_closure"]);
export const METRES_PER_DEGREE_LAT = 110_574;
export const METRES_PER_DEGREE_LON_AT_EQUATOR = 111_320;

/** Whether `position` is a `[lon, lat]` in range. */
function isPosition(position) {
  if (!Array.isArray(position)) return false;
  const [lon, lat] = position;
  return Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90;
}

/** `[lon, lat]` if `geometry` is a Point in range, else null. */
function pointOf(geometry) {
  if (geometry?.type !== "Point" || !isPosition(geometry.coordinates)) return null;
  const [lon, lat] = geometry.coordinates;
  return [lon, lat];
}

/** How near, in metres, each end of a detour's skipped stretch must be to the route's line for the line to be cut there. */
export const SKIP_MATCH_METRES = 30;

/** The nearest point of the line `coords` to `point`: `{i, at, point, metres}`, on the segment from `coords[i]`, `at` its distance along in segments. */
function nearestOnLine(point, coords) {
  const east = METRES_PER_DEGREE_LON_AT_EQUATOR * Math.cos((point[1] * Math.PI) / 180);
  const xy = ([lon, lat]) => [(lon - point[0]) * east, (lat - point[1]) * METRES_PER_DEGREE_LAT];
  let best = null;
  for (let i = 0; i < coords.length - 1; i++) {
    const [ax, ay] = xy(coords[i]);
    const [bx, by] = xy(coords[i + 1]);
    const [dx, dy] = [bx - ax, by - ay];
    const length2 = dx * dx + dy * dy;
    const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length2));
    const metres = Math.hypot(ax + t * dx, ay + t * dy);
    if (best === null || metres < best.metres) {
      const [lon0, lat0] = coords[i];
      const [lon1, lat1] = coords[i + 1];
      best = { i, at: i + t, point: [lon0 + t * (lon1 - lon0), lat0 + t * (lat1 - lat0)], metres };
    }
  }
  return best;
}

/** Whether a line's coordinates hold two different points, so it draws as a line. */
const drawsAsLine = (coords) => coords.some(([lon, lat]) => lon !== coords[0][0] || lat !== coords[0][1]);

/** `feature`'s line cut where it passes `from` and `to`, the piece between marked skipped; uncut when either end is off it or they run backwards. */
function cutSkipped(feature, from, to) {
  const coords = feature.geometry.coordinates;
  const a = nearestOnLine(from, coords);
  const b = nearestOnLine(to, coords);
  if (a === null || b === null || a.metres > SKIP_MATCH_METRES || b.metres > SKIP_MATCH_METRES || a.at >= b.at) return [feature];
  const pieces = [
    { coordinates: [...coords.slice(0, a.i + 1), a.point], skipped: false },
    { coordinates: [a.point, ...coords.slice(a.i + 1, b.i + 1), b.point], skipped: true },
    { coordinates: [b.point, ...coords.slice(b.i + 1)], skipped: false },
  ];
  return pieces
    .filter(({ coordinates }) => drawsAsLine(coordinates))
    .map(({ coordinates, skipped }) => ({ type: "Feature", geometry: { type: "LineString", coordinates }, properties: { ...feature.properties, skipped } }));
}

/**
 * A route's lines with the stretches its detours in effect skip cut out
 * and marked, for the route's view to draw dashed.
 *
 * @param lines routeLines()'s FeatureCollection.
 * @param detours the route file's `detours`.
 * @param {Date} now
 * @returns the same lines, each feature with `skipped`: true on a piece a
 *   detour skips. A detour with no `direction_id`, no readable `skipped`
 *   line, or an end more than SKIP_MATCH_METRES off its direction's line
 *   cuts nothing, so the line stays solid rather than dashed on a guess.
 */
export function skippedPieces(lines, detours, now) {
  const skipping = (Array.isArray(detours) ? detours : []).filter(
    (d) => Number.isInteger(d?.direction_id) && Array.isArray(d.skipped) && d.skipped.length >= 2 && d.skipped.every(isPosition) && detourInEffect(d, now),
  );
  let features = lines.features.map((f) => ({ ...f, properties: { ...f.properties, skipped: false } }));
  for (const { direction_id, skipped } of skipping) {
    features = features.flatMap((f) => (f.properties.skipped || f.properties.direction_id !== direction_id ? [f] : cutSkipped(f, skipped[0], skipped.at(-1))));
  }
  return { type: "FeatureCollection", features };
}

/** A closure this close to a stop, in metres, is said to be near it. */
export const CLOSURE_NEAR_METRES = 40;

/**
 * SEPTA's names for the places of closures in effect near a stop, for one
 * direction, each name once.
 *
 * A closure counts when its `kind` is "stop_closure", its `direction_id`
 * is the given one, it is in effect (detourInEffect), and its
 * `start_point` is within CLOSURE_NEAR_METRES of the stop. The notice
 * names no stop, so nearness is all that ties it to one.
 *
 * @param detours a route file's `detours`.
 * @param directionId the row's `direction_id`.
 * @param position the stop's `[lon, lat]`, or null, which matches none.
 * @param {Date} now
 * @returns `location_start` of each, trimmed, or null where it is missing
 *   or blank.
 */
export function stopClosurePlaces(detours, directionId, position, now) {
  if (!Array.isArray(detours) || !isPosition(position)) return [];
  const places = new Set();
  for (const closure of detours) {
    if (closure?.kind !== "stop_closure" || !Number.isInteger(directionId) || closure.direction_id !== directionId) continue;
    const point = [closure.start_point?.lon, closure.start_point?.lat];
    if (!isPosition(point) || metresApart(point, position) > CLOSURE_NEAR_METRES) continue;
    if (!detourInEffect(closure, now)) continue;
    const place = typeof closure.location_start === "string" ? closure.location_start.trim() : "";
    places.add(place === "" ? null : place);
  }
  return [...places];
}

/** Metres between two nearby `[lon, lat]` points, on a flat approximation. */
function metresApart([lon1, lat1], [lon2, lat2]) {
  const dx = (lon2 - lon1) * METRES_PER_DEGREE_LON_AT_EQUATOR * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  const dy = (lat2 - lat1) * METRES_PER_DEGREE_LAT;
  return Math.hypot(dx, dy);
}

/**
 * The routes whose detours the map draws.
 *
 * @param vehicleKey the open vehicle's route key once its trip is drawn, else null.
 * @param rows stopRows()'s rows for the open stop or place once they are ready, else null.
 * @param focus the key of the route on view, or null.
 * @returns a Set of route keys: the vehicle's, else the rows', else the
 *   route on view's; or null for every route.
 */
export function detourRoutes(vehicleKey, rows, focus) {
  if (vehicleKey !== null) return new Set([vehicleKey]);
  if (rows !== null) return new Set(rows.map((row) => row.key));
  return focus === null ? null : new Set([focus]);
}

/** The features of `starts.geojson` or `paths.geojson` that are of the routes `keys` (detourRoutes()'s). */
export const ofRoutes = (features, keys) => (keys === null ? features : features.filter((f) => keys.has(f.properties?.key)));

/**
 * The detour and closure marks in effect at `now` (see `inEffect`), joined
 * into places: marks join when within SAME_PLACE_METRES of another of the
 * place.
 *
 * @param features `starts.geojson`'s features.
 * @param {Date} now
 * @param sameKind whether only marks of one kind join, as the map draws them.
 * @returns each place as its marks, `[{id, key, source_key, kind, point}]`,
 *   in the order of each place's first. `id` names one mark: its
 *   `source_key`, with ".2" after it for a detour's second; or null without
 *   one. A mark of another kind, or without a readable point, is left off.
 */
export function markPlaces(features, now, sameKind) {
  const counted = new Map();
  const places = [];
  for (const { geometry, properties } of features) {
    const { key, kind } = properties;
    const source_key = text(properties.source_key);
    const nth = (counted.get(source_key) ?? 0) + 1;
    counted.set(source_key, nth);
    const point = pointOf(geometry);
    if (point === null || !KINDS.has(kind) || !inEffect(properties, now)) continue;
    const id = source_key === null || nth === 1 ? source_key : `${source_key}.${nth}`;
    const near = places.filter((marks) => marks.some((m) => (!sameKind || m.kind === kind) && metresApart(m.point, point) < SAME_PLACE_METRES));
    const mark = { id, key, source_key, kind, point };
    if (near.length === 0) {
      places.push([mark]);
      continue;
    }
    // A mark near two places joins them, into the earlier one.
    const [first, ...rest] = near;
    first.push(mark, ...rest.flat());
    for (const marks of rest) places.splice(places.indexOf(marks), 1);
  }
  return places;
}

/**
 * The marks to draw at `now`, one per kind and place. A place is drawn at
 * its first mark's point, one phldetours.fyi placed, rather than at an
 * average no one did.
 *
 * @param features `starts.geojson`'s features.
 * @param {Date} now
 * @param open the `id`s (markPlaces()'s) of the marks at the open place.
 * @returns a FeatureCollection of Points with `properties: {kind, id,
 *   open}`, in the order of markPlaces(): `id` one of its marks', or null
 *   when none has one; `open` whether it is at the open place.
 */
export function markCollection(features, now, open = new Set()) {
  return {
    type: "FeatureCollection",
    features: markPlaces(features, now, true).map((marks) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: marks[0].point },
      properties: { kind: marks[0].kind, id: marks.find((m) => m.id !== null)?.id ?? null, open: marks.some((m) => open.has(m.id)) },
    })),
  };
}

/**
 * The detour paths to draw at `now`.
 *
 * @param features `paths.geojson`'s features.
 * @param {Date} now
 * @param open the `source_key`s of the detours at the open place.
 * @returns a FeatureCollection of the LineStrings of detours in effect (see
 *   `inEffect`), with `properties: {open}`, in their order. A path whose
 *   line has fewer than two points, or a point out of range, is left off.
 */
export function pathCollection(features, now, open = new Set()) {
  const kept = features.filter(
    ({ geometry, properties }) =>
      geometry?.type === "LineString" &&
      Array.isArray(geometry.coordinates) &&
      geometry.coordinates.length >= 2 &&
      geometry.coordinates.every(isPosition) &&
      properties.kind === "detour" &&
      inEffect(properties, now),
  );
  return {
    type: "FeatureCollection",
    features: kept.map(({ geometry, properties }) => ({ type: "Feature", geometry, properties: { open: open.has(properties.source_key) } })),
  };
}

const SEP = "|";

/** What ends the image id of an open place's mark, drawn OPEN_SCALE as large. */
const LARGE = "large";

/** The image id of a detour's diamond: its fill and edge colours. */
const diamondId = ({ fill, edge }) => ["diamond", fill, edge].join(SEP);

/** The image id of a closed stop's square: its fill, stripe ink and edge colours. */
const closureId = ({ fill, ink, edge }) => ["closure", fill, ink, edge].join(SEP);

const largeId = (id) => [id, LARGE].join(SEP);

/**
 * Read a mark's image id back.
 *
 * @returns `{kind: "diamond", fill, edge, scale}`, `{kind: "closure", fill,
 *   ink, edge, scale}` (`scale` how many times its usual size it is), or
 *   null for any other id.
 */
export function parseMarkId(id) {
  const [kind, ...parts] = id.split(SEP);
  const large = parts.at(-1) === LARGE;
  if (large) parts.pop();
  const scale = large ? OPEN_SCALE : 1;
  if (kind === "diamond" && parts.length === 2) return { kind, fill: parts[0], edge: parts[1], scale };
  if (kind === "closure" && parts.length === 3) return { kind, fill: parts[0], ink: parts[1], edge: parts[2], scale };
  return null;
}

/** A mark's size at street scale, from zoom 15: the diamond's span corner to corner, the closure's side. */
export const DIAMOND_SPAN = 12;
export const CLOSURE_SIDE = 11;
/** The marks' scale at the city view, zoom 11 and out: an 8 px diamond. */
const CITY_SCALE = 8 / DIAMOND_SPAN;
/** How many times its street-scale size the open place's mark is, at every zoom. */
export const OPEN_SCALE = 1.75;

export const MARKS_SOURCE = "detour-marks";
export const MARKS_LAYER = "detour-marks";
export const PATHS_SOURCE = "detour-paths";

/** A value interpolated linearly by zoom between `[zoom, value]` stops. */
const byZoom = (stops) => ["interpolate", ["linear"], ["zoom"], ...stops.flat()];

/**
 * The detour paths' layers: a land casing, then the magenta line over it;
 * then the same for the open place's, which show at every zoom.
 *
 * @param minzoom the zoom below which the others are left off.
 */
export function pathLayers(t, minzoom) {
  const line = { type: "line", source: PATHS_SOURCE, layout: { "line-cap": "round", "line-join": "round" } };
  const casing = { "line-color": t.land, "line-width": byZoom([[13.5, 5], [18, 7]]) };
  const path = { "line-color": DETOUR, "line-width": byZoom([[13.5, 3], [18, 5]]) };
  const open = ["get", "open"];
  return [
    { ...line, id: "detour-path-casings", minzoom, paint: casing },
    { ...line, id: "detour-paths", minzoom, paint: path },
    { ...line, id: "open-detour-path-casings", filter: open, paint: casing },
    { ...line, id: "open-detour-paths", filter: open, paint: path },
  ];
}

/**
 * The marks' layer: a magenta diamond per detour place, a striped square
 * per closure place, large and on top for the open place. Every mark is
 * drawn, and names that would cover one are left out: the marks are data,
 * the names only orientation.
 */
export function markLayers(t) {
  // Edged like the land in light mode, in cream in dark, as the capsules are.
  const diamond = diamondId({ fill: DETOUR, edge: t.dark ? t.mapKeyStroke : t.land });
  const closure = closureId({ fill: DETOUR, ink: t.closureInk, edge: t.dark ? t.mapKeyStroke : t.closureInk });
  const byKind = (forDetour, forClosure) => ["match", ["get", "kind"], "detour", forDetour, forClosure];
  return [
    {
      id: MARKS_LAYER,
      type: "symbol",
      source: MARKS_SOURCE,
      layout: {
        "icon-image": ["case", ["get", "open"], byKind(largeId(diamond), largeId(closure)), byKind(diamond, closure)],
        "icon-size": byZoom([[11, ["case", ["get", "open"], 1, CITY_SCALE]], [15, 1]]),
        "symbol-sort-key": ["case", ["get", "open"], 1, 0],
        "icon-allow-overlap": true,
        "icon-ignore-placement": false,
        "icon-rotation-alignment": "viewport",
      },
    },
  ];
}
