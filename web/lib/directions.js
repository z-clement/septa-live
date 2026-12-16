// A route's directions and their stops, from its `routes/<key>.json` (docs/design.md, "A route's view").

/** SEPTA's position codes: far side, near side, and their midblock forms (MBN is a typo SEPTA's data holds). */
const CODE = /(\s*-\s*|\s+)(MBFS|MBNS|MBN|FS|NS)(?=\s|$)/g;

/**
 * A stop's name for riders: SEPTA's position codes left out, since riders
 * don't know them, and "(midblock)" added for a midblock code, since two
 * stops at one corner, one midblock, would otherwise share a name. Other
 * suffixes ("- 1", "- Rt 5") stay: they tell stops apart.
 *
 * @returns the name, or null when it is missing or empty.
 */
export function stopName(raw) {
  if (typeof raw !== "string") return null;
  let midblock = false;
  const name = raw
    .replace(CODE, (match, separator, code, offset, whole) => {
      if (code.startsWith("MB")) midblock = true;
      // "X - FS - Bristol Station" keeps a dash between what remains.
      const more = whole.slice(offset + match.length).trim() !== "";
      return separator.includes("-") && more ? " - " : "";
    })
    .replace(/\s+-\s+-\s+/g, " - ")
    .replace(/\s+/g, " ")
    .trim();
  if (name === "") return null;
  return midblock ? `${name} (midblock)` : name;
}

const text = (value) => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

/** `[lon, lat]` of a stop or vehicle when both are numbers in range, else null. */
export function positionOf({ lon, lat }) {
  const inRange = Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90;
  return inRange ? [lon, lat] : null;
}

/** A stop's id, name and position for the diagram, or null when it has no id to be joined on. */
function stopOf(stop) {
  const id = text(stop?.stop_id);
  return id === null ? null : { stop_id: id, name: stopName(stop.name), position: positionOf(stop) };
}

/** The compass directions whose names say which way a direction runs. */
const COMPASS = new Map([
  ["Northbound", "north"],
  ["Southbound", "south"],
  ["Eastbound", "east"],
  ["Westbound", "west"],
]);

/**
 * The direction to list: the one `id` names, or a route's only direction
 * when `id` is null, since there is nothing to pick from.
 *
 * @param directions routeDirections()'s.
 * @param id the address's `direction_id`, or null.
 * @returns the direction, or null when the rider picks one: no `id` and
 *   several directions, or an `id` the route doesn't list.
 */
export function directionOnView(directions, id) {
  if (id !== null) return directions.find((d) => d.direction_id === id) ?? null;
  return directions.length === 1 ? directions[0] : null;
}

/**
 * The route's directions, in the file's order.
 *
 * @param detail a checked `routes/<key>.json`.
 * @returns `[{direction_id, name, destination, compass, stops}]`: `name` and
 *   `destination` null when missing; `compass` ("north", "south", "east",
 *   "west") only when `name` is one of SEPTA's four compass names, else
 *   null; `stops` in order as `{stop_id, name, position}`, `[]` when no
 *   trip serves the direction, null when the list can't be read. A stop
 *   without an id is left off; `position` is `[lon, lat]`, or null when
 *   either is missing or out of range. A direction whose `direction_id` isn't an integer, or is
 *   listed twice, is left off: it couldn't be told apart.
 */
export function routeDirections(detail) {
  const listed = Array.isArray(detail.directions) ? detail.directions : [];
  const ids = listed.map((d) => d?.direction_id);
  const once = (id) => Number.isInteger(id) && ids.indexOf(id) === ids.lastIndexOf(id);
  return listed
    .filter((d) => once(d?.direction_id))
    .map((d) => {
      const name = text(d.name);
      return {
        direction_id: d.direction_id,
        name,
        destination: text(d.destination),
        compass: COMPASS.get(name) ?? null,
        stops: Array.isArray(d.stops) ? d.stops.map(stopOf).filter((s) => s !== null) : null,
      };
    });
}
