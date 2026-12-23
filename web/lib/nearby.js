// The routes and stops near the rider: which, in what order, their keys, and the rider's mark (docs/design.md, "Near you").

import { listedOnce, routeBadge } from "./routes.js";
import { NO_LIVE_DATA, rowDisplay, stopRows } from "./stop.js";

/** A route with a stop this close, in metres, is near. */
export const NEAR_METRES = 400;
/** With no route near, this many of the nearest are listed instead. */
export const FALLBACK_COUNT = 3;
/** Past this distance, in metres, a route is not listed at all. */
export const FARTHEST_METRES = 3000;
/** A direction whose nearest stop is this many metres farther than its route's nearest isn't listed: the rider can't catch it from here. */
export const FAR_DIRECTION_METRES = 1000;

const EARTH_METRES = 6_371_008.8;
const FEET_PER_METRE = 1 / 0.3048;
const FEET_PER_MILE = 5280;
const radians = (degrees) => (degrees * Math.PI) / 180;

/** The great-circle distance in metres between two `[lon, lat]` points. */
export function metresBetween([lon1, lat1], [lon2, lat2]) {
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_METRES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The routes to list near the rider, by each route's nearest stop that
 * lists it, then those with no live data.
 *
 * @param entries stopEntries()'s Map; stops with no position are skipped.
 * @param position the rider's `[lon, lat]`.
 * @returns `[{key, metres}]`: every route with a stop within NEAR_METRES;
 *   else the nearest FALLBACK_COUNT within FARTHEST_METRES; else empty.
 *   A route with no live data keeps its place in the cut but is listed
 *   after the rest. Equal distances are ordered by key, so the order
 *   doesn't change between identical fixes.
 */
export function nearbyRoutes(entries, position) {
  const nearest = new Map();
  for (const entry of entries.values()) {
    if (entry.position === null) continue;
    const metres = metresBetween(position, entry.position);
    if (metres > FARTHEST_METRES) continue;
    for (const key of entry.routes) if (!(nearest.get(key) <= metres)) nearest.set(key, metres);
  }
  const all = [...nearest].map(([key, metres]) => ({ key, metres }));
  all.sort((a, b) => a.metres - b.metres || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const near = all.filter((r) => r.metres <= NEAR_METRES);
  const cut = near.length > 0 ? near : all.slice(0, FALLBACK_COUNT);
  return [...cut.filter((r) => !NO_LIVE_DATA.has(r.key)), ...cut.filter((r) => NO_LIVE_DATA.has(r.key))];
}

/**
 * The routes Near you lists: the saved ones in the order saved, however
 * far from the rider, then the rest of those near.
 *
 * @param listed nearbyRoutes()'s.
 * @param saved savedFrom()'s `routes`; one `routes.json` doesn't list once is left out.
 * @param routes phldetours.fyi's `routes.json`, or null until it is loaded: none is saved until then.
 * @returns `[{key}]`, each once.
 */
export function savedFirst(listed, saved, routes) {
  const known = new Set(listedOnce(routes ?? []).map((r) => r.key));
  return [...new Set([...saved.map((s) => s.id).filter((id) => known.has(id)), ...listed.map((r) => r.key)])].map((key) => ({ key }));
}

/**
 * A direction's stop nearest the rider, however far.
 *
 * @param stops a direction's `stops` (routeDirections), or null.
 * @param position the rider's `[lon, lat]`.
 * @returns `{stop_id, name, position, metres}`, or null when no stop has a
 *   position. Equal distances go to the lower `stop_id`.
 */
export function nearestStop(stops, position) {
  let nearest = null;
  for (const s of stops ?? []) {
    if (s.position === null) continue;
    const metres = metresBetween(position, s.position);
    if (nearest === null || metres < nearest.metres || (metres === nearest.metres && s.stop_id < nearest.stop_id)) {
      nearest = { stop_id: s.stop_id, name: s.name, position: s.position, metres };
    }
  }
  return nearest;
}

/**
 * Each of a route's directions with its stop nearest the rider, even past
 * NEAR_METRES, as a one-way pair or a loop's end can put it; but not one
 * more than FAR_DIRECTION_METRES farther than the route's nearest, such as
 * a route that passes the rider one way only.
 *
 * @param directions routeDirections()'s, or null or undefined while the
 *   route's file is missing.
 * @param position the rider's `[lon, lat]`.
 * @returns null without directions; else the directions in order, each
 *   with `stop` nearestStop()'s; a direction with none is kept.
 */
export function directionsNear(directions, position) {
  if (directions === null || directions === undefined) return null;
  const all = directions.map(({ stops, ...direction }) => ({ ...direction, stop: nearestStop(stops, position) }));
  const nearest = Math.min(...all.filter((d) => d.stop !== null).map((d) => d.stop.metres));
  return all.filter((d) => d.stop === null || d.stop.metres <= nearest + FAR_DIRECTION_METRES);
}

/**
 * The stops Near you's items read times at: each listed route's
 * directions' nearest, each once, as directionsNear() gives them.
 */
export function nearbyItemStops(listed, directions, position) {
  const stops = new Map();
  for (const { key } of listed) {
    for (const d of directionsNear(directions.get(key), position) ?? []) if (d.stop !== null && !stops.has(d.stop.stop_id)) stops.set(d.stop.stop_id, d.stop);
  }
  return [...stops.values()];
}

/** The stops the map frames around the rider: those within NEAR_METRES, else all, so a far direction doesn't pull the map out. */
export const framedStops = (stops) => (stops.some((s) => s.metres <= NEAR_METRES) ? stops.filter((s) => s.metres <= NEAR_METRES) : stops);

/**
 * Near you's route items, closed: each route's badge and a line per
 * direction.
 *
 * @param listed savedFirst()'s.
 * @param position the rider's `[lon, lat]`.
 * @param routes phldetours.fyi's `routes.json`.
 * @param directions a Map from route key to routeDirections()'s, or null
 *   when that route's file can't be read; a key not in it is loading.
 * @param detours a Map from route key to its file's `detours`.
 * @param arrivals `/bus/arrivals`'s `arrivals` at nearbyItemStops().
 * @param timesKnown whether those arrivals have come, as rowDisplay() takes it.
 * @param timetables and `feed` as stopRows() takes them, for the opened
 *   route alone: the rest have the feed's times only.
 * @param positioned the `vehicle_id`s with a position on the map.
 * @param {Date} now
 * @returns `[{key, badge, long_name, state, lines}]` in `listed`'s order:
 *   `long_name` as routes.json gives it, or null when missing or blank;
 *   `state` "loading", "failed" or "ready"; `lines` (empty unless ready)
 *   as `[{direction_id, name, destination, compass, stop_id, stop_name,
 *   distance, display, closed}]`, `name`, `destination` and `compass` as
 *   routeDirections() gives them, `display` rowDisplay()'s at that
 *   direction's nearest stop and `closed` whether a closure is near it. A route routes.json
 *   doesn't list once is left out; a direction with no placed stop is
 *   left off.
 */
export function nearbyItems({ listed, position, routes, directions, detours, arrivals, timesKnown, timetables, feed, positioned, now }) {
  const entries = new Map(listedOnce(routes).map((r) => [r.key, r]));
  return listed.flatMap(({ key }) => {
    const entry = entries.get(key);
    const badge = entry === undefined ? null : routeBadge(entry);
    if (!badge) return [];
    const longName = typeof entry.long_name === "string" && entry.long_name.trim() !== "" ? entry.long_name.trim() : null;
    if (!directions.has(key)) return [{ key, badge, long_name: longName, state: "loading", lines: [] }];
    const near = directionsNear(directions.get(key), position);
    if (near === null) return [{ key, badge, long_name: longName, state: "failed", lines: [] }];
    const lines = near.filter((d) => d.stop !== null).map((d) => {
      const rows = stopRows({ stopId: d.stop.stop_id, position: d.stop.position, keys: [key], routes, directions, detours, arrivals, timetables, feed, positioned, now });
      const row = rows.find((r) => r.direction_id === d.direction_id) ?? null;
      return {
        direction_id: d.direction_id,
        name: d.name,
        destination: d.destination,
        compass: d.compass,
        stop_id: d.stop.stop_id,
        stop_name: d.stop.name,
        distance: distanceLabel(d.stop.metres),
        display: row === null ? null : rowDisplay(row, now.getTime() / 1000, timesKnown),
        closed: row !== null && row.closures.length > 0,
      };
    });
    return [{ key, badge, long_name: longName, state: "ready", lines }];
  });
}

/** The vertices of the accuracy disc's outline. */
const DISC_STEPS = 48;

/** The point `metres` from `[lon, lat]` along `bearing` radians from north. */
function offset([lon, lat], metres, bearing) {
  const d = metres / EARTH_METRES;
  const lat1 = radians(lat);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(bearing));
  const lon2 = radians(lon) + Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return [(lon2 * 180) / Math.PI, (lat2 * 180) / Math.PI];
}

/**
 * The rider's mark as a FeatureCollection: the accuracy disc, then the
 * point.
 *
 * @param position the rider's `[lon, lat]`, or null for an empty collection.
 * @param accuracy the fix's accuracy radius in metres; no disc when it
 *   isn't a positive number.
 * @returns a Polygon with `part: "accuracy"` (DISC_STEPS vertices, closed)
 *   and a Point with `part: "rider"`.
 */
export function riderCollection(position, accuracy) {
  if (position === null) return { type: "FeatureCollection", features: [] };
  const features = [];
  if (Number.isFinite(accuracy) && accuracy > 0) {
    const ring = Array.from({ length: DISC_STEPS }, (_, i) => offset(position, accuracy, (2 * Math.PI * i) / DISC_STEPS));
    ring.push(ring[0]);
    features.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: { part: "accuracy" } });
  }
  features.push({ type: "Feature", geometry: { type: "Point", coordinates: position }, properties: { part: "rider" } });
  return { type: "FeatureCollection", features };
}

