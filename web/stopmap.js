// The stop panel's map: which vehicles it draws and how it is framed
// (DESIGN.md, "The stop panel", "The map").

/** The zoom a stop with no vehicle to frame is shown at: street scale. */
export const STREET_ZOOM = 16.6;
/** The closest a framing of the stop and its vehicles comes, so a vehicle at the stop doesn't zoom in past the streets. */
export const FRAME_MAX_ZOOM = 16;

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
