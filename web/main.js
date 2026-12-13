// The page: the map, in the device's theme.

import { Map } from "./vendor/maplibre-gl-6.22.0/maplibre-gl.mjs";
import { baseStyle } from "./basemap.js";
import { THEMES } from "./theme.js";

// Built by hand: URL() would percent-encode the template's braces.
const GLYPHS = `${new URL("glyphs/", location.href).href}{fontstack}/{range}.pbf`;

/** The first view without the rider's location: the city's core. */
const HOME = { center: [-75.16, 39.966], zoom: 11 };

const darkScheme = matchMedia("(prefers-color-scheme: dark)");
const theme = () => (darkScheme.matches ? THEMES.dark : THEMES.light);

const map = new Map({
  container: "map",
  style: baseStyle(theme(), GLYPHS),
  ...HOME,
  attributionControl: { compact: true },
  hash: true,
});

darkScheme.addEventListener("change", () => map.setStyle(baseStyle(theme(), GLYPHS)));