/** The most badges a stop's plate holds before "+N". */
export const PLATE_BADGES = 3;

const SEP = "|";
const HEX = /^#[0-9A-Fa-f]{6}$/;

/**
 * The image id of a stop's plate: the map's colours, the side its leader
 * runs to and its reach (PLATE_LEADER or PLATE_LEADER_LONG), the badges,
 * and how many more.
 */
export function plateId(t, side, reach, badges, more) {
  return ["plate", t.stopFill, t.stopStroke, t.ink, t.sheet, side, String(reach), String(more), ...badges.map((b) => `${b.label}~${b.color}~${b.text_color}`)].join(SEP);
}

/**
 * Read a plate's image id back.
 *
 * @returns `{kind: "plate", fill, stroke, leader, plate, side, reach, more,
 *   badges: [{label, color, text_color}]}`, or null for any other id, an
 *   unknown side or reach, or a badge whose colours aren't both `#rrggbb`.
 */
export function parsePlateId(id) {
  const [kind, fill, stroke, leader, plate, side, reach, more, ...parts] = id.split(SEP);
  if (kind !== "plate" || !["ne", "nw", "se", "sw"].includes(side) || !PLATE_REACHES.includes(Number(reach)) || !/^\d+$/.test(more ?? "") || parts.length === 0) return null;
  const badges = parts.map((p) => {
    const [label, color, text_color, ...rest] = p.split("~");
    return rest.length === 0 && label !== "" && HEX.test(color) && HEX.test(text_color) ? { label, color, text_color } : null;
  });
  if (badges.includes(null)) return null;
  return { kind, fill, stroke, leader, plate, side, reach: Number(reach), more: Number(more), badges };
}

