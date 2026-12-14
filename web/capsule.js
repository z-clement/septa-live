// Vehicles as level capsules with a nose on the rim (DESIGN.md, "A vehicle is a capsule").

/** The capsule's height, and the font and padding of its number, in CSS pixels. */
export const CAPSULE_HEIGHT = 17;
export const CAPSULE_FONT = '700 12px "Barlow Condensed"';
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

/** The image id of a nose: its fill and edge colours and its distance from the centre. */
export const noseId = ({ fill, edge, distance }) => encode("nose", [fill, edge, distance]);

/**
 * Read an image id back.
 *
 * @returns `{kind: "capsule" or "hollow", label, fill, ink, edge}`,
 *   `{kind: "nose", fill, edge, distance}`, or null for any other id.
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
  if (kind === "nose" && parts.length === 3) {
    const distance = Number(parts[2]);
    if (!Number.isFinite(distance) || distance <= 0) return null;
    return { kind, fill: parts[0], edge: parts[1], distance };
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
 * The vehicles as a GeoJSON FeatureCollection for the capsule layers.
 *
 * @param vehicles the output of `joinVehicles`.
 * @param measure the width in pixels of a number set in CAPSULE_FONT.
 * @param now the time in POSIX seconds, to tell old positions.
 * @returns one Point per vehicle with a position, with properties
 *   `vehicle_id`, `capsule` (its image id: hollow when the position is
 *   old) and, when the feed gives a bearing and the position isn't old,
 *   `nose` (its image id) and `rotate` (degrees clockwise from east, the
 *   way the nose image points). A vehicle without a position is left off.
 */
export function vehicleCollection(vehicles, t, measure, now) {
  const features = [];
  for (const v of vehicles) {
    if (!Number.isFinite(v.lon) || !Number.isFinite(v.lat)) continue;
    const label = v.route?.label ?? "";
    const fill = v.route?.color ?? t.noTrip;
    const ink = v.route?.text_color ?? t.noTrip;
    const edge = t.mapKeyStroke;
    const properties = { vehicle_id: v.vehicle_id };
    const old = isOld(v.timestamp, now);
    if (old) {
      // In dark mode the sheet is darker than the land, so a hollow capsule takes the land's colour.
      const page = t.dark ? t.land : t.sheet;
      properties.capsule = hollowId({ label, fill: page, ink: fill, edge });
    } else {
      properties.capsule = capsuleId({ label, fill, ink, edge });
    }
    if (!old && Number.isFinite(v.bearing)) {
      const w = capsuleWidth(label ? measure(label) : 0);
      properties.nose = noseId({ fill, edge, distance: rimDistance(w, CAPSULE_HEIGHT, v.bearing) });
      properties.rotate = v.bearing - 90;
    }
    features.push({ type: "Feature", geometry: { type: "Point", coordinates: [v.lon, v.lat] }, properties });
  }
  return { type: "FeatureCollection", features };
}

export const VEHICLES_SOURCE = "vehicles";

/**
 * The vehicle layers: noses, then the capsules over them. Every vehicle is
 * drawn, however crowded, since a hidden vehicle reads as no vehicle.
 *
 * @param minzoom the zoom below which vehicles are left off.
 */
export function vehicleLayers(minzoom) {
  const always = { "icon-allow-overlap": true, "icon-ignore-placement": true };
  return [
    {
      id: "vehicle-noses",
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
      id: "vehicle-capsules",
      type: "symbol",
      source: VEHICLES_SOURCE,
      minzoom,
      layout: {
        ...always,
        "icon-image": ["get", "capsule"],
        "icon-rotation-alignment": "viewport",
      },
    },
  ];
}
