// Joining the Worker's vehicles to phldetours.fyi's routes.

export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

/** The parts of a routes.json entry a capsule shows, or null if any is unusable. */
function capsuleOf(entry) {
  const { key, short_name: label, color, text_color } = entry;
  if (typeof label !== "string" || label.trim() === "") return null;
  if (!HEX_COLOR.test(color) || !HEX_COLOR.test(text_color)) return null;
  return { key, label, color, text_color };
}

/**
 * Give each vehicle the route its capsule shows.
 *
 * @param vehicles `/bus/vehicles`'s `vehicles`.
 * @param routes phldetours.fyi's `routes.json`: entries with `key`, `feed`,
 *   `route_id`, `short_name`, `color` and `text_color`.
 * @returns the vehicles in the same order, each with `route`:
 *   `{key, label, color, text_color}`, or null when the vehicle has no
 *   trip, its route isn't among the bus feed's routes, the route is
 *   listed twice, or its label or colours are missing or malformed (a
 *   grey capsule).
 */
export function joinVehicles(vehicles, routes) {
  const byRouteId = new Map();
  for (const entry of routes) {
    if (entry.feed !== "bus") continue;
    byRouteId.set(entry.route_id, byRouteId.has(entry.route_id) ? null : capsuleOf(entry));
  }
  return vehicles.map((v) => {
    const route = v.trip_id === null || v.route_id === null ? null : byRouteId.get(v.route_id) ?? null;
    return { ...v, route };
  });
}