/** The side a stop's leader runs to: away from the rider, so plates spread out from the rider's mark. */
export const plateSide = ([lon, lat], [riderLon, riderLat]) => `${lat >= riderLat ? "n" : "s"}${lon >= riderLon ? "e" : "w"}`;

/**
 * A stop's plate, in CSS pixels: the leader's run on each axis (the long
 * one for a plate no short leader keeps clear), and the plate around its
 * badges.
 */
export const PLATE_LEADER = 20;
// Longer than PLATE_LEADER by more than a plate's height, so a long plate clears a short one from the same spot.
export const PLATE_LEADER_LONG = 48;
const PLATE_REACHES = [PLATE_LEADER, PLATE_LEADER_LONG];
export const PLATE_BADGE_HEIGHT = 18;
const PLATE_BADGE_MIN = 22;
export const PLATE_PAD = 3;
export const PLATE_GAP = 3;

/**
 * A plate's size, as draw.js paints it.
 *
 * @param labels the badges' labels.
 * @param more how many routes "+N" counts, 0 for none.
 * @param measure the width in CSS pixels of a text in the badges' font.
 * @returns `{widths, moreWidth, w, h}`: each badge's width, the "+N"'s
 *   (0 without), and the plate's.
 */
export function plateSize(labels, more, measure) {
  const widths = labels.map((label) => Math.max(PLATE_BADGE_MIN, measure(label) + 10));
  const moreWidth = more > 0 ? measure(`+${more}`) + 7 : 0;
  const w = 2 * PLATE_PAD + widths.reduce((sum, bw) => sum + bw, 0) + PLATE_GAP * (widths.length - 1) + moreWidth;
  return { widths, moreWidth, w, h: PLATE_BADGE_HEIGHT + 2 * PLATE_PAD };
}

