// A route on view: its detail file from phldetours.fyi, and its lines (DESIGN.md, "A route's view").

import { CASING_WIDTH, LINE_WIDTH, fade, lineCasing, width } from "./network.js";
import { SCHEMA_VERSION, SchemaError } from "./status.js";

export const ROUTE_SOURCE = "route";

/** A piece with fewer trips than this share of its direction's busiest is rare: a variant, not the usual line. */
export const RARE_SHARE = 0.05;
/** How strongly a rare piece shows. */
const RARE_ALPHA = 0.5;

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
 * The route's layers: its rare pieces thin and faint, then its usual
 * lines in its colour, cased like the network's coloured lines.
 *
 * @param route the route's `routeBadge`; without a colour it is drawn in
 *   the grey of a vehicle with no trip.
 */
export function routeLayers(t, route) {
  const color = route.color ?? t.noTrip;
  const round = { "line-cap": "round", "line-join": "round" };
  const usual = ["!", ["get", "rare"]];
  return [
    {
      id: "route-rare",
      type: "line",
      source: ROUTE_SOURCE,
      filter: ["get", "rare"],
      layout: round,
      paint: { "line-color": fade(color, RARE_ALPHA, t.land), "line-width": width([[11, 1.5], [15, 2.5], [18, 4]]) },
    },
    {
      id: "route-casing",
      type: "line",
      source: ROUTE_SOURCE,
      filter: usual,
      layout: round,
      paint: { "line-color": lineCasing(t, route.text_color), "line-width": CASING_WIDTH },
    },
    {
      id: "route-line",
      type: "line",
      source: ROUTE_SOURCE,
      filter: usual,
      layout: round,
      paint: { "line-color": color, "line-width": LINE_WIDTH },
    },
  ];
}
