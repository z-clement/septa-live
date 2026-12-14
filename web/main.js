// The page: the map, in the device's theme, with phldetours.fyi's route
// lines and detours, and the live vehicles; the routes list in the sheet;
// a route on view, named in the address.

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
import {
  ROUTE_SOURCE,
  checkRouteDetail,
  routeBounds,
  routeLayers,
  routeLines,
  routeParam,
  withRoute,
} from "./route.js";
import { listedOnce, routeBadge, routeGroups } from "./routes.js";
import { setUpSheet, showRoute, showRoutes } from "./sheet.js";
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
/** Room around a route fitted to the map, in CSS pixels. */
const FIT_PADDING = 40;

const darkScheme = matchMedia("(prefers-color-scheme: dark)");
const theme = () => (darkScheme.matches ? THEMES.dark : THEMES.light);

/** phldetours.fyi's routes, once loaded and checked; null until then, or if they can't be used. */
let routes = null;
/** phldetours.fyi's detour starts and paths (`{starts, paths}`, their features); null until loaded, or if they can't be. */
let detours = null;
/** The Worker's last vehicles; empty until the first answer, or after a failed one. */
let vehicles = [];
let fontReady = false;
/** The key of the route on view, from the address; null for the overview. */
let focus = routeParam(location.search);
/** The route on view's lines (routeLines); null until its file is loaded, or if it can't be. */
let lines = null;

/** The route on view's routes.json entry and badge, or null while routes.json isn't loaded or doesn't list it. */
function focusRoute() {
  if (focus === null || routes === null) return null;
  const entry = listedOnce(routes).find((r) => r.key === focus);
  const badge = entry ? routeBadge(entry) : null;
  return badge === null ? null : { entry, badge };
}

/** Only the route on view's features, when there is one. */
const ofFocus = (features) => (focus === null ? features : features.filter((f) => f.properties?.key === focus));

function vehicleData(t) {
  if (!fontReady) return { type: "FeatureCollection", features: [] };
  let joined = joinVehicles(vehicles, routes ?? []);
  if (focus !== null) joined = joined.filter((v) => v.route?.key === focus);
  return vehicleCollection(joined, t, measure, Date.now() / 1000);
}

const markData = () => markCollection(ofFocus(detours.starts), new Date());
const pathData = () => pathCollection(ofFocus(detours.paths), new Date());

function styleFor(t) {
  const sources = {};
  const lineLayers = [];
  if (routes !== null) {
    Object.assign(sources, networkSource(`${DETOURS_DATA}/network.geojson`));
    lineLayers.push(...networkLayers(t, routes, focus));
  }
  const route = focusRoute();
  if (route !== null && lines !== null) {
    sources[ROUTE_SOURCE] = { type: "geojson", data: lines };
    lineLayers.push(...routeLayers(t, route.badge));
  }
  if (detours !== null) {
    sources[PATHS_SOURCE] = { type: "geojson", data: pathData() };
    lineLayers.push(...pathLayers(t, VEHICLE_ZOOM));
  }
  const style = insertBelowLabels(baseStyle(t, GLYPHS), sources, lineLayers);
  // The marks go over the names, so a name that would cover one is left out.
  const marks = detours === null ? {} : { [MARKS_SOURCE]: { type: "geojson", data: markData() } };
  // A route has a handful of vehicles, so they show at every zoom.
  const vehicleZoom = focus === null ? VEHICLE_ZOOM : 0;
  return {
    ...style,
    sources: { ...style.sources, ...marks, [VEHICLES_SOURCE]: { type: "geojson", data: vehicleData(t) } },
    layers: [...style.layers, ...(detours === null ? [] : markLayers(t)), ...vehicleLayers(vehicleZoom)],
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

async function loadRouteLines(key) {
  await statusChecked;
  const detail = await getJson(`${DETOURS_DATA}/routes/${encodeURIComponent(key)}.json`);
  checkRouteDetail(detail, key);
  return routeLines(detail);
}

async function loadVehicles() {
  const body = await getJson(`${WORKER}/bus/vehicles`);
  if (!Array.isArray(body?.vehicles)) throw new Error("/bus/vehicles has no vehicle list");
  return body.vehicles;
}

const ROUTE_DATA_UNAVAILABLE = "Route data is unavailable right now.";
const ROUTE_LINE_UNAVAILABLE = "This route's line is unavailable right now.";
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

/** Room for fitting a route, clear of the route's field where it lies over the map (on a phone). */
function fitPadding() {
  const field = document.getElementById("route-field").getBoundingClientRect();
  const box = map.getContainer().getBoundingClientRect();
  const overMap = field.height > 0 && field.right > box.left && field.bottom > box.top;
  return { top: overMap ? field.bottom - box.top + FIT_PADDING / 2 : FIT_PADDING, right: FIT_PADDING, bottom: FIT_PADDING, left: FIT_PADDING };
}

/**
 * Show the route named in the address, or the overview: the route's field,
 * its lines once loaded, and the map fitted to it.
 */
function showFocus() {
  lines = null;
  setNotice(ROUTE_LINE_UNAVAILABLE, false);
  const route = focusRoute();
  showRoute(route === null ? null : { ...route.badge, name: route.entry.long_name ?? null });
  redraw();
  if (route === null) return;
  const bounds = routeBounds(route.entry);
  if (bounds !== null) map.fitBounds(bounds, { padding: fitPadding() });
  if (route.badge.faded) return;
  const key = focus;
  loadRouteLines(key).then(
    (loaded) => {
      // The rider may have moved on to another route meanwhile.
      if (focus !== key) return;
      lines = loaded;
      redraw();
    },
    (error) => {
      console.error(error);
      if (focus === key) setNotice(ROUTE_LINE_UNAVAILABLE, true);
    },
  );
}

/** Put the route `key` (or null, for the overview) in the address, and show it. */
function openRoute(key) {
  if (key === focus) return;
  focus = key;
  history.pushState(null, "", `${location.pathname}${withRoute(location.search, key)}${location.hash}`);
  showFocus();
}

setUpSheet({ onPick: openRoute, onClear: () => openRoute(null) });

addEventListener("popstate", () => {
  const key = routeParam(location.search);
  if (key === focus) return;
  focus = key;
  showFocus();
});

loadRoutes().then(
  (list) => {
    routes = list;
    showRoutes(routeGroups(list));
    if (focus !== null && focusRoute() === null) {
      // A key routes.json doesn't list opens nothing, rather than a route that may not exist.
      focus = null;
      history.replaceState(null, "", `${location.pathname}${withRoute(location.search, null)}${location.hash}`);
    }
    showFocus();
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