/** The screen box of a plate of size `{w, h}` on a leader of `reach` from `point` to `side`, y down: `{x0, y0, x1, y1}`. */
export function plateBox({ x, y }, side, reach, { w, h }) {
  const lx = side.endsWith("e") ? x + reach : x - reach;
  const ly = side.startsWith("n") ? y - reach : y + reach;
  const x0 = side.endsWith("e") ? lx : lx - w;
  const y0 = side.startsWith("n") ? ly - h : ly;
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

const overlap = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** The room the rider's mark keeps clear of plates, in CSS pixels from its centre. */
const RIDER_CLEAR = 12;

/**
 * Sides for the plates that keep them off each other and the rider's mark
 * on the screen, where a busy corner's stops would pile their plates up.
 *
 * Plates are placed in the order given, each on the first side that
 * overlaps nothing placed: away from the rider, then turned east-west,
 * then north-south, then opposite, each on the short leader and then the
 * same four on the long one; with none clear, the one that overlaps
 * least, the first tried on a tie.
 *
 * @param plates `[{stop_id, point, size}]`, the first placed first:
 *   `point` the stop on the screen (`{x, y}`, y down), `size` plateSize()'s.
 * @param rider the rider on the screen.
 * @returns a Map from `stop_id` to `{side, reach}`.
 */
export function spreadPlates(plates, rider) {
  const placed = [{ x0: rider.x - RIDER_CLEAR, y0: rider.y - RIDER_CLEAR, x1: rider.x + RIDER_CLEAR, y1: rider.y + RIDER_CLEAR }];
  const sides = new Map();
  for (const { stop_id, point, size } of plates) {
    const ns = point.y <= rider.y ? "n" : "s";
    const ew = point.x >= rider.x ? "e" : "w";
    const flip = { n: "s", s: "n", e: "w", w: "e" };
    const order = [ns + ew, ns + flip[ew], flip[ns] + ew, flip[ns] + flip[ew]];
    const scored = PLATE_REACHES.flatMap((reach) =>
      order.map((side) => {
        const box = plateBox(point, side, reach, size);
        return { side, reach, box, covered: placed.reduce((sum, other) => sum + overlap(box, other), 0) };
      }),
    );
    const best = scored.find((s) => s.covered === 0) ?? scored.reduce((a, b) => (b.covered < a.covered ? b : a));
    sides.set(stop_id, { side: best.side, reach: best.reach });
    placed.push(best.box);
  }
  return sides;
}

/**
 * The listed stops' plates as a FeatureCollection: one per stop, holding
 * the badges of the listed routes whose direction's nearest stop it is.
 *
 * @param items nearbyItems()'s.
 * @param stops nearbyItemStops()'s.
 * @param position the rider's `[lon, lat]`.
 * @param open the key of the opened route, or null: its stops' plates
 *   hold its badge alone, and the rest are faded.
 * @param sides spreadPlates()'s Map from `stop_id` to `{side, reach}`, or
 *   null; a stop not in it takes plateSide()'s on the short leader.
 * @returns Points with `stop_id`, `image` (plateId()'s), `side`, `faded`
 *   and `order` (higher for the opened route's stops, then for nearer
 *   stops, so they draw on top). A stop
 *   whose routes have no colours to draw is left off.
 */
export function nearbyPlates(t, items, stops, position, open, sides = null) {
  const byStop = new Map();
  for (const item of items) {
    for (const line of item.lines) {
      const list = byStop.get(line.stop_id) ?? [];
      if (!list.includes(item)) list.push(item);
      byStop.set(line.stop_id, list);
    }
  }
  const features = [];
  const nearestFirst = [...stops].sort((a, b) => a.metres - b.metres || (a.stop_id < b.stop_id ? -1 : a.stop_id > b.stop_id ? 1 : 0));
  nearestFirst.forEach((stop, i) => {
    const serving = (byStop.get(stop.stop_id) ?? []).filter((item) => item.badge.color !== null);
    if (serving.length === 0) return;
    const opened = open !== null && serving.some((item) => item.key === open);
    const shown = opened ? serving.filter((item) => item.key === open) : serving;
    const { side, reach } = sides?.get(stop.stop_id) ?? { side: plateSide(stop.position, position), reach: PLATE_LEADER };
    const badges = shown.slice(0, PLATE_BADGES).map((item) => item.badge);
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: stop.position },
      properties: { stop_id: stop.stop_id, image: plateId(t, side, reach, badges, shown.length - badges.length), side, faded: open !== null && !opened, order: stops.length - i + (opened ? stops.length : 0) },
    });
  });
  return { type: "FeatureCollection", features };
}

