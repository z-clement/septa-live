// The routes' lines from phldetours.fyi's network.geojson (docs/design.md, "Lines").

export const NETWORK_SOURCE = "network";

import { listedOnce } from "./routes.js";
import { HEX_COLOR } from "./vehicles.js";

const COLOURED = ["metro", "trolley"];
const WEB = ["bus", "trackless"];
const WHITE = "#FFFFFF";

/** Only the bus feed's routes: septa-live has no live data for Regional Rail. */
const BUS_FEED = ["==", ["slice", ["get", "key"], 0, 4], "bus-"];
const modeIn = (modes) => ["in", ["get", "mode"], ["literal", modes]];

/** A line width that grows with the zoom, through `[zoom, width]` stops. */
export const width = (stops) => ["interpolate", ["linear"], ["zoom"], ...stops.flat()];

/** A coloured line's width and its casing's, shared by the network and a route on view. */
export const LINE_WIDTH = width([[11, 3.4], [15, 4.5], [18, 7]]);
export const CASING_WIDTH = width([[11, 5.8], [15, 7.5], [18, 10]]);
/** The bus web's width, full or faint. */
const WEB_WIDTH = width([[11, 1.5], [15, 3], [18, 5]]);

/** How strongly the faint network's lines show behind the lines in front. */
const FAINT = 0.35;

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
 * A `#RRGGBB` colour at `alpha` over an opaque `#RRGGBB` one, as an opaque
 * `#RRGGBB`: MapLibre draws each line on its own, so a translucent line
 * would darken where two overlap.
 *
 * @throws {Error} when either colour isn't in that form.
 */
export function fade(color, alpha, under) {
  if (!HEX_COLOR.test(color)) throw new Error(`can't fade ${color}`);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return over(`rgba(${r},${g},${b},${alpha})`, under);
}

/**
 * The casing colour of one line: in light mode a light line (one whose
 * text colour isn't white) is cased in its text colour, so it doesn't fade
 * into the cream; every other line, and every line in dark mode, in the
 * land colour.
 *
 * @param textColor the route's `text_color`; one that can't be read counts as white.
 */
export function lineCasing(t, textColor) {
  const light = !t.dark && HEX_COLOR.test(textColor) && textColor.toUpperCase() !== WHITE;
  return light ? textColor : t.land;
}

/**
 * The casing colour of each coloured line, as `lineCasing` gives it.
 *
 * @param routes phldetours.fyi's `routes.json`.
 */
export function casingColor(t, routes) {
  const light = listedOnce(routes).filter(
    (r) => r.feed === "bus" && COLOURED.includes(r.mode) && lineCasing(t, r.text_color) !== t.land,
  );
  if (light.length === 0) return t.land;
  return ["match", ["get", "key"], ...light.flatMap((r) => [r.key, r.text_color]), t.land];
}

/**
 * Each coloured line's colour faded over the land, for the lines behind a
 * route on view.
 *
 * @param routes phldetours.fyi's `routes.json`; a line whose colour can't
 *   be read takes the web's colour.
 */
export function faintColor(t, routes) {
  const web = over(t.network, t.land);
  const coloured = listedOnce(routes).filter((r) => r.feed === "bus" && COLOURED.includes(r.mode) && HEX_COLOR.test(r.color));
  if (coloured.length === 0) return web;
  return ["match", ["get", "key"], ...coloured.flatMap((r) => [r.key, fade(r.color, FAINT, t.land)]), web];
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
 * Faint, behind a route on view or an open stop's routes, the metro and
 * trolley lines are drawn faint and uncased, for the city's structure;
 * the lines in front are drawn on their own (route.js, stopmap.js).
 *
 * @param routes phldetours.fyi's `routes.json`, for the casings.
 * @param faint null for the full network; else `{except, web}`: `except`
 *   the key of a line left off (the route on view) or null, `web` whether
 *   the bus web is drawn, faint, too.
 */
export function networkLayers(t, routes, faint = null) {
  const coloured = ["all", BUS_FEED, modeIn(COLOURED), ["has", "color"]];
  const round = { "line-cap": "round", "line-join": "round" };
  if (faint !== null) {
    const webLayer = {
      id: "network-web-faint",
      type: "line",
      source: NETWORK_SOURCE,
      filter: ["all", BUS_FEED, modeIn(WEB)],
      layout: { "line-join": "round" },
      paint: { "line-color": fade(over(t.network, t.land), FAINT, t.land), "line-width": WEB_WIDTH },
    };
    return [
      ...(faint.web ? [webLayer] : []),
      {
        id: "network-faint",
        type: "line",
        source: NETWORK_SOURCE,
        filter: faint.except === null ? coloured : [...coloured, ["!=", ["get", "key"], faint.except]],
        layout: round,
        paint: { "line-color": faintColor(t, routes), "line-width": width([[11, 2], [15, 3], [18, 4]]) },
      },
    ];
  }
  return [
    {
      id: "network-web",
      type: "line",
      source: NETWORK_SOURCE,
      filter: ["all", BUS_FEED, modeIn(WEB)],
      layout: { "line-join": "round" },
      // Opaque, since MapLibre draws each route on its own and a translucent web would darken where routes share a street.
      paint: { "line-color": over(t.network, t.land), "line-width": WEB_WIDTH },
    },
    {
      id: "network-casing",
      type: "line",
      source: NETWORK_SOURCE,
      filter: coloured,
      layout: round,
      paint: { "line-color": casingColor(t, routes), "line-width": CASING_WIDTH },
    },
    {
      id: "network-lines",
      type: "line",
      source: NETWORK_SOURCE,
      filter: coloured,
      layout: round,
      paint: { "line-color": ["get", "color"], "line-width": LINE_WIDTH },
    },
  ];
}
