// The stops marked on the map at street scale, for a tap to open
// (docs/design.md, "The map").

export const STOP_MARKS_SOURCE = "stop-marks";
export const STOP_MARKS_LAYER = "stop-marks";
/** The zoom the stops show from: closer out they would run together. */
export const STOP_MARKS_ZOOM = 15;

const SEP = "|";

/** The image id of a stop's mark: the stop key's square, without its key. */
export const stopMarkId = (t) => ["stopmark", t.stopFill, t.stopStroke].join(SEP);

/** Read a stop mark's image id back: `{kind: "stopmark", fill, edge}`, or null for any other id. */
export function parseStopMarkId(id) {
  const [kind, ...parts] = id.split(SEP);
  return kind === "stopmark" && parts.length === 2 ? { kind, fill: parts[0], edge: parts[1] } : null;
}

/**
 * The stops to mark, for STOP_MARKS_SOURCE.
 *
 * @param entries stopEntries()'s Map.
 * @param only a Set of the `stop_id`s to mark, or null for every stop.
 * @returns a FeatureCollection of Points with `stop_id`; a stop with no
 *   position is left off.
 */
export function stopMarks(entries, only = null) {
  const features = [];
  for (const { stop_id, position } of entries.values()) {
    if (position === null || (only !== null && !only.has(stop_id))) continue;
    features.push({ type: "Feature", geometry: { type: "Point", coordinates: position }, properties: { stop_id } });
  }
  return { type: "FeatureCollection", features };
}

/**
 * The `stop_id`s a route's view marks.
 *
 * @param directions routeDirections()'s, or null until they are loaded.
 * @param onView the `direction_id` on view, or null for every direction.
 */
export function routeStopIds(directions, onView) {
  const shown = (directions ?? []).filter((d) => onView === null || d.direction_id === onView);
  return new Set(shown.flatMap((d) => d.stops ?? []).map((s) => s.stop_id));
}

/** The marks' layer: every stop drawn, over the street names without pushing them out, since a corner's name says which stop it is. */
export function stopMarkLayers(t) {
  return [
    {
      id: STOP_MARKS_LAYER,
      type: "symbol",
      source: STOP_MARKS_SOURCE,
      minzoom: STOP_MARKS_ZOOM,
      layout: {
        "icon-image": stopMarkId(t),
        "icon-size": ["interpolate", ["linear"], ["zoom"], STOP_MARKS_ZOOM, 0.85, STOP_MARKS_ZOOM + 1, 1],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
      },
    },
  ];
}