/**
 * How the map frames the rider and the listed stops.
 *
 * @param position the rider's `[lon, lat]`.
 * @param listed nearbyStops()'s.
 * @returns `{center, zoom}` at `streetZoom` when none is listed; else
 *   `{bounds: [[west, south], [east, north]], maxZoom}`.
 */
export function nearbyFrame(position, listed, { streetZoom, maxZoom }) {
  if (listed.length === 0) return { center: position, zoom: streetZoom };
  const lons = [position[0], ...listed.map((s) => s.position[0])];
  const lats = [position[1], ...listed.map((s) => s.position[1])];
  return {
    bounds: [
      [Math.min(...lons), Math.min(...lats)],
      [Math.max(...lons), Math.max(...lats)],
    ],
    maxZoom,
  };
}

export const RIDER_SOURCE = "rider";
export const NEARBY_PLATES_SOURCE = "nearby-plates";
export const NEARBY_PLATES_LAYER = "nearby-plates";
export const RIDER_LAYER = "rider";

/**
 * Whether every point is inside the map's clear area, so an opened item's
 * stops need no move to be seen.
 *
 * @param points `[{x, y}]` on the screen, in CSS pixels from the map's top left.
 * @param size the map's `{width, height}`.
 * @param padding `{top, right, bottom, left}`: what covers the map's edges.
 */
export function allInView(points, size, padding) {
  return points.every(
    ({ x, y }) => x >= padding.left && x <= size.width - padding.right && y >= padding.top && y <= size.height - padding.bottom,
  );
}

/** How near, in CSS pixels, the rider must be to the map's centre for the locate button to show the map centred there. */
export const CENTRED_PIXELS = 4;

