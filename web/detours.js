// Which of phldetours.fyi's detours are in effect at a moment, and the
// marks the map draws for them.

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
  const start = instantOf(properties.start);
  const end = instantOf(properties.end);
  const at = now.getTime();
  // NaN compares false, so an unreadable date fails the range check too.
  if (!(at >= start && at <= end)) return false;

  const hours = dailyHours(properties);
  if (hours === null) return false;
  if (hours === "all day") return true;
  const { day, minutes } = localClock(now);
  if (hours.start < hours.end) return hours.days.includes(day) && minutes >= hours.start && minutes < hours.end;
  const dayBefore = (day + 6) % 7;
  return (hours.days.includes(day) && minutes >= hours.start) || (hours.days.includes(dayBefore) && minutes < hours.end);
}

/** Marks of one kind closer than this, in metres, draw as one. */
export const SAME_PLACE_METRES = 30;

const KINDS = new Set(["detour", "stop_closure"]);
const METRES_PER_DEGREE_LAT = 110_574;
const METRES_PER_DEGREE_LON_AT_EQUATOR = 111_320;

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

/** Metres between two nearby `[lon, lat]` points, on a flat approximation. */
function metresApart([lon1, lat1], [lon2, lat2]) {
  const dx = (lon2 - lon1) * METRES_PER_DEGREE_LON_AT_EQUATOR * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  const dy = (lat2 - lat1) * METRES_PER_DEGREE_LAT;
  return Math.hypot(dx, dy);
}

/**
 * The detour and closure marks to draw at `now`, one per kind and place.
 *
 * Marks in effect (see `inEffect`) of one kind join when within
 * SAME_PLACE_METRES of another mark of the group. A group is drawn at its
 * first mark's point, a place phldetours.fyi placed, rather than at an
 * average no one did.
 *
 * @param features `starts.geojson`'s features.
 * @param {Date} now
 * @returns a FeatureCollection of Points with `properties: {kind}`, in the
 *   order of each group's first mark. A mark of another kind, or without
 *   a readable point, is left off.
 */
export function markCollection(features, now) {
  const groups = [];
  for (const { geometry, properties } of features) {
    const point = pointOf(geometry);
    if (point === null || !KINDS.has(properties.kind) || !inEffect(properties, now)) continue;
    const near = groups.filter(
      (g) => g.kind === properties.kind && g.points.some((p) => metresApart(p, point) < SAME_PLACE_METRES),
    );
    if (near.length === 0) {
      groups.push({ kind: properties.kind, points: [point] });
      continue;
    }
    // A mark near two groups joins them, into the earlier one.
    const [first, ...rest] = near;
    first.points.push(point, ...rest.flatMap((g) => g.points));
    for (const g of rest) groups.splice(groups.indexOf(g), 1);
  }
  return {
    type: "FeatureCollection",
    features: groups.map(({ kind, points }) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: points[0] },
      properties: { kind },
    })),
  };
}

/**
 * The detour paths to draw at `now`.
 *
 * @param features `paths.geojson`'s features.
 * @param {Date} now
 * @returns a FeatureCollection of the LineStrings of detours in effect (see
 *   `inEffect`), with no properties, in their order. A path whose line has
 *   fewer than two points, or a point out of range, is left off.
 */
export function pathCollection(features, now) {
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
    features: kept.map(({ geometry }) => ({ type: "Feature", geometry, properties: {} })),
  };
}

const SEP = "|";

/** The image id of a detour's diamond: its fill and edge colours. */
const diamondId = ({ fill, edge }) => ["diamond", fill, edge].join(SEP);

/** The image id of a closed stop's square: its fill, stripe ink and edge colours. */
const closureId = ({ fill, ink, edge }) => ["closure", fill, ink, edge].join(SEP);

/**
 * Read a mark's image id back.
 *
 * @returns `{kind: "diamond", fill, edge}`, `{kind: "closure", fill, ink,
 *   edge}`, or null for any other id.
 */
export function parseMarkId(id) {
  const [kind, ...parts] = id.split(SEP);
  if (kind === "diamond" && parts.length === 2) return { kind, fill: parts[0], edge: parts[1] };
  if (kind === "closure" && parts.length === 3) return { kind, fill: parts[0], ink: parts[1], edge: parts[2] };
  return null;
}

/** A mark's size at street scale, from zoom 15: the diamond's span corner to corner, the closure's side. */
export const DIAMOND_SPAN = 12;
export const CLOSURE_SIDE = 11;
/** The marks' scale at the city view, zoom 11 and out: an 8 px diamond. */
const CITY_SCALE = 8 / DIAMOND_SPAN;

export const MARKS_SOURCE = "detour-marks";
export const PATHS_SOURCE = "detour-paths";

/** A value interpolated linearly by zoom between `[zoom, value]` stops. */
const byZoom = (stops) => ["interpolate", ["linear"], ["zoom"], ...stops.flat()];

/**
 * The detour paths' layers: a land casing, then the magenta line over it.
 *
 * @param minzoom the zoom below which paths are left off.
 */
export function pathLayers(t, minzoom) {
  const line = { type: "line", source: PATHS_SOURCE, minzoom, layout: { "line-cap": "round", "line-join": "round" } };
  return [
    { ...line, id: "detour-path-casings", paint: { "line-color": t.land, "line-width": byZoom([[13.5, 5], [18, 7]]) } },
    { ...line, id: "detour-paths", paint: { "line-color": DETOUR, "line-width": byZoom([[13.5, 3], [18, 5]]) } },
  ];
}

/**
 * The marks' layer: a magenta diamond per detour place, a striped square
 * per closure place. Every mark is drawn, and names that would cover one
 * are left out: the marks are data, the names only orientation.
 */
export function markLayers(t) {
  // Edged like the land in light mode, in cream in dark, as the capsules are.
  const diamond = diamondId({ fill: DETOUR, edge: t.dark ? t.mapKeyStroke : t.land });
  const closure = closureId({ fill: DETOUR, ink: t.closureInk, edge: t.dark ? t.mapKeyStroke : t.closureInk });
  return [
    {
      id: "detour-marks",
      type: "symbol",
      source: MARKS_SOURCE,
      layout: {
        "icon-image": ["match", ["get", "kind"], "detour", diamond, closure],
        "icon-size": byZoom([[11, CITY_SCALE], [15, 1]]),
        "icon-allow-overlap": true,
        "icon-ignore-placement": false,
        "icon-rotation-alignment": "viewport",
      },
    },
  ];
}
