// What a tap on the map lands on.

/** The side in pixels of the square around a tap that finds a mark: a finger is wider than one. */
export const TAP_SIZE = 44;

/**
 * The mark a tap lands on: the topmost under the point, else the nearest
 * the point within the tap's square.
 *
 * @param property the feature property that names a mark, such as "vehicle_id".
 * @param under the marks' layer's features under the tap's point, topmost
 *   first, as MapLibre's `queryRenderedFeatures` lists them.
 * @param around those within the TAP_SIZE square around the point.
 * @param point the tap, `{x, y}` in pixels.
 * @param project a feature's `[lon, lat]` to `{x, y}` in pixels.
 * @returns its name, or null when no mark with one is near.
 */
export function tapped(property, under, around, point, project) {
  const nameOf = (feature) => {
    const name = feature.properties?.[property];
    return typeof name === "string" && name !== "" ? name : null;
  };
  for (const feature of under) {
    const name = nameOf(feature);
    if (name !== null) return name;
  }
  let nearest = null;
  let best = Infinity;
  for (const feature of around) {
    const name = nameOf(feature);
    if (name === null) continue;
    const { x, y } = project(feature.geometry.coordinates);
    const distance = Math.hypot(x - point.x, y - point.y);
    if (distance < best) {
      best = distance;
      nearest = name;
    }
  }
  return nearest;
}
