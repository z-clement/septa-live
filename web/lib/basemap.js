// septa-live's base map style over OpenFreeMap's OpenMapTiles vector tiles.

export const TILES = "https://tiles.openfreemap.org/planet";
/** The tiles' credit, as HTML, with the links their makers ask for. The page shows it with its own: baseStyle()'s source has none. */
export const TILES_CREDIT =
  '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">\u00a9 OpenMapTiles</a>\u00a0\u00b7 <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';

/**
 * Road widths in pixels at zoom 11 (Sketch 4's overview of the city) and
 * zoom 15 (Sketch 3's street scale). Minor and service roads don't show at
 * zoom 11; theirs only shape the line as they appear.
 */
const ROAD_WIDTH = {
  motorway: [3.5, 11],
  trunk: [3, 11],
  primary: [2.4, 10],
  secondary: [1.8, 9],
  tertiary: [1.1, 7],
  minor: [1, 5],
  service: [0.5, 2.2],
};
/** The casing's extra width at zoom 11 and 15. */
const CASING = [1.5, 2];
const ROAD_ORDER = ["service", "minor", "tertiary", "secondary", "primary", "trunk", "motorway"];
/** Small streets, rail and land use wait until the map nears street scale, as in Sketch 4's overview. */
const ROAD_MINZOOM = { service: 14, minor: 13 };
const DETAIL_ZOOM = 13;
const PLACES = ["city", "suburb", "quarter", "neighbourhood"];
/** Street names take over from place names at this zoom. */
const STREET_ZOOM = 14;
const GREEN = ["grass", "wood", "park", "cemetery", "pitch", "playground", "garden", "recreation_ground"];
const CIVIC = ["hospital", "school", "university", "college", "kindergarten"];
const INDUSTRIAL = ["industrial", "railway", "commercial", "retail"];

export const LABEL_FONT = ["Barlow SemiBold"];

/** A width that is `[atZ11, atZ15]` at those zooms and grows smoothly past them. */
const roadWidth = ([atZ11, atZ15]) => ["interpolate", ["exponential", 1.5], ["zoom"], 11, atZ11, 15, atZ15, 18, atZ15 * 3];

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
    ...(ROAD_MINZOOM[cls] ? { minzoom: ROAD_MINZOOM[cls] } : {}),
    filter: ["all", ["==", ["get", "class"], cls], ["!=", ["get", "brunnel"], "tunnel"]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": pass === "casing" ? t.roadCasing : t.roadFill,
      "line-width": roadWidth(pass === "casing" ? ROAD_WIDTH[cls].map((w, i) => w + CASING[i]) : ROAD_WIDTH[cls]),
    },
  }));
}

/**
 * The base map's MapLibre style.
 *
 * @param t one of `THEMES`.
 * @param glyphs the glyph URL template, `{fontstack}` and `{range}` left in.
 * @returns a style with the base map's source and layers, land at the
 *   bottom and the names on top.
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
    // An empty credit, so MapLibre doesn't add the one in the tiles' own description to TILES_CREDIT.
    sources: { openfreemap: { type: "vector", url: TILES, attribution: "" } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": t.land } },
      fill("landcover", "landcover", areaColor(t)),
      fill("landuse", "landuse", areaColor(t), { minzoom: DETAIL_ZOOM }),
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
        minzoom: DETAIL_ZOOM,
        filter: ["all", ["==", ["get", "class"], "rail"], ["!=", ["get", "brunnel"], "tunnel"]],
        paint: { "line-color": t.rail, "line-width": 1.5, "line-dasharray": [4, 2] },
      },
      {
        id: "place-names",
        type: "symbol",
        source: "openfreemap",
        "source-layer": "place",
        maxzoom: STREET_ZOOM,
        filter: byClass(PLACES),
        layout: {
          "text-field": ["get", "name"],
          "text-font": LABEL_FONT,
          "text-size": 11.5,
          "text-letter-spacing": 0.035,
          "symbol-sort-key": ["coalesce", ["get", "rank"], 99],
        },
        paint: { "text-color": t.mapLabel, "text-halo-color": t.halo, "text-halo-width": 1.5 },
      },
      {
        id: "street-names",
        type: "symbol",
        source: "openfreemap",
        "source-layer": "transportation_name",
        minzoom: STREET_ZOOM,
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

/**
 * Add sources and layers to a base style, the layers above the roads and
 * below the names, so lines never cover a street's name.
 *
 * @returns a new style; `style` is left as it is.
 * @throws {Error} when a source's id is already taken.
 */
export function insertBelowLabels(style, sources, layers) {
  for (const id of Object.keys(sources)) {
    if (Object.hasOwn(style.sources, id)) throw new Error(`source "${id}" is already in the style`);
  }
  const at = style.layers.findIndex((l) => l.type === "symbol");
  const cut = at === -1 ? style.layers.length : at;
  return {
    ...style,
    sources: { ...style.sources, ...sources },
    layers: [...style.layers.slice(0, cut), ...layers, ...style.layers.slice(cut)],
  };
}
