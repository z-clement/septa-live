// Vehicles as level capsules with a nose on the rim (docs/design.md, "A vehicle is a capsule").

import { fade } from "./network.js";
import { OTHER_DIRECTION_ALPHA } from "./route.js";
import { ageLabel } from "./times.js";

/** The capsule's height, and the font and padding of its number, in CSS pixels. */
export const CAPSULE_HEIGHT = 17;
export const CAPSULE_FONT = '700 12px "Barlow Condensed", system-ui, sans-serif';
const MIN_WIDTH = 30;
const PADDING = 16;
/** How far the nose's base sits inside the rim, and its tip outside it. */
export const NOSE_BACK = 3;
export const NOSE_TIP = 6;

/** The capsule's width for a number `textWidth` pixels wide, whole pixels. */
export function capsuleWidth(textWidth) {
  return Math.max(MIN_WIDTH, Math.ceil(textWidth + PADDING));
}

/**
 * How far the rim of a level capsule `w` by `h` is from its centre along
 * a compass bearing (0 is north, up the screen), to the nearest half pixel.
 */
export function rimDistance(w, h, bearing) {
  const radius = h / 2;
  const straight = Math.max(0, w / 2 - radius);
  const rad = (bearing * Math.PI) / 180;
  const across = Math.abs(Math.sin(rad));
  const along = Math.abs(Math.cos(rad));
  let distance;
  if (radius * across <= straight * along) {
    distance = radius / along;
  } else {
    // The ray leaves through an end: the circle of `radius` around (straight, 0).
    const dot = straight * across;
    distance = dot + Math.sqrt(dot * dot - straight * straight + radius * radius);
  }
  return Math.round(distance * 2) / 2;
}

const SEP = "|";
const encode = (kind, parts) => [kind, ...parts.map((p) => encodeURIComponent(p))].join(SEP);

/** The image id of a capsule: its number ("" for none), fill, ink and edge colours. */
export const capsuleId = ({ label, fill, ink, edge }) => encode("capsule", [label, fill, ink, edge]);

/**
 * The image id of a hollow capsule, for an old position: its number, its
 * fill (the page's colour), its ink (the number and dashed rim) and edge.
 */
export const hollowId = ({ label, fill, ink, edge }) => encode("hollow", [label, fill, ink, edge]);

/** The image id of a nose: its fill and edge colours, its distance from the centre, and its size against a capsule's (1 unless given). */
export const noseId = ({ fill, edge, distance, scale = 1 }) => encode("nose", scale === 1 ? [fill, edge, distance] : [fill, edge, distance, scale]);

/**
 * The image id of the followed vehicle's mark: its capsule ("capsule" or
 * "hollow", as `inner`) at LEAD_SCALE, inside a ring of `ring` on a disc
 * of `disc`.
 */
export const ringedId = ({ inner, label, fill, ink, edge, ring, disc }) => encode("ringed", [inner, label, fill, ink, edge, ring, disc]);

/** The followed vehicle's look, for `paint` and `ringedId`: its capsule's look (capsuleSpec()'s) inside a ring of `ring` on `disc`. */
export const ringedSpec = ({ kind, label, fill, ink, edge }, ring, disc) => ({ kind: "ringed", inner: kind, label, fill, ink, edge, ring, disc });

/** The image id of a dot for a vehicle drawn back: its fill, the rim inside its edge, and its edge. */
export const dotId = ({ fill, rim, edge }) => encode("dot", [fill, rim, edge]);

/** The followed vehicle's capsule is this much larger than the others. */
export const LEAD_SCALE = 1.3;
/** From the larger capsule's outline to the ring's centre line, and the ring's width, in CSS pixels. */
export const RING_OFFSET = 4.5;
export const RING_WIDTH = 2.4;
/** How far the disc under the ring reaches past it. */
export const RING_DISC = 2;
export const DOT_RADIUS = 4.5;
/** A dot's nose against a capsule's, so it doesn't outweigh the dot. */
export const DOT_NOSE_SCALE = 0.6;

/** The followed vehicle's ring, as the width and height of its centre line, for a capsule `capsuleW` wide. */
export function leadRing(capsuleW) {
  return { w: capsuleW * LEAD_SCALE + 2 * RING_OFFSET, h: CAPSULE_HEIGHT * LEAD_SCALE + 2 * RING_OFFSET };
}

