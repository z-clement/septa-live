// The routes' lines from phldetours.fyi's network.geojson (DESIGN.md, "Lines").

export const NETWORK_SOURCE = "network";

const COLOURED = ["metro", "trolley"];
const WEB = ["bus", "trackless"];
const WHITE = "#FFFFFF";
const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;

/** Only the bus feed's routes: septa-live has no live data for Regional Rail. */
const BUS_FEED = ["==", ["slice", ["get", "key"], 0, 4], "bus-"];
const modeIn = (modes) => ["in", ["get", "mode"], ["literal", modes]];

const width = (stops) => ["interpolate", ["linear"], ["zoom"], ...stops.flat()];

/**
 * An `rgba(r,g,b,a)` colour laid over an opaque `#RRGGBB` one, as an
 * opaque `#RRGGBB`.
 *
 * @throws {Error} when either colour isn't in that form.
 */
export function over(rgba, under) {
  const top = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(rgba);
  if (!top || !HEX_COLOR.test(under)) throw new Error(`can't lay ${rgba} over ${under}`);
  const alpha = Number(top[4]);
  const hex = [1, 2, 3].map((i) => {
    const below = parseInt(under.slice(2 * i - 1, 2 * i + 1), 16);
    const value = Math.round(alpha * Number(top[i]) + (1 - alpha) * below);
    return value.toString(16).padStart(2, "0");
  });
  return `#${hex.join("").toUpperCase()}`;
}

/**
 * The casing colour of each coloured line: in light mode a light line
 * (one whose text colour isn't white) is cased in its text colour, so it
 * doesn't fade into the cream; every other line, and every line in dark
 * mode, in the land colour.
 *
 * @param routes phldetours.fyi's `routes.json`.
 */
export function casingColor(t, routes) {
  if (t.dark) return t.land;
  const light = routes.filter(
    (r) => r.feed === "bus" && COLOURED.includes(r.mode) && HEX_COLOR.test(r.text_color) && r.text_color.toUpperCase() !== WHITE,
  );
  if (light.length === 0) return t.land;
  return ["match", ["get", "key"], ...light.flatMap((r) => [r.key, r.text_color]), t.land];
}

/** The GeoJSON source for `network.geojson` at `url`, keyed by its id. */
export function networkSource(url) {
  return { [NETWORK_SOURCE]: { type: "geojson", data: url } };
}

/**
 * The network's layers: the neutral web of bus and trackless trolley
 * routes, then metro and trolley lines in their colours, cased.
 *
 * A feature of any other mode is left off, and a coloured line without a
 * colour too, rather than drawn as something it may not be.
 *
 * @param routes phldetours.fyi's `routes.json`, for the casings.
 */
export function networkLayers(t, routes) {
  const coloured = ["all", BUS_FEED, modeIn(COLOURED), ["has", "color"]];
  const round = { "line-cap": "round", "line-join": "round" };
  return [
    {
      id: "network-web",
      type: "line",
      source: NETWORK_SOURCE,
      filter: ["all", BUS_FEED, modeIn(WEB)],
      layout: { "line-join": "round" },
      // Opaque, since MapLibre draws each route on its own and a translucent web would darken where routes share a street.
      paint: { "line-color": over(t.network, t.land), "line-width": width([[11, 1.5], [15, 3], [18, 5]]) },
    },
    {
      id: "network-casing",
      type: "line",
      source: NETWORK_SOURCE,
      filter: coloured,
      layout: round,
      paint: { "line-color": casingColor(t, routes), "line-width": width([[11, 5.8], [15, 7.5], [18, 10]]) },
    },
    {
      id: "network-lines",
      type: "line",
      source: NETWORK_SOURCE,
      filter: coloured,
      layout: round,
      paint: { "line-color": ["get", "color"], "line-width": width([[11, 3.4], [15, 4.5], [18, 7]]) },
    },
  ];
}
