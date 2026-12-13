// The page: the map, in the device's theme, with phldetours.fyi's route lines.

import { Map } from "./vendor/maplibre-gl-6.22.0/maplibre-gl.mjs";
import { baseStyle, insertBelowLabels } from "./basemap.js";
import { NETWORK_SOURCE, networkLayers, networkSource } from "./network.js";
import { checkStatus } from "./status.js";
import { THEMES } from "./theme.js";

const DETOURS_DATA = "https://phldetours.fyi/data";

// Built by hand: URL() would percent-encode the template's braces.
const GLYPHS = `${new URL("glyphs/", location.href).href}{fontstack}/{range}.pbf`;

/** The first view without the rider's location: the city's core. */
const HOME = { center: [-75.16, 39.966], zoom: 11 };

const darkScheme = matchMedia("(prefers-color-scheme: dark)");
const theme = () => (darkScheme.matches ? THEMES.dark : THEMES.light);

/** phldetours.fyi's routes, once loaded and checked; null until then, or if they can't be used. */
let routes = null;

function styleFor(t) {
  const base = baseStyle(t, GLYPHS);
  if (routes === null) return base;
  return insertBelowLabels(base, networkSource(`${DETOURS_DATA}/network.geojson`), networkLayers(t, routes));
}

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.json();
}

/** Read phldetours.fyi's status, refusing another schema, then its routes. */
async function loadRoutes() {
  checkStatus(await getJson(`${DETOURS_DATA}/status.json`));
  const list = await getJson(`${DETOURS_DATA}/routes.json`);
  if (!Array.isArray(list)) throw new Error("routes.json is not a list");
  return list;
}

function showNotice(text) {
  const notice = document.getElementById("notice");
  notice.textContent = text;
  notice.hidden = false;
}

const ROUTE_DATA_UNAVAILABLE = "Route data is unavailable right now.";

const map = new Map({
  container: "map",
  style: styleFor(theme()),
  ...HOME,
  attributionControl: { compact: true },
  hash: true,
});

darkScheme.addEventListener("change", () => map.setStyle(styleFor(theme())));

map.on("error", (e) => {
  if (e.sourceId === NETWORK_SOURCE) showNotice(ROUTE_DATA_UNAVAILABLE);
  console.error(e.error ?? e);
});

loadRoutes().then(
  (list) => {
    routes = list;
    map.setStyle(styleFor(theme()));
  },
  (error) => {
    console.error(error);
    showNotice(ROUTE_DATA_UNAVAILABLE);
  },
);