/** The width of a capsule's or dot's edge, in CSS pixels. */
export const EDGE_WIDTH = 2;

/** How long the followed vehicle takes over the map as following starts or stops. */
export const TAKEOVER_MS = 250;

const CAPSULE_IMAGE_H = CAPSULE_HEIGHT + EDGE_WIDTH;
const RINGED_IMAGE_H = leadRing(0).h + RING_WIDTH + 2 * RING_DISC;
const DOT_IMAGE_H = 2 * (DOT_RADIUS + EDGE_WIDTH);

/**
 * The vehicle layers' `icon-size` while following starts or stops: each
 * mark grows or shrinks from the height of the one it replaces, easing out.
 *
 * @param elapsed milliseconds since it started.
 * @param opening true as following starts, false as it stops.
 * @param id the `vehicle_id` followed, or just no longer followed.
 * @returns an expression on `vehicle_id`, or 1 once TAKEOVER_MS is past.
 */
export function takeoverSize(elapsed, opening, id) {
  if (!(elapsed < TAKEOVER_MS)) return 1;
  const eased = 1 - (1 - Math.max(0, elapsed) / TAKEOVER_MS) ** 3;
  const from = (start) => start + (1 - start) * eased;
  const lead = opening ? CAPSULE_IMAGE_H / RINGED_IMAGE_H : RINGED_IMAGE_H / CAPSULE_IMAGE_H;
  const others = opening ? CAPSULE_IMAGE_H / DOT_IMAGE_H : DOT_IMAGE_H / CAPSULE_IMAGE_H;
  return ["case", ["==", ["get", "vehicle_id"], id], from(lead), from(others)];
}

/**
 * Read an image id back.
 *
 * @returns `{kind: "capsule" or "hollow", label, fill, ink, edge}`,
 *   `{kind: "ringed", inner, label, fill, ink, edge, ring, disc}`,
 *   `{kind: "dot", fill, rim, edge}`, `{kind: "nose", fill, edge,
 *   distance, scale}`, or null for any other id.
 */
export function parseImageId(id) {
  const [kind, ...raw] = id.split(SEP);
  let parts;
  try {
    parts = raw.map((p) => decodeURIComponent(p));
  } catch {
    return null;
  }
  if ((kind === "capsule" || kind === "hollow") && parts.length === 4) {
    const [label, fill, ink, edge] = parts;
    return { kind, label, fill, ink, edge };
  }
  if (kind === "ringed" && parts.length === 7 && (parts[0] === "capsule" || parts[0] === "hollow")) {
    const [inner, label, fill, ink, edge, ring, disc] = parts;
    return { kind, inner, label, fill, ink, edge, ring, disc };
  }
  if (kind === "dot" && parts.length === 3) {
    const [fill, rim, edge] = parts;
    return { kind, fill, rim, edge };
  }
  if (kind === "nose" && (parts.length === 3 || parts.length === 4)) {
    const distance = Number(parts[2]);
    const scale = parts.length === 4 ? Number(parts[3]) : 1;
    if (!Number.isFinite(distance) || distance <= 0 || !Number.isFinite(scale) || scale <= 0) return null;
    return { kind, fill: parts[0], edge: parts[1], distance, scale };
  }
  return null;
}

/** A position this many seconds old or more is drawn hollow: the feed may have lost the vehicle. */
export const OLD_POSITION_S = 120;

/** Whether a position taken at `timestamp` is old at `now` (both POSIX seconds); an unknown time is old. */
export function isOld(timestamp, now) {
  return !Number.isFinite(timestamp) || now - timestamp >= OLD_POSITION_S;
}

/**
 * The vehicles feed's age, for the map's chip.
 *
 * @param timestamp the feed's `feed_timestamp`, POSIX seconds, or null.
 * @param now POSIX seconds.
 * @returns `{label, stale}`: ageLabel()'s text, and `stale` once the feed
 *   is old by isOld()'s rule, when every position in it is drawn hollow;
 *   or null when the feed gives no time.
 */
export function feedAge(timestamp, now) {
  const label = ageLabel(timestamp, now);
  return label === null ? null : { label, stale: isOld(timestamp, now) };
}

/**
 * How strongly a position is drawn as it ages, `[seconds old, alpha]`, the
 * last step that has been reached applying: nearly every position is a few
 * seconds old, so one 30 s old already says the vehicle has stopped
 * reporting. In steps rather than smoothly, since each colour is an image.
 */
