// The stop panel's map: the lines and vehicles it draws and how it is framed
// (docs/design.md, "The stop panel", "The map").

import { lineLayers, routePaint } from "./route.js";

/** The zoom a stop with no vehicle to frame is shown at: street scale. */
export const STREET_ZOOM = 16.6;
/** The closest a framing of the stop and its vehicles comes, so a vehicle at the stop doesn't zoom in past the streets. */
export const FRAME_MAX_ZOOM = 16;

/** The stop's mark, in CSS pixels: a small square, a leader up and to the right, and the key at its end. */
export const STOP_SIDE = 8;
export const STOP_EDGE = 1.6;
/** How far the key's centre sits right of and above the stop's, so the leader runs at 45 degrees, 34 px long. */
export const KEY_OFFSET = 24;
export const LEADER_WIDTH = 1.3;
export const KEY_SIDE = 22;
export const KEY_RADIUS = 5;
export const KEY_OUTLINE = 1.5;
/** The white square inside the key, as a share of its side: a stop's square on the accent. */
export const KEY_INNER = 0.34;

export const STOP_SOURCE = "stop-key";
export const STOP_LINES_SOURCE = "stop-lines";

const SEP = "|";

/** The image id of the stop's mark and key: its colours. */
export function stopKeyId(t) {
  return ["stopkey", t.stopFill, t.stopStroke, t.ink, t.accent, t.onAccent, t.mapKeyStroke].join(SEP);
}

/**
 * Read a stop key's image id back.
 *
 * @returns `{kind: "stopkey", fill, stroke, leader, accent, onAccent,
 *   edge}`, or null for any other id.
 */
export function parseStopKeyId(id) {
  const [kind, ...parts] = id.split(SEP);
  if (kind !== "stopkey" || parts.length !== 6) return null;
  const [fill, stroke, leader, accent, onAccent, edge] = parts;
  return { kind, fill, stroke, leader, accent, onAccent, edge };
}

/** The image id of a stop near the rider: its mark and a key holding `letter`, in the stop key's colours. */
export function letterKeyId(t, letter) {
  return ["letterkey", t.stopFill, t.stopStroke, t.ink, t.accent, t.onAccent, t.mapKeyStroke, letter].join(SEP);
}

/**
 * Read a lettered key's image id back.
 *
 * @returns `{kind: "letterkey", fill, stroke, leader, accent, onAccent,
 *   edge, letter}`, or null for any other id or a `letter` that isn't one
 *   capital.
 */
export function parseLetterKeyId(id) {
  const [kind, ...parts] = id.split(SEP);
  if (kind !== "letterkey" || parts.length !== 7 || !/^[A-Z]$/.test(parts[6])) return null;
  const [fill, stroke, leader, accent, onAccent, edge, letter] = parts;
  return { kind, fill, stroke, leader, accent, onAccent, edge, letter };
}

/** The stop at `position` (`[lon, lat]`) as a FeatureCollection for the key's layer; empty for null. */
export function stopCollection(position) {
  const features = position === null ? [] : [{ type: "Feature", geometry: { type: "Point", coordinates: position }, properties: {} }];
  return { type: "FeatureCollection", features };
}

/**
 * The stop's layer: its mark and key, at every zoom, never hidden by a
 * name. The image is centred on the stop, so the key rides its leader.
 *
 * @param letter the key's letter, for a stop opened from the list near the
 *   rider; null for a stop's square.
 */
export function stopLayers(t, letter = null) {
  return [
    {
      id: "stop-key",
      type: "symbol",
      source: STOP_SOURCE,
      layout: {
        "icon-image": letter === null ? stopKeyId(t) : letterKeyId(t, letter),
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
      },
    },
  ];
}

/**
 * The lines the stop's map leads with: each row's route in the row's
 * direction, rare pieces too.
 *
 * Where routes share a street they overlap at one width; the selected
 * route sorts on top.
 *
 * @param rows stopRows()'s; a row with no `direction_id` draws nothing.
 * @param lines a Map from route key to routeLines()'s, or null when the
 *   route's file can't be read; a route missing or null draws nothing.
 * @param selected the key of the route the panel was opened from, or null.
 * @returns a FeatureCollection for STOP_LINES_SOURCE: LineStrings with
 *   `key`, `rare`, the route's colours (`line`, `casing`, `rare_line`, as
 *   routePaint() gives them) and `top` (1 for the selected route, else 0).
 */
export function stopLines(t, rows, lines, selected) {
  const features = [];
  const seen = new Set();
  for (const row of rows) {
    const pair = `${row.key}${SEP}${row.direction_id}`;
    if (row.direction_id === null || seen.has(pair)) continue;
    seen.add(pair);
    const paint = routePaint(t, row.badge);
    const properties = { key: row.key, line: paint.line, casing: paint.casing, rare_line: paint.rare, top: row.key === selected ? 1 : 0 };
    for (const f of lines.get(row.key)?.features ?? []) {
      if (f.properties.direction_id !== row.direction_id) continue;
      features.push({ type: "Feature", geometry: f.geometry, properties: { ...properties, rare: f.properties.rare } });
    }
  }
  return { type: "FeatureCollection", features };
}

/** The stop's lines' layers (lineLayers), each in its own route's colours, the selected route on top. */
export function stopLineLayers() {
  const paint = { line: ["get", "line"], casing: ["get", "casing"], rare: ["get", "rare_line"] };
  return lineLayers("stop-route", STOP_LINES_SOURCE, paint, { "line-sort-key": ["get", "top"] });
}

/** The `vehicle_id`s with a live time at the stop: the vehicles its map draws. */
export function stopVehicleIds(rows) {
  return new Set(rows.flatMap((row) => row.times.filter((t) => !t.scheduled).map((t) => t.vehicle_id)));
}

/**
 * How the map frames the stop: centred on it, wide enough for each row's
 * next vehicle.
 *
 * Only a row's next live time counts: framing a later vehicle when the next
 * has no position would zoom out for the wrong trip. A scheduled time has
 * no vehicle, so the first live time after it counts.
 *
 * @param position the stop's `[lon, lat]`, or null.
 * @param rows stopRows()'s.
 * @param positions a Map from `vehicle_id` to `[lon, lat]`.
 * @returns null when the stop's position is unknown; `{center, zoom}` at
 *   STREET_ZOOM when no row's next vehicle has a position; else
 *   `{bounds: [[west, south], [east, north]], maxZoom, centred: true}`,
 *   the bounds even on each side of the stop, so the map keeps the same
 *   room on every side to leave it in the middle.
 */
export function stopFrame(position, rows, positions) {
  if (position === null) return null;
  const points = rows
    .map((row) => {
      const next = row.times.find((t) => !t.scheduled);
      return next === undefined ? undefined : positions.get(next.vehicle_id);
    })
    .filter((p) => p !== undefined);
  if (points.length === 0) return { center: position, zoom: STREET_ZOOM };
  const [lon, lat] = position;
  const dLon = Math.max(...points.map((p) => Math.abs(p[0] - lon)));
  const dLat = Math.max(...points.map((p) => Math.abs(p[1] - lat)));
  return {
    bounds: [
      [lon - dLon, lat - dLat],
      [lon + dLon, lat + dLat],
    ],
    maxZoom: FRAME_MAX_ZOOM,
    centred: true,
  };
}
