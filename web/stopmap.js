// The stop panel's map: which vehicles it draws and how it is framed
// (DESIGN.md, "The stop panel", "The map").

/** The zoom a stop with no vehicle to frame is shown at: street scale. */
export const STREET_ZOOM = 16.6;
/** The closest a framing of the stop and its vehicles comes, so a vehicle at the stop doesn't zoom in past the streets. */
export const FRAME_MAX_ZOOM = 16;

/** The stop's mark, in CSS pixels: a small square, a leader up and to the right, and the key at its end. */
export const STOP_SIDE = 8;
export const STOP_EDGE = 1.6;
/** How far the key's centre sits right of and above the stop's, so the leader runs at 45 degrees, 34 px long. */
export const KEY_OFFSET = 24;
export const LEADER_WIDTH = 1.3;
export const KEY_SIDE = 22;
export const KEY_RADIUS = 5;
export const KEY_OUTLINE = 1.5;
/** The white square inside the key, as a share of its side: a stop's square on the accent. */
export const KEY_INNER = 0.34;

export const STOP_SOURCE = "stop-key";

const SEP = "|";

/** The image id of the stop's mark and key: its colours. */
export function stopKeyId(t) {
  return ["stopkey", t.stopFill, t.stopStroke, t.ink, t.accent, t.onAccent, t.mapKeyStroke].join(SEP);
}

/**
 * Read a stop key's image id back.
 *
 * @returns `{kind: "stopkey", fill, stroke, leader, accent, onAccent,
 *   edge}`, or null for any other id.
 */
export function parseStopKeyId(id) {
  const [kind, ...parts] = id.split(SEP);
  if (kind !== "stopkey" || parts.length !== 6) return null;
  const [fill, stroke, leader, accent, onAccent, edge] = parts;
  return { kind, fill, stroke, leader, accent, onAccent, edge };
}

/** The stop at `position` (`[lon, lat]`) as a FeatureCollection for the key's layer; empty for null. */
export function stopCollection(position) {
  const features = position === null ? [] : [{ type: "Feature", geometry: { type: "Point", coordinates: position }, properties: {} }];
  return { type: "FeatureCollection", features };
}

/**
 * The stop's layer: its mark and key, at every zoom, never hidden by a
 * name. The image is centred on the stop, so the key rides its leader.
 */
export function stopLayers(t) {
  return [
    {
      id: "stop-key",
      type: "symbol",
      source: STOP_SOURCE,
      layout: {
        "icon-image": stopKeyId(t),
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
      },
    },
  ];
}

/** The `vehicle_id`s with a live time at the stop: the vehicles its map draws. */
export function stopVehicleIds(rows) {
  return new Set(rows.flatMap((row) => row.times.map((t) => t.vehicle_id)));
}

/**
 * How the map frames the stop: on the stop and each row's next vehicle.
 *
 * Only a row's next time counts: framing a later vehicle when the next has
 * no position would zoom out for the wrong trip.
 *
 * @param position the stop's `[lon, lat]`, or null.
 * @param rows stopRows()'s.
 * @param positions a Map from `vehicle_id` to `[lon, lat]`.
 * @returns null when the stop's position is unknown; `{center, zoom}` at
 *   STREET_ZOOM when no row's next vehicle has a position; else
 *   `{bounds: [[west, south], [east, north]], maxZoom}`.
 */
export function stopFrame(position, rows, positions) {
  if (position === null) return null;
  const points = rows
    .map((row) => (row.times.length > 0 ? positions.get(row.times[0].vehicle_id) : undefined))
    .filter((p) => p !== undefined);
  if (points.length === 0) return { center: position, zoom: STREET_ZOOM };
  const lons = [position[0], ...points.map((p) => p[0])];
  const lats = [position[1], ...points.map((p) => p[1])];
  return {
    bounds: [
      [Math.min(...lons), Math.min(...lats)],
      [Math.max(...lons), Math.max(...lats)],
    ],
    maxZoom: FRAME_MAX_ZOOM,
  };
}
