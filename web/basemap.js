// septa-live's base map style over OpenFreeMap's OpenMapTiles vector tiles.

export const TILES = "https://tiles.openfreemap.org/planet";

/** Road widths in pixels at zoom 15, the zoom Sketch 3 settled the look at. */
const ROAD_WIDTH = { motorway: 11, trunk: 11, primary: 10, secondary: 9, tertiary: 7, minor: 5, service: 2.2 };
const ROAD_ORDER = ["service", "minor", "tertiary", "secondary", "primary", "trunk", "motorway"];
const GREEN = ["grass", "wood", "park", "cemetery", "pitch", "playground", "garden", "recreation_ground"];
const CIVIC = ["hospital", "school", "university", "college", "kindergarten"];
const INDUSTRIAL = ["industrial", "railway", "commercial", "retail"];

export const LABEL_FONT = ["Barlow SemiBold"];

/** A width that is `atZ15` at zoom 15 and grows smoothly with the zoom. */
const widthAt15 = (atZ15) => ["interpolate", ["exponential", 1.5], ["zoom"], 10, atZ15 / 5, 15, atZ15, 18, atZ15 * 3];

const byClass = (classes) => ["in", ["get", "class"], ["literal", classes]];

/** The fill colour of a landcover or landuse area, or transparent for classes the map leaves as land. */
function areaColor(t) {
  return ["case", byClass(GREEN), t.park, byClass(CIVIC), t.civic, byClass(INDUSTRIAL), t.industrial, "rgba(0,0,0,0)"];
}

function roadLayers(t, pass) {
  return ROAD_ORDER.map((cls) => ({
    id: `road-${cls}-${pass}`,
    type: "line",
    source: "openfreemap",
    "source-layer": "transportation",
    filter: ["all", ["==", ["get", "class"], cls], ["!=", ["get", "brunnel"], "tunnel"]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": pass === "casing" ? t.roadCasing : t.roadFill,
      "line-width": widthAt15(ROAD_WIDTH[cls] + (pass === "casing" ? 2 : 0)),
    },
  }));
}

/**
 * The base map's MapLibre style.
 *
 * @param t one of `THEMES`.
 * @param glyphs the glyph URL template, `{fontstack}` and `{range}` left in.
 * @returns a style with the base map's source and layers, land at the
 *   bottom and street names on top; overlays are added after it.
 */
export function baseStyle(t, glyphs) {
  const fill = (id, sourceLayer, color, extra = {}) => ({
    id,
    type: "fill",
    source: "openfreemap",
    "source-layer": sourceLayer,
    paint: { "fill-color": color },
    ...extra,
  });
  return {
    version: 8,
    glyphs,
    sources: { openfreemap: { type: "vector", url: TILES } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": t.land } },
      fill("landcover", "landcover", areaColor(t)),
      fill("landuse", "landuse", areaColor(t)),
      fill("park", "park", t.park),
      fill("water", "water", t.water, { filter: ["!=", ["get", "brunnel"], "tunnel"] }),
      fill("building", "building", t.building, { minzoom: 14 }),
      ...roadLayers(t, "casing"),
      ...roadLayers(t, "fill"),
      {
        id: "rail",
        type: "line",
        source: "openfreemap",
        "source-layer": "transportation",
        filter: ["all", ["==", ["get", "class"], "rail"], ["!=", ["get", "brunnel"], "tunnel"]],
        paint: { "line-color": t.rail, "line-width": 1.5, "line-dasharray": [4, 2] },
      },
      {
        id: "street-names",
        type: "symbol",
        source: "openfreemap",
        "source-layer": "transportation_name",
        minzoom: 14,
        // Only the roads the map draws, which leaves out paths and indoor corridors.
        filter: byClass(ROAD_ORDER),
        layout: {
          "symbol-placement": "line",
          "text-field": ["get", "name"],
          "text-font": LABEL_FONT,
          "text-size": 11.5,
          "text-letter-spacing": 0.05,
          "text-max-angle": 30,
        },
        paint: { "text-color": t.mapLabel, "text-halo-color": t.halo, "text-halo-width": 1.5 },
      },
    ],
  };
}