const AGING = [
  [30, 0.85],
  [60, 0.7],
  [90, 0.55],
];

/**
 * The alpha a position taken at `timestamp` is drawn at, at `now` (both
 * POSIX seconds): 1 while fresh, less with each step of AGING. An old
 * position (isOld) is drawn hollow instead, so this doesn't apply to it.
 */
export function agingAlpha(timestamp, now) {
  if (!Number.isFinite(timestamp)) return 1;
  return AGING.findLast(([seconds]) => now - timestamp >= seconds)?.[1] ?? 1;
}

/**
 * What a vehicle's capsule looks like, for `paint`.
 *
 * @param vehicle one of `joinVehicles`'s, or keptVehicle()'s.
 * @param page the colour around the capsule: a hollow capsule's fill.
 * @param edge the colour of the capsule's casing.
 * @param now POSIX seconds, to tell an old position.
 * @returns `{kind, label, fill, ink, edge}`: kind "hollow" when the
 *   position is old or the vehicle is `gone` from the feed, else
 *   "capsule", its colours faded over the land as the position ages
 *   (agingAlpha); grey with no number for a vehicle without a route.
 */
export function capsuleSpec(vehicle, t, { page, edge }, now) {
  const label = vehicle.route?.label ?? "";
  const fill = vehicle.route?.color ?? t.noTrip;
  const ink = vehicle.route?.text_color ?? t.noTrip;
  if (vehicle.gone === true || isOld(vehicle.timestamp, now)) return { kind: "hollow", label, fill: page, ink: fill, edge };
  const alpha = agingAlpha(vehicle.timestamp, now);
  if (alpha === 1) return { kind: "capsule", label, fill, ink, edge };
  const aged = (color) => fade(color, alpha, t.land);
  return { kind: "capsule", label, fill: aged(fill), ink: aged(ink), edge: aged(edge) };
}

/** A capsule's look with every colour faded over the land: opaque, so the line under it doesn't show through. */
function paler(spec, t) {
  const pale = (color) => fade(color, OTHER_DIRECTION_ALPHA, t.land);
  return { ...spec, fill: pale(spec.fill), ink: pale(spec.ink), edge: pale(spec.edge) };
}

/**
 * The vehicles as a GeoJSON FeatureCollection for the capsule layers.
 *
 * @param vehicles the output of `joinVehicles`.
 * @param measure the width in pixels of a number set in CAPSULE_FONT.
 * @param now the time in POSIX seconds, to tell old positions.
 * @param directionId the `direction_id` on view, or null for none: a
 *   vehicle known to run the other way is drawn paler, its colours faded
 *   over the land (OTHER_DIRECTION_ALPHA); one whose direction is unknown
 *   is not.
 * @param lead the `vehicle_id` that leads, or null for none: it is drawn
 *   at LEAD_SCALE inside an ink ring, and every other vehicle is a dot in
 *   its colour (hollow when its position is old), whatever its direction.
 * @returns one Point per vehicle with a position, with properties
 *   `vehicle_id`, `capsule` (its image id: hollow when the position is
 *   old), `paler: true` when it is drawn back (paler or a dot), and, when
 *   the feed gives a bearing and the position isn't old, `nose` (its image
 *   id: smaller on a dot) and `rotate` (degrees clockwise from east, the
 *   way the nose image points). A vehicle without a position is left off.
 */
