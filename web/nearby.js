/** The stops near the rider: which, in what order, and their keys. */

/** The most stops listed near the rider; one key letter each. */
export const NEARBY_COUNT = 8;
/** A stop this close, in metres, is near. */
export const NEAR_METRES = 400;
/** With no stop near, this many of the nearest are listed instead. */
export const FALLBACK_COUNT = 3;
/** Past this distance, in metres, a stop is not listed at all. */
export const FARTHEST_METRES = 3000;

const EARTH_METRES = 6_371_008.8;
const FEET_PER_METRE = 1 / 0.3048;
const radians = (degrees) => (degrees * Math.PI) / 180;

/** The great-circle distance in metres between two `[lon, lat]` points. */
export function metresBetween([lon1, lat1], [lon2, lat2]) {
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_METRES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The stops to list near the rider, nearest first.
 *
 * @param entries stopEntries()'s Map; stops with no position are skipped.
 * @param position the rider's `[lon, lat]`.
 * @returns `[{stop_id, key, metres}]`, `key` "A" onward: up to NEARBY_COUNT
 *   within NEAR_METRES; else up to FALLBACK_COUNT within FARTHEST_METRES;
 *   else empty. Equal distances are ordered by `stop_id`, so the keys don't
 *   change between identical fixes.
 */
export function nearbyStops(entries, position) {
  const all = [];
  for (const entry of entries.values()) {
    if (entry.position === null) continue;
    const metres = metresBetween(position, entry.position);
    if (metres <= FARTHEST_METRES) all.push({ stop_id: entry.stop_id, metres });
  }
  all.sort((a, b) => a.metres - b.metres || (a.stop_id < b.stop_id ? -1 : a.stop_id > b.stop_id ? 1 : 0));
  const near = all.filter((s) => s.metres <= NEAR_METRES);
  const listed = near.length > 0 ? near.slice(0, NEARBY_COUNT) : all.slice(0, FALLBACK_COUNT);
  return listed.map((s, i) => ({ stop_id: s.stop_id, key: String.fromCharCode(65 + i), metres: s.metres }));
}

/**
 * A distance in metres as the rider reads it, in feet.
 *
 * @returns "40 ft", rounded to 10 ft under 1,000 ft and to 50 ft from
 *   there; "0 ft" never shows, the least is "10 ft".
 */
export function feetLabel(metres) {
  const feet = metres * FEET_PER_METRE;
  const step = feet < 995 ? 10 : 50;
  const rounded = Math.max(10, Math.round(feet / step) * step);
  return `${rounded.toLocaleString("en-US")} ft`;
}
