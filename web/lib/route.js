// A route on view: its detail file from phldetours.fyi, and its lines (docs/design.md, "A route's view").

import { CASING_WIDTH, LINE_WIDTH, fade, lineCasing, width } from "./network.js";
import { SCHEMA_VERSION, SchemaError } from "./status.js";

export const ROUTE_SOURCE = "route";

/** The address's query parameter naming the route on view. */
const PARAM = "route";
/** The address's query parameter naming the direction on view, a `direction_id`. */
const DIR_PARAM = "dir";

/** The key of the route on view in a `location.search`, or null when there is none. */
export function routeParam(search) {
  const key = new URLSearchParams(search).get(PARAM);
  return key === null || key === "" ? null : key;
}

/** The `direction_id` on view in a `location.search`, or null when there is none or it isn't a whole number. */
export function directionParam(search) {
  const id = new URLSearchParams(search).get(DIR_PARAM);
  return id !== null && /^\d+$/.test(id) ? Number(id) : null;
}

const query = (params) => {
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
};

/**
 * A `location.search` with the route on view set to `key`, or removed for
 * null; other parameters stay, except the direction, which belongs to the
 * route it was picked on.
 */
export function withRoute(search, key) {
  const params = new URLSearchParams(search);
  params.delete(DIR_PARAM);
  if (key === null) params.delete(PARAM);
  else params.set(PARAM, key);
  return query(params);
}

/** A `location.search` with the direction on view set to `id`, or removed for null; other parameters stay. */
export function withDirection(search, id) {
  const params = new URLSearchParams(search);
  if (id === null) params.delete(DIR_PARAM);
  else params.set(DIR_PARAM, String(id));
  return query(params);
}

/** The map's closest zoom, MapLibre's by default: it ignores an address that asks for a closer one. */
const MAX_ZOOM = 22;