export function vehicleCollection(vehicles, t, measure, now, directionId = null, lead = null) {
  const features = [];
  // In dark mode the sheet is darker than the land, so a hollow capsule takes the land's colour.
  const page = t.dark ? t.land : t.sheet;
  for (const v of vehicles) {
    if (!Number.isFinite(v.lon) || !Number.isFinite(v.lat)) continue;
    const full = capsuleSpec(v, t, { page, edge: t.mapKeyStroke }, now);
    const old = full.kind === "hollow";
    const properties = { vehicle_id: v.vehicle_id };
    const geometry = { type: "Point", coordinates: [v.lon, v.lat] };
    if (lead !== null && v.vehicle_id !== lead) {
      const color = old ? full.ink : full.fill;
      properties.capsule = dotId({ fill: old ? page : color, rim: color, edge: t.mapKeyStroke });
      properties.paler = true;
      if (!old && Number.isFinite(v.bearing)) {
        // On the rim of the dot's fill, as a capsule's nose is on its rim.
        properties.nose = noseId({ fill: color, edge: t.mapKeyStroke, distance: DOT_RADIUS + EDGE_WIDTH / 2, scale: DOT_NOSE_SCALE });
        properties.rotate = v.bearing - 90;
      }
      features.push({ type: "Feature", geometry, properties });
      continue;
    }
    const other = lead === null && directionId !== null && Number.isInteger(v.direction_id) && v.direction_id !== directionId;
    const spec = other ? paler(full, t) : full;
    const { label, fill, edge } = spec;
    const leads = v.vehicle_id === lead;
    // In dark mode the ink is as light as the capsule's edge, so the ring sits on the land's colour.
    const disc = t.dark ? t.land : t.mapKeyStroke;
    if (leads) {
      properties.capsule = ringedId(ringedSpec(spec, t.ink, disc));
    } else {
      properties.capsule = old ? hollowId(spec) : capsuleId(spec);
    }
    if (other) properties.paler = true;
    if (!old && Number.isFinite(v.bearing)) {
      const w = capsuleWidth(label ? measure(label) : 0);
      const ring = leadRing(w);
      // The followed vehicle's nose sits on the rim of the disc under its ring.
      const outside = RING_WIDTH + 2 * RING_DISC;
      const rim = leads ? rimDistance(ring.w + outside, ring.h + outside, v.bearing) : rimDistance(w, CAPSULE_HEIGHT, v.bearing);
      // The followed vehicle's nose is the ring's: in ink, it stands out from its own route's line, which it points along.
      properties.nose = leads ? noseId({ fill: t.ink, edge: disc, distance: rim, scale: LEAD_SCALE }) : noseId({ fill, edge, distance: rim });
      properties.rotate = v.bearing - 90;
    }
    features.push({ type: "Feature", geometry, properties });
  }
  return { type: "FeatureCollection", features };
}

export const VEHICLES_SOURCE = "vehicles";
export const CAPSULES_LAYER = "vehicle-capsules";
export const NOSES_LAYER = "vehicle-noses";

/** The side in pixels of the square around a tap that finds a capsule: a finger is wider than one. */
export const TAP_SIZE = 44;

const idOf = (feature) => {
  const id = feature.properties?.vehicle_id;
  return typeof id === "string" && id !== "" ? id : null;
};

/**
 * The vehicle a tap lands on: the topmost capsule under the point, else
 * the capsule nearest the point within the tap's square.
 *
 * @param under the capsule layer's features under the tap's point, topmost
 *   first, as MapLibre's `queryRenderedFeatures` lists them.
 * @param around those within the TAP_SIZE square around the point.
 * @param point the tap, `{x, y}` in pixels.
 * @param project a feature's `[lon, lat]` to `{x, y}` in pixels.
 * @returns a `vehicle_id`, or null when no capsule with one is near.
 */
export function tappedVehicle(under, around, point, project) {
  for (const feature of under) {
    const id = idOf(feature);
    if (id !== null) return id;
  }
  let nearest = null;
  let best = Infinity;
  for (const feature of around) {
    const id = idOf(feature);
    if (id === null) continue;
    const { x, y } = project(feature.geometry.coordinates);
    const distance = Math.hypot(x - point.x, y - point.y);
    if (distance < best) {
      best = distance;
      nearest = id;
    }
  }
  return nearest;
}

/**
 * The vehicle layers: noses, then the capsules over them, a paler one
 * under the rest. Every vehicle is drawn, however crowded, since a hidden
 * vehicle reads as no vehicle.
 *
 * @param minzoom the zoom below which vehicles are left off.
 */
export function vehicleLayers(minzoom) {
  const always = { "icon-allow-overlap": true, "icon-ignore-placement": true };
  return [
    {
      id: NOSES_LAYER,
      type: "symbol",
      source: VEHICLES_SOURCE,
      minzoom,
      filter: ["has", "nose"],
      layout: {
        ...always,
        "icon-image": ["get", "nose"],
        "icon-rotate": ["get", "rotate"],
        "icon-rotation-alignment": "map",
      },
    },
    {
      id: CAPSULES_LAYER,
      type: "symbol",
      source: VEHICLES_SOURCE,
      minzoom,
      layout: {
        ...always,
        "icon-image": ["get", "capsule"],
        "icon-rotation-alignment": "viewport",
        "symbol-sort-key": ["case", ["has", "paler"], 0, 1],
      },
    },
  ];
}
