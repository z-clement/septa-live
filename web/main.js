// The page: the map, in the device's theme, with phldetours.fyi's route
// lines and detours, and the live vehicles; the routes list in the sheet.

import { Map } from "./vendor/maplibre-gl-6.22.0/maplibre-gl.mjs";
import { baseStyle, insertBelowLabels } from "./basemap.js";
import { CAPSULE_FONT, VEHICLES_SOURCE, parseImageId, vehicleCollection, vehicleLayers } from "./capsule.js";
import {
  MARKS_SOURCE,
  PATHS_SOURCE,
  markCollection,
  markLayers,
  parseMarkId,
  pathCollection,
  pathLayers,
} from "./detours.js";
import { measure, paint } from "./draw.js";
import { NETWORK_SOURCE, networkLayers, networkSource } from "./network.js";
import { routeGroups } from "./routes.js";
import { setUpSheet, showRoutes } from "./sheet.js";
import { checkStatus } from "./status.js";
import { THEMES } from "./theme.js";
import { joinVehicles } from "./vehicles.js";

const DETOURS_DATA = "https://phldetours.fyi/data";
const WORKER = "https://septa-live.zclement.workers.dev";
const POLL_MS = 15000;
/** How often detours are checked against the clock: their daily hours are in whole minutes. */
const DETOUR_CHECK_MS = 60000;

// Built by hand: URL() would percent-encode the template's braces.
const GLYPHS = `${new URL("glyphs/", location.href).href}{fontstack}/{range}.pbf`;

/** The first view without the rider's location: the city's core. */
const HOME = { center: [-75.16, 39.966], zoom: 11 };
/** Vehicles show only at street scale: about 500 at once would bury the map. */
const VEHICLE_ZOOM = 13.5;

const darkScheme = matchMedia("(prefers-color-scheme: dark)");
const theme = () => (darkScheme.matches ? THEMES.dark : THEMES.light);

/** phldetours.fyi's routes, once loaded and checked; null until then, or if they can't be used. */
let routes = null;
/** phldetours.fyi's detour starts and paths (`{starts, paths}`, their features); null until loaded, or if they can't be. */
let detours = null;
/** The Worker's last vehicles; empty until the first answer, or after a failed one. */
let vehicles = [];
let fontReady = false;

function vehicleData(t) {
  if (!fontReady) return { type: "FeatureCollection", features: [] };
  return vehicleCollection(joinVehicles(vehicles, routes ?? []), t, measure, Date.now() / 1000);
}

const markData = () => markCollection(detours.starts, new Date());
const pathData = () => pathCollection(detours.paths, new Date());

function styleFor(t) {
  const sources = {};
  const lines = [];
  if (routes !== null) {
    Object.assign(sources, networkSource(`${DETOURS_DATA}/network.geojson`));
    lines.push(...networkLayers(t, routes));
  }
  if (detours !== null) {
    sources[PATHS_SOURCE] = { type: "geojson", data: pathData() };
    lines.push(...pathLayers(t, VEHICLE_ZOOM));
  }
  const style = insertBelowLabels(baseStyle(t, GLYPHS), sources, lines);
  // The marks go over the names, so a name that would cover one is left out.
  const marks = detours === null ? {} : { [MARKS_SOURCE]: { type: "geojson", data: markData() } };
  return {
    ...style,
    sources: { ...style.sources, ...marks, [VEHICLES_SOURCE]: { type: "geojson", data: vehicleData(t) } },
    layers: [...style.layers, ...(detours === null ? [] : markLayers(t)), ...vehicleLayers(VEHICLE_ZOOM)],
  };
}

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.json();
}

/** phldetours.fyi's status, checked once: no other file of it is read under another schema. */
const statusChecked = getJson(`${DETOURS_DATA}/status.json`).then(checkStatus);

async function loadRoutes() {
  await statusChecked;
  const list = await getJson(`${DETOURS_DATA}/routes.json`);
  if (!Array.isArray(list)) throw new Error("routes.json is not a list");
  return list;
}

async function features(name) {
  const collection = await getJson(`${DETOURS_DATA}/${name}`);
  if (!Array.isArray(collection?.features)) throw new Error(`${name} has no feature list`);
  return collection.features;
}

async function loadDetours() {
  await statusChecked;
  const [starts, paths] = await Promise.all([features("starts.geojson"), features("paths.geojson")]);
  return { starts, paths };
}

async function loadVehicles() {
  const body = await getJson(`${WORKER}/bus/vehicles`);
  if (!Array.isArray(body?.vehicles)) throw new Error("/bus/vehicles has no vehicle list");
  return body.vehicles;
}

const ROUTE_DATA_UNAVAILABLE = "Route data is unavailable right now.";
const VEHICLES_UNAVAILABLE = "Live vehicles are unavailable right now.";
const notices = new Set();

function setNotice(text, shown) {
  if (shown) notices.add(text);
  else notices.delete(text);
  const notice = document.getElementById("notice");
  notice.textContent = [...notices].join("\n");
  notice.hidden = notices.size === 0;
}

const map = new Map({
  container: "map",
  style: styleFor(theme()),
  ...HOME,
  attributionControl: { compact: true },
  hash: true,
  // Capsules stay level and their noses point by compass bearing, so north stays up.
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false,
});
map.touchZoomRotate.disableRotation();
map.keyboard.disableRotation();

setUpSheet();

const redraw = () => map.setStyle(styleFor(theme()));
const refreshVehicles = () => map.getSource(VEHICLES_SOURCE)?.setData(vehicleData(theme()));

darkScheme.addEventListener("change", redraw);

map.setMissingStyleImageResolver((id) => {
  const spec = parseImageId(id) ?? parseMarkId(id);
  if (spec === null || map.hasImage(id)) return;
  const ratio = window.devicePixelRatio || 1;
  map.addImage(id, paint(spec, ratio), { pixelRatio: ratio });
});

map.on("error", (e) => {
  if (e.sourceId === NETWORK_SOURCE) setNotice(ROUTE_DATA_UNAVAILABLE, true);
  console.error(e.error ?? e);
});

loadRoutes().then(
  (list) => {
    routes = list;
    redraw();
    showRoutes(routeGroups(list));
  },
  (error) => {
    console.error(error);
    setNotice(ROUTE_DATA_UNAVAILABLE, true);
  },
);

// Without its detours the map would read as having none, so their failure
// is noticed like the routes'.
loadDetours().then(
  (loaded) => {
    detours = loaded;
    redraw();
    setInterval(() => {
      map.getSource(MARKS_SOURCE)?.setData(markData());
      map.getSource(PATHS_SOURCE)?.setData(pathData());
    }, DETOUR_CHECK_MS);
  },
  (error) => {
    console.error(error);
    setNotice(ROUTE_DATA_UNAVAILABLE, true);
  },
);

async function poll() {
  try {
    vehicles = await loadVehicles();
    setNotice(VEHICLES_UNAVAILABLE, false);
  } catch (error) {
    // An old position is a wrong one, so the vehicles go rather than stay put.
    console.error(error);
    vehicles = [];
    setNotice(VEHICLES_UNAVAILABLE, true);
  }
  refreshVehicles();
}

document.fonts.load(CAPSULE_FONT).then(
  () => {
    fontReady = true;
    poll();
    setInterval(poll, POLL_MS);
  },
  (error) => console.error(error),
);
