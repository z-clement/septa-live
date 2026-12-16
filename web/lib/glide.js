// A vehicle's glide to each new position (docs/design.md, "The map").

/** How long a glide lasts: under a second, so it takes the jolt out of the jump without showing places the feed never reported. */
export const GLIDE_MS = 800;

/** Ease in and out, so a glide neither starts nor stops with a jerk: 0 at 0, 1 at 1. */
export const glideEase = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);

/** How far a glide has gone, eased, `elapsed` milliseconds after it started: 0 to 1. */
export const glideProgress = (elapsed) => glideEase(Math.min(Math.max(elapsed / GLIDE_MS, 0), 1));

const positions = (collection) => new Map(collection.features.map((f) => [f.properties.vehicle_id, f.geometry.coordinates]));

/** Whether a vehicle in both collections (vehicleCollection()'s) has moved, so a glide is needed. */
export function moved(from, to) {
  const before = positions(from);
  return to.features.some((f) => {
    const was = before.get(f.properties.vehicle_id);
    return was !== undefined && (was[0] !== f.geometry.coordinates[0] || was[1] !== f.geometry.coordinates[1]);
  });
}

/**
 * The vehicles part way through a glide.
 *
 * @param from the collection drawn when the glide started.
 * @param to the collection it glides to, whose looks it takes at once.
 * @param progress glideProgress()'s.
 * @returns `to` with each vehicle that is also in `from` placed `progress`
 *   of the way from its old position to its new one; a vehicle new in
 *   `to` is at its position, and one gone from it is left off.
 */
export function glideCollection(from, to, progress) {
  const before = positions(from);
  const features = to.features.map((f) => {
    const was = before.get(f.properties.vehicle_id);
    if (was === undefined) return f;
    const [lon, lat] = f.geometry.coordinates;
    const coordinates = [was[0] + (lon - was[0]) * progress, was[1] + (lat - was[1]) * progress];
    return { ...f, geometry: { ...f.geometry, coordinates } };
  });
  return { ...to, features };
}