/** Whether a `location.hash` holds a map view as MapLibre writes it for a map that is neither turned nor tilted, `#zoom/lat/lon`. */
export function hasMapView(hash) {
  const parts = hash.replace(/^#/, "").split("/");
  if (parts.length !== 3 || !parts.every((part) => /^-?\d+(\.\d+)?$/.test(part))) return false;
  const [zoom, lat] = parts.map(Number);
  return zoom >= 0 && zoom <= MAX_ZOOM && Math.abs(lat) <= 90;
}

/**
 * A routes.json entry's `bounds`, as MapLibre's `fitBounds` takes them.
 *
 * @returns `[[west, south], [east, north]]`, or null when they are
 *   missing (a route with no shapes) or can't be read.
 */
export function routeBounds(entry) {
  const b = entry?.bounds;
  if (!Array.isArray(b) || b.length !== 2 || !b.every(isPosition)) return null;
  const [[west, south], [east, north]] = b;
  return west > east || south > north ? null : b;
}

/** A piece with fewer trips than this share of its direction's busiest is rare: a variant, not the usual line. */
export const RARE_SHARE = 0.05;
/** How strongly a rare piece shows. */
const RARE_ALPHA = 0.5;
/** How strongly the direction not on view shows, its lines and its vehicles: stronger than a rare piece, so it doesn't read as one. */
export const OTHER_DIRECTION_ALPHA = 0.6;
const RARE_WIDTH = width([[11, 1.5], [15, 2.5], [18, 4]]);

/**
 * Check a `routes/<key>.json` before it is read.
 *
 * @throws {SchemaError} unless it is an object of SCHEMA_VERSION.
 * @throws {Error} when it is for another route.
 */
export function checkRouteDetail(detail, key) {
  if (typeof detail !== "object" || detail === null || Array.isArray(detail)) {
    throw new SchemaError(`routes/${key}.json is not an object`);
  }
  if (detail.schema_version !== SCHEMA_VERSION) {
    throw new SchemaError(`routes/${key}.json has schema_version ${JSON.stringify(detail.schema_version)}, not ${SCHEMA_VERSION}`);
  }
  if (detail.key !== key) throw new Error(`routes/${key}.json is for ${JSON.stringify(detail.key)}`);
}

const isPosition = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

/** A shape piece's line, direction and trip count, or null if any can't be read. */
function pieceOf(feature) {
  const coordinates = feature?.geometry?.type === "LineString" ? feature.geometry.coordinates : null;
  if (!Array.isArray(coordinates) || coordinates.length < 2 || !coordinates.every(isPosition)) return null;
  const { direction_id, trip_count } = feature.properties ?? {};
  if (!Number.isInteger(direction_id) || !Number.isInteger(trip_count) || trip_count < 0) return null;
  return { coordinates, direction_id, trip_count };
}

/**
 * The route's lines, for ROUTE_SOURCE.
 *
 * @param detail a checked `routes/<key>.json`.
 * @returns a FeatureCollection of LineStrings with `direction_id` and
 *   `rare` (fewer than RARE_SHARE of the trips of its direction's busiest
 *   piece). A piece whose line, direction or trip count can't be read is
 *   left off.
 */
export function routeLines(detail) {
  const pieces = (detail.shapes?.features ?? []).map(pieceOf).filter((p) => p !== null);
  const busiest = new Map();
  for (const { direction_id, trip_count } of pieces) {
    busiest.set(direction_id, Math.max(busiest.get(direction_id) ?? 0, trip_count));
  }
  return {
    type: "FeatureCollection",
    features: pieces.map(({ coordinates, direction_id, trip_count }) => ({
      type: "Feature",
      geometry: { type: "LineString", coordinates },
      properties: { direction_id, rare: trip_count < RARE_SHARE * busiest.get(direction_id) },
    })),
  };
}

/**
 * A route's line colours: its colour, its casing, and its rare pieces'
 * faded colour.
 *
 * In light mode the casing is the network's coloured lines' (lineCasing);
 * in dark mode it is the cream of the map's marks, since most routes are
 * SEPTA's near-black and would vanish into the dark land.
 *
 * @param route the route's `routeBadge`; without a colour it is drawn in
 *   the grey of a vehicle with no trip.
 * @returns `{line, casing, rare}`.
 */
export function routePaint(t, route) {
  const line = route.color ?? t.noTrip;
  const casing = t.dark ? t.mapKeyStroke : lineCasing(t, route.text_color);
  return { line, casing, rare: fade(line, RARE_ALPHA, t.land) };
}

/**
 * Layers for route lines from `source`, whose features carry `rare`: the
 * rare pieces thin and faint, then the usual lines' casings, then the
 * lines, so lines that overlap aren't parted by a casing.
 *
 * @param prefix the layers' ids start with it.
 * @param paint routePaint()'s shape; each colour may be an expression.
 * @param layout added to each layer's layout.
 * @param where a filter the features must also pass, or null for all.
 */
export function lineLayers(prefix, source, paint, layout = {}, where = null) {
  const round = { "line-cap": "round", "line-join": "round", ...layout };
  const only = (filter) => (where === null ? filter : ["all", where, filter]);
  const usual = only(["!", ["get", "rare"]]);
  return [
    {
      id: `${prefix}-rare`,
      type: "line",
      source,
      filter: only(["get", "rare"]),
      layout: round,
      paint: { "line-color": paint.rare, "line-width": RARE_WIDTH },
    },
    {
      id: `${prefix}-casing`,
      type: "line",
      source,
      filter: usual,
      layout: round,
      paint: { "line-color": paint.casing, "line-width": CASING_WIDTH },
    },
    {
      id: `${prefix}-line`,
      type: "line",
      source,
      filter: usual,
      layout: round,
      paint: { "line-color": paint.line, "line-width": LINE_WIDTH },
    },
  ];
}

/** A skipped stretch's dashes and gaps, in line widths. */
const SKIPPED_DASHES = [1.5, 1.2];

/**
 * The route on view's layers (lineLayers) in its colours (routePaint).
 *
 * With a direction on view, the other direction goes under it, uncased
 * and faded (OTHER_DIRECTION_ALPHA), its rare pieces as rare as ever; on
 * a street both share, the direction on view covers it. From
 * `skippedFrom` on, a piece a detour skips (skippedPieces()'s `skipped`)
 * is drawn faded and dashed, under the rest, so a street the route still
 * runs on stays solid.
 *
 * @param directionId the `direction_id` on view, or null for both alike.
 * @param skippedFrom the zoom a skipped piece turns dashed at, or null to
 *   draw every piece solid.
 */
export function routeLayers(t, route, directionId = null, skippedFrom = null) {
  const base =
    directionId === null
      ? lineLayers("route", ROUTE_SOURCE, routePaint(t, route))
      : leadingLayers(t, "route", ROUTE_SOURCE, route, ["==", ["get", "direction_id"], directionId]);
  if (skippedFrom === null) return base;
  const skipped = ["==", ["get", "skipped"], true];
  const solidUntil = ["step", ["zoom"], 1, skippedFrom, ["case", skipped, 0, 1]];
  const dashed = {
    id: "route-skipped",
    type: "line",
    source: ROUTE_SOURCE,
    minzoom: skippedFrom,
    filter: skipped,
    layout: { "line-join": "round" },
    paint: { "line-color": fade(routePaint(t, route).line, OTHER_DIRECTION_ALPHA, t.land), "line-width": LINE_WIDTH, "line-dasharray": SKIPPED_DASHES },
  };
  return [dashed, ...base.map((layer) => ({ ...layer, paint: { ...layer.paint, "line-opacity": solidUntil } }))];
}

/**
 * Layers for a route's lines from `source` where the features passing
 * `leads` lead (lineLayers) and the rest step back: under them, uncased
 * and faded (OTHER_DIRECTION_ALPHA), their rare pieces as rare as ever.
 *
 * @param prefix the layers' ids start with it.
 * @param route the route's `routeBadge`.
 * @param leads a filter expression.
 */
export function leadingLayers(t, prefix, source, route, leads) {
  const paint = routePaint(t, route);
  const other = ["!", leads];
  const round = { "line-cap": "round", "line-join": "round" };
  return [
    {
      id: `${prefix}-other-rare`,
      type: "line",
      source,
      filter: ["all", other, ["get", "rare"]],
      layout: round,
      paint: { "line-color": paint.rare, "line-width": RARE_WIDTH },
    },
    {
      id: `${prefix}-other-line`,
      type: "line",
      source,
      filter: ["all", other, ["!", ["get", "rare"]]],
      layout: round,
      paint: { "line-color": fade(paint.line, OTHER_DIRECTION_ALPHA, t.land), "line-width": LINE_WIDTH },
    },
    ...lineLayers(prefix, source, paint, {}, leads),
  ];
}
