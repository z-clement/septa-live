// A detour's or closed stop's mark opened from the map: every one at its
// place, by route (docs/design.md, "A detour's place").

import { labelOrder } from "./detourlist.js";
import { markPlaces, pathCollection } from "./detours.js";
import { routeGroups } from "./routes.js";
import { STREET_ZOOM } from "./stopmap.js";

/** The address's query parameter for the open mark: markPlaces()'s `id`. */
const PARAM = "detour";

/** The mark a `location.search` names, or null. */
export function detourParam(search) {
  const id = new URLSearchParams(search).get(PARAM)?.trim() ?? "";
  return id === "" ? null : id;
}

/** A `location.search` with the mark set to `id`, or removed for null; other parameters stay. */
export function withDetour(search, id) {
  const params = new URLSearchParams(search);
  if (id === null) params.delete(PARAM);
  else params.set(PARAM, id);
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

/**
 * The place of the mark `id`: every mark there, of either kind.
 *
 * @param starts `starts.geojson`'s features.
 * @param {Date} now
 * @returns `{mark, marks}`, the mark itself and all of markPlaces()'s at its
 *   place; or null when no mark in effect has that `id`.
 */
export function detourPlace(starts, id, now) {
  const marks = markPlaces(starts, now, false).find((place) => place.some((m) => m.id === id));
  return marks === undefined ? null : { mark: marks.find((m) => m.id === id), marks };
}

/**
 * The routes with a mark at a place, in number order.
 *
 * @param marks detourPlace()'s.
 * @param routes `routes.json`'s list.
 * @returns `[{key, badge, sourceKeys}]`: `badge` routeBadge()'s, and the
 *   `source_key`s of its marks there. A route the list leaves out is left
 *   out, as it has no badge.
 */
export function placeRoutes(marks, routes) {
  return routeGroups(routes)
    .flatMap((group) => group.routes)
    .map((badge) => ({ key: badge.key, badge, sourceKeys: marks.filter((m) => m.key === badge.key).map((m) => m.source_key) }))
    .filter((row) => row.sourceKeys.length > 0)
    .sort((a, b) => labelOrder(a.badge.label, b.badge.label));
}

/** What happens at a place, in how many routes: "2 routes detour from here · Stop closed on 1 route". */
export function placeFacts(marks, rows) {
  const count = (kind) => rows.filter((row) => marks.some((m) => m.kind === kind && m.key === row.key)).length;
  const routes = (n) => `${n} ${n === 1 ? "route" : "routes"}`;
  const [detours, closures] = [count("detour"), count("stop_closure")];
  const facts = [];
  if (detours > 0) facts.push(`${routes(detours)} ${detours === 1 ? "detours" : "detour"} from here`);
  if (closures > 0) facts.push(`Stop closed on ${routes(closures)}`);
  return facts.join(" · ");
}

/** SEPTA's name for where the detour or closed stop `sourceKey` starts, from its route's file's `detours`; or null. */
export function detourPlaceName(detours, sourceKey) {
  const name = Array.isArray(detours) ? detours.find((d) => d?.source_key === sourceKey)?.location_start : null;
  return typeof name === "string" && name.trim() !== "" ? name.trim() : null;
}

/** The `source_key`s of a place's marks, for pathCollection(). */
export const sourceKeys = (marks) => new Set(marks.map((m) => m.source_key).filter((key) => key !== null));

/**
 * The map's frame for a place: its mark, and the whole of the detours'
 * paths the map draws from there.
 *
 * @param paths `paths.geojson`'s features.
 * @param {Date} now
 * @returns `{center, zoom}` when it draws none, else `{bounds: [[west,
 *   south], [east, north]], maxZoom}`, as moveToFrame() takes them.
 */
export function detourFrame({ mark, marks }, paths, now) {
  const along = pathCollection(paths, now, sourceKeys(marks))
    .features.filter((f) => f.properties.open)
    .flatMap((f) => f.geometry.coordinates);
  if (along.length === 0) return { center: mark.point, zoom: STREET_ZOOM };
  const points = [mark.point, ...along];
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return {
    bounds: [
      [Math.min(...lons), Math.min(...lats)],
      [Math.max(...lons), Math.max(...lats)],
    ],
    maxZoom: STREET_ZOOM,
  };
}