/**
 * Whether the map is centred on the rider: the rider's point on the screen
 * is within CENTRED_PIXELS of the camera's centre.
 *
 * @param rider the rider on the screen, `{x, y}` in CSS pixels, or null
 *   with no fix.
 * @param centre the camera's centre on the screen, `{x, y}`.
 */
export function centredOn(rider, centre) {
  return rider !== null && Math.hypot(rider.x - centre.x, rider.y - centre.y) <= CENTRED_PIXELS;
}

/** The rider's ring, in CSS pixels: its centre's radius, the ring's width, and the casing past it. */
export const RIDER_RADIUS = 6;
export const RIDER_RING = 3;
export const RIDER_CASING = 1.5;

/**
 * The layers of the rider's mark (riderCollection()'s): the accuracy disc,
 * then an ink ring around a sheet-coloured centre, cased in the land's
 * colour so it stands off the streets.
 */
export function riderLayers(t) {
  const rider = ["==", ["get", "part"], "rider"];
  return [
    { id: "rider-accuracy", type: "fill", source: RIDER_SOURCE, filter: ["==", ["get", "part"], "accuracy"], paint: { "fill-color": t.youHalo } },
    {
      id: "rider-casing",
      type: "circle",
      source: RIDER_SOURCE,
      filter: rider,
      paint: { "circle-radius": RIDER_RADIUS + RIDER_RING + RIDER_CASING, "circle-color": t.halo, "circle-pitch-alignment": "map" },
    },
    {
      id: RIDER_LAYER,
      type: "circle",
      source: RIDER_SOURCE,
      filter: rider,
      paint: {
        "circle-radius": RIDER_RADIUS,
        "circle-color": t.sheet,
        "circle-stroke-width": RIDER_RING,
        "circle-stroke-color": t.ink,
        "circle-pitch-alignment": "map",
      },
    },
  ];
}

/**
 * The room a frame keeps on every side of a listed stop, in CSS pixels, so
 * its plate shows whichever side its leader runs to: a plate of one badge
 * whole, a wider one mostly.
 */
export const PLATE_ROOM = 64;

/** How far past the stop's centre a plate's image reaches on the stop's side, in CSS pixels: room for its square. */
export const PLATE_MARGIN = 6;

/** Each side's image anchor: the image's corner at the stop. */
const PLATE_ANCHORS = { ne: "bottom-left", nw: "bottom-right", se: "top-left", sw: "top-right" };

/**
 * The layer of the listed stops' plates (nearbyPlates()'s), at every
 * zoom, never hidden by a name, nearer stops on top. Each image is
 * anchored at its corner on the stop and nudged by PLATE_MARGIN so the
 * stop's square sits on the stop; a tap on the map finds a plate by its
 * image's box.
 */
export function nearbyPlateLayers() {
  const m = PLATE_MARGIN;
  const offsets = { ne: [-m, m], nw: [m, m], se: [-m, -m], sw: [m, -m] };
  const bySide = (values) => ["match", ["get", "side"], ...Object.entries(values).flat(), values.ne];
  return [
    {
      id: NEARBY_PLATES_LAYER,
      type: "symbol",
      source: NEARBY_PLATES_SOURCE,
      layout: {
        "icon-image": ["get", "image"],
        "icon-anchor": bySide(PLATE_ANCHORS),
        "icon-offset": bySide(Object.fromEntries(Object.entries(offsets).map(([side, xy]) => [side, ["literal", xy]]))),
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
        "symbol-sort-key": ["get", "order"],
      },
      paint: { "icon-opacity": ["case", ["get", "faded"], 0.35, 1] },
    },
  ];
}


/**
 * A distance in metres as the rider reads it.
 *
 * @returns "40 ft", rounded to 10 ft, under 1,000 ft ("0 ft" never shows,
 *   the least is "10 ft"); from there "0.2 mi", to a tenth of a mile.
 */
export function distanceLabel(metres) {
  const feet = metres * FEET_PER_METRE;
  if (feet >= 995) return `${(feet / FEET_PER_MILE).toFixed(1)} mi`;
  return `${Math.max(10, Math.round(feet / 10) * 10)} ft`;
}
