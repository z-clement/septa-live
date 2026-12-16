// The page: the map, in the device's theme, with phldetours.fyi's route
// lines and detours, and the live vehicles; the routes list in the sheet;
// a route on view and its direction's stops, both named in the address.

import { Map } from "./vendor/maplibre-gl-6.22.0/maplibre-gl.mjs";
import { chunked, joinArrivals } from "./lib/arrivals.js";
import { baseStyle, insertBelowLabels } from "./lib/basemap.js";
import {
  CAPSULES_LAYER,
  CAPSULE_FONT,
  NOSES_LAYER,
  TAP_SIZE,
  VEHICLES_SOURCE,
  capsuleSpec,
  parseImageId,
  ringedSpec,
  takeoverSize,
  tappedVehicle,
  vehicleCollection,
  vehicleLayers,
} from "./lib/capsule.js";
import { GLIDE_MS, glideCollection, glideEase, glideProgress, moved } from "./lib/glide.js";
import {
  MARKS_SOURCE,
  PATHS_SOURCE,
  diagramSpans,
  markCollection,
  markLayers,
  parseMarkId,
  pathCollection,
  pathLayers,
  skippedPieces,
} from "./lib/detours.js";
import { measure, paint } from "./ui/draw.js";
import {
  NEARBY_PLATES_LAYER,
  NEARBY_PLATES_SOURCE,
  PLATE_ROOM,
  RIDER_CASING,
  RIDER_RADIUS,
  RIDER_RING,
  RIDER_SOURCE,
  allInView,
  centredOn,
  distanceLabel,
  framedStops,
  nearbyFrame,
  nearbyItemStops,
  nearbyItems,
  nearbyPlateLayers,
  nearbyPlates,
  nearbyRoutes,
  parsePlateId,
  plateSize,
  riderCollection,
  riderLayers,
  spreadPlates,
} from "./lib/nearby.js";
import { NETWORK_SOURCE, networkLayers, networkSource } from "./lib/network.js";
import {
  ROUTE_SOURCE,
  checkRouteDetail,
  directionParam,
  routeBounds,
  routeLayers,
  routeLines,
  routeParam,
  withDirection,
  withRoute,
} from "./lib/route.js";
import { directionOnView, positionOf, routeDirections } from "./lib/directions.js";
import { listedOnce, routeBadge, routeGroups } from "./lib/routes.js";
import { PLACE_SOURCE, placeCollection, placeFrame, placeLayers, placeParam, placeSigns, placeTitle, withPlace } from "./lib/place.js";
import { placeVehicle, stopPlace, stopsWithVehicle } from "./lib/placement.js";
import { places, searchView } from "./lib/search.js";
import { focusSearch, searchText, setSearchOpen, setUpSearch, showSearchResults } from "./ui/search.js";
import { setUpNearby, showNearby } from "./ui/nearby.js";
import { setUpPlacePanel, showPlacePanel } from "./ui/place.js";
import { scrollToStop, setUpDirections, showDetours, showDiagramVehicles, showDirections, showStopTimes } from "./ui/route.js";
import { setUpRoutes, showRoute, showRoutes } from "./ui/routes.js";
import { fitSheet, setUpSheet, WIDE } from "./ui/sheet.js";
import { setUpStopPanel, showStopPanel } from "./ui/stop.js";
import { setUpVehiclePanel, showVehiclePanel } from "./ui/vehicle.js";
import { checkStatus } from "./lib/status.js";
import { NO_LIVE_DATA, routeNote, rowDisplay, stopEntries, stopParam, stopRouteKeys, stopRows, withStop } from "./lib/stop.js";
import {
  KEY_OFFSET,
  KEY_SIDE,
  STOP_LINES_SOURCE,
  STOP_SOURCE,
  STREET_ZOOM,
  parseLetterKeyId,
  parseStopKeyId,
  stopCollection,
  stopFrame,
  stopLayers,
  stopLineLayers,
  stopLines,
  stopVehicleIds,
} from "./lib/stopmap.js";
import { THEMES } from "./lib/theme.js";
import { ageLabel, clockTime, nextTimes, stopLabel } from "./lib/times.js";
import { keptVehicle, positionLabel, riderPin, tripKey, tripStopLabel, vehicleDiagram, vehicleParam, vehicleSign, withVehicle } from "./lib/vehicle.js";
import {
  FOLLOW_EDGE,
  VEHICLE_LINES_SOURCE,
  WAY_STOPS_SOURCE,
  nearEdge,
  parseWayStopId,
  vehicleFrame,
  vehicleLineLayers,
  vehicleLines,
  wayStopLayers,
} from "./lib/vehiclemap.js";
import { joinVehicles } from "./lib/vehicles.js";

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
/** How much less close a frame comes on a wide screen, whose map has room for the neighbourhood. */
const WIDE_ZOOM_OUT = 1;

const darkScheme = matchMedia("(prefers-color-scheme: dark)");
const theme = () => (darkScheme.matches ? THEMES.dark : THEMES.light);

/** phldetours.fyi's routes, once loaded and checked; null until then, or if they can't be used. */
let routes = null;
/** phldetours.fyi's detour starts and paths (`{starts, paths}`, their features); null until loaded, or if they can't be. */
let detours = null;
/** The Worker's last vehicles; empty until the first answer, or after a failed one. */
let vehicles = [];
/** Whether the Worker has answered for the vehicles, or failed to, at least once. */
let vehiclesPolled = false;
let fontReady = false;
/** The key of the route on view, from the address; null for the overview. */
let focus = routeParam(location.search);
/** The `direction_id` on view, from the address; null while the rider picks one. */
let direction = directionParam(location.search);
/** The route on view's lines (routeLines); null until its file is loaded, or if it can't be. */
let lines = null;
/** The route on view's directions (routeDirections); null until its file is loaded, or if it can't be. */
let directions = null;
/** The route on view's file's `detours`, unchecked (diagramSpans checks them); null until its file is loaded, or if it can't be. */
let routeDetours = null;
/** The Worker's last trips for the route on view (`{key, feed_timestamp, trips}`); null until they come, or after a failed fetch. */
let routeTrips = null;
/** The `stop_id` in the stop panel, from the address; null when the panel is closed. */
let stopId = stopParam(location.search);
/** Whether this page put the open stop in the address, so the back chevron can go back to where it was opened. */
let stopPushed = false;
/** The bus stops by id (stopEntries); null until loaded. */
let stops = null;
/** Whether `stops.geojson` couldn't be loaded or read. */
let stopsFailed = false;
/** The Worker's last arrivals at the open stop (`{stopId, feed_timestamp, arrivals}`); null until they come, or after a failed fetch. */
let stopArrivals = null;
// `Map` here is MapLibre's map.
/** Route files loaded for the panels, by key: a promise of loadRoute()'s, or of null when the file can't be read. */
const routeFiles = new globalThis.Map();
/** The settled route files' directions by key, for stopRows and the vehicle panel: null when the file can't be read. */
const fileDirections = new globalThis.Map();
/** The settled route files' detours by key, for stopRows. */
const fileDetours = new globalThis.Map();
/** The settled route files' lines (routeLines) by key, for stopLines: null when the file can't be read. */
const fileLines = new globalThis.Map();
/** The open stop's rows whose routes its map draws, once its rows are ready; else null, and the route on view's lines are drawn. */
let stopLineRows = null;
/** Each of stopLineRows' route and direction, so the map is redrawn only when they change, not on every tick. */
let stopLinePairs = null;
/** A stop to scroll the diagram to, once its direction is listed: the stop a panel row was opened from. */
let scrollTarget = null;
/** The vehicles with a live time at the open stop (stopVehicleIds); null until its rows are ready. */
let stopVehicles = null;
/** The map's view when the panel opened (`{center, zoom}`), to return to when it closes; null while it is closed. */
let viewBeforeStop = null;
/** Whether the open stop's map has been framed, or the rider moved it first: either way it isn't framed again. */
let stopFramed = false;
/** Whether the stop panel holds its rows or a note, so the sheet can fit it. */
let stopFits = false;
/** The `vehicle_id` in the vehicle panel, from the address; null when the panel is closed. */
let vehicleId = vehicleParam(location.search);
/** Whether this page put the open vehicle in the address, so the back chevron can go back to where it was opened. */
let vehiclePushed = false;
/** The Worker's last trips naming the open vehicle (`{vehicleId, feed_timestamp, trips}`); null until they come, or after a failed fetch. */
let vehicleTrips = null;
/** The open vehicle as last polled (keptVehicle()'s), so it stays at its last position once the feed drops it; null after a failed poll. */
let keptOpen = null;
/** The open vehicle: in the feed, or `gone` from it (keptVehicle); null when none is open or the feed hasn't listed it. */
const shownOpen = () => (vehicleId === null ? null : keptVehicle(vehicles, vehicleId, keptOpen));
/** Whether the vehicle panel is complete (its rows, a note, a sign with nothing under it, or a vehicle gone from the feed), so the sheet can fit it. */
let vehicleFits = false;
/** The trip the rider's stop was last seen ahead on (`{vehicleId, stopId, tripId}`, riderPin()'s `seenOn`), or null. */
let riderSeen = null;
/** The vehicle and rider's stop of a pin that says "Passed" (`{vehicleId, stopId}`), or null. */
let riderPassed = null;
/** The rider's stop's position for the followed vehicle's frame: none once the vehicle has passed it, so the map follows the vehicle alone. */
const followedStop = () => (riderPassed?.vehicleId === vehicleId && riderPassed.stopId === stopId ? null : stopPosition());
/** The open vehicle's trip on the map (vehicleLines), once it can be drawn; else null, and the stop's or route's lines are drawn. */
let vehicleDrawn = null;
/** What vehicleDrawn was worked out from, so it is worked out again only when they change, not on every tick. */
let vehicleDrawnFrom = null;
/** The map's view when the vehicle panel opened (`{center, zoom}`), to return to when it closes; null while it is closed. */
let viewBeforeVehicle = null;
/** Whether the open vehicle's map has been framed, or the rider moved it first: either way it isn't framed again. */
let vehicleFramed = false;
/** Whether the map follows the open vehicle: until the rider pans it, and again from the follow button. */
let following = true;
/**
 * The rider's location and the stops near it: null until asked for; else
 * `{state, position, accuracy, listed}`, `state` "locating", "denied",
 * "unavailable" or "fixed". A new fix keeps the last one's position and
 * stops until it settles.
 */
let nearby = null;
/** The Worker's last arrivals at the stops near the rider (`{ids, feed_timestamp, arrivals}`); null until they come, or after a failed fetch. */
let nearbyArrivals = null;
/** The vehicles as last drawn, part way through a glide included; null before any. */
let vehiclesShown = null;
/** The glide running, or null; a newer one starts from where an older one has got to. */
let glide = null;

/** The plates' sides last drawn (spreadPlates()'s), to tell when a zoom changes them; null before any. */
let plateSides = null;
/** Whether the map has been framed on the latest fix, or the rider moved it first. */
let nearbyFramed = false;
/** The closest a framing of the rider and their stops comes. */
const NEARBY_MAX_ZOOM = 17;
/** How near the rider's mark, in CSS pixels, a tap takes a new fix: its ring alone, so it doesn't steal taps from the keys under and around it. */
const RIDER_TAP = RIDER_RADIUS + RIDER_RING + RIDER_CASING;

/** The open stop's `[lon, lat]`, once stops.geojson gives it; else null. */
const stopPosition = () => (stopId === null ? null : stops?.get(stopId)?.position ?? null);

/** The routes near the rider, nearbyRoutes()'s, once fixed; else empty. */
const nearbyListed = () => nearby?.listed ?? [];

/** The key of the route opened in place in Near you, or null: one at a time. */
let nearbyOpen = null;

/** Open a route in Near you, or fold it when it is the one open. */
function toggleNearby(key) {
  nearbyOpen = nearbyOpen === key ? null : key;
  showNearbyLive();
  // The opened route's line is part of the map's style.
  redraw();
  if (nearbyOpen !== null) frameOpenedItem();
}

/**
 * Bring the rider and the opened item's stops into view, when any is
 * outside the map's clear area; a fit never zooms in past where the
 * rider has the map.
 */
function frameOpenedItem() {
  if (nearby?.position == null) return;
  const itemStops = nearbyItemStops([{ key: nearbyOpen }], fileDirections, nearby.position);
  if (itemStops.length === 0) return;
  const box = map.getContainer();
  const { top, right, bottom, left } = fitPadding();
  const clear = { top: top + PLATE_ROOM, right: right + PLATE_ROOM, bottom: bottom + map.getPadding().bottom + PLATE_ROOM, left: left + PLATE_ROOM };
  const points = [nearby.position, ...itemStops.map((s) => s.position)].map((p) => map.project(p));
  if (allInView(points, { width: box.clientWidth, height: box.clientHeight }, clear)) return;
  const out = matchMedia(WIDE).matches ? WIDE_ZOOM_OUT : 0;
  const frame = nearbyFrame(nearby.position, itemStops, { streetZoom: STREET_ZOOM, maxZoom: NEARBY_MAX_ZOOM });
  moveToFrame({ ...frame, maxZoom: Math.min(frame.maxZoom, map.getZoom() + out) }, PLATE_ROOM);
}

/** Whether there are routes near the rider to show: a fix, or a new one being taken after it. */
const nearbyShownState = () => nearby?.listed != null && (nearby.state === "fixed" || nearby.state === "locating");

/** Whether the overview shows the routes near the rider: nearbyShownState(), and no route, place, stop or vehicle open. */
const nearbyShown = () => focus === null && placeIds === null && stopId === null && vehicleId === null && nearbyShownState();

/** The `stop_id`s of the place the address names, or null. */
let placeIds = placeParam(location.search);
/** Whether this page put the open place in the address, so its chevron can go back. */
let placePushed = false;
/** The Worker's last arrivals at the place's stops (`{ids, feed_timestamp, arrivals}`); null until they come, or after a failed fetch. */
let placeArrivals = null;
/** Whether the map has been framed on the open place. */
let placeFramed = false;
/** Whether the place panel holds its stops, so the sheet can be fitted to it. */
let placeFits = false;
/** The place's stops' rows (stopRows) for its map's lines, once every route's file has settled; null until then. */
let placeLineRows = null;
/** Each of placeLineRows' route and direction, so the map is redrawn only when they change, not on every tick. */
let placeLinePairs = null;

/** The open place's stops, keyed, once stops.geojson is loaded; else empty. */
const placeSignsNow = () => (placeIds === null || stops === null ? [] : placeSigns(placeIds, stops, nearby?.position ?? null));
/** Whether the place panel is the sheet's top panel, with no stop or vehicle opened over it. */
const placeOnTop = () => placeIds !== null && stopId === null && vehicleId === null;

/** The route on view's routes.json entry and badge, or null while routes.json isn't loaded or doesn't list it. */
function focusRoute() {
  if (focus === null || routes === null) return null;
  const entry = listedOnce(routes).find((r) => r.key === focus);
  const badge = entry ? routeBadge(entry) : null;
  return badge === null ? null : { entry, badge };
}

/** The route whose detours the map draws: the open vehicle's once its trip is drawn, else the route on view, or null for all. */
const detourKey = () => vehicleDrawn?.key ?? focus;

/** Only the features of detourKey()'s route, when there is one. */
function ofFocus(features) {
  const key = detourKey();
  return key === null ? features : features.filter((f) => f.properties?.key === key);
}

/**
 * The vehicles to draw, joined to their routes: with a vehicle open, it
 * and its route's others; with a stop open, only those with a live time
 * there (none until its rows are ready); else only the route on view's,
 * when there is one. An open vehicle gone from the feed is drawn at its
 * last position.
 */
function shownVehicles() {
  const open = shownOpen();
  const joined = joinVehicles(open?.gone ? [...vehicles, open] : vehicles, routes ?? []);
  if (vehicleId !== null) {
    const open = joined.find((v) => v.vehicle_id === vehicleId);
    const key = open?.route?.key ?? null;
    if (open === undefined || key === null) return open === undefined ? [] : [open];
    return joined.filter((v) => v.route?.key === key);
  }
  if (stopId !== null) return stopVehicles === null ? [] : joined.filter((v) => stopVehicles.has(v.vehicle_id));
  return focus === null ? joined : joined.filter((v) => v.route?.key === focus);
}

/**
 * The `direction_id` on view, for the map to draw the other direction
 * paler: null while no direction is picked, the route's file isn't
 * loaded, or a panel is open (its map is the panel's, not the route's).
 */
function directionShown() {
  if (stopId !== null || vehicleId !== null || directions === null) return null;
  return directionOnView(directions, direction)?.direction_id ?? null;
}

function vehicleData(t) {
  if (!fontReady) return { type: "FeatureCollection", features: [] };
  return vehicleCollection(shownVehicles(), t, measure, Date.now() / 1000, directionShown(), vehicleId);
}

const markData = () => markCollection(ofFocus(detours.starts), new Date());
const pathData = () => pathCollection(ofFocus(detours.paths), new Date());

function styleFor(t) {
  const sources = {};
  const lineLayers = [];
  const vehicleBadge = vehicleId !== null && vehicleDrawn !== null ? badgeOf(vehicleDrawn.key) : null;
  const stopLeads = stopId !== null && stopLineRows !== null;
  const placeLeads = placeOnTop() && placeLineRows !== null;
  const nearbyLeads = nearbyShown() && nearbyOpen !== null && fileLines.get(nearbyOpen) != null;
  if (routes !== null) {
    Object.assign(sources, networkSource(`${DETOURS_DATA}/network.geojson`));
    const faint = vehicleBadge !== null || stopLeads || placeLeads || nearbyLeads ? { except: null, web: true } : focus !== null ? { except: focus, web: false } : null;
    lineLayers.push(...networkLayers(t, routes, faint));
  }
  const route = focusRoute();
  if (vehicleBadge !== null) {
    sources[VEHICLE_LINES_SOURCE] = { type: "geojson", data: vehicleDrawn.collection };
    lineLayers.push(...vehicleLineLayers(t, vehicleBadge));
  } else if (stopLeads) {
    // The route the panel was opened from stays on top where the stop's routes share a street.
    sources[STOP_LINES_SOURCE] = { type: "geojson", data: stopLines(t, stopLineRows, fileLines, focus) };
    lineLayers.push(...stopLineLayers());
  } else if (placeLeads) {
    // Every route stopping at the place, drawn as a stop's lines are.
    sources[STOP_LINES_SOURCE] = { type: "geojson", data: stopLines(t, placeLineRows, fileLines, null) };
    lineLayers.push(...stopLineLayers());
  } else if (nearbyLeads) {
    // The route opened in Near you, both directions, drawn as a stop's lines are.
    const badge = badgeOf(nearbyOpen);
    const rows = badge === null ? [] : (fileDirections.get(nearbyOpen) ?? []).map((d) => ({ key: nearbyOpen, direction_id: d.direction_id, badge }));
    sources[STOP_LINES_SOURCE] = { type: "geojson", data: stopLines(t, rows, fileLines, nearbyOpen) };
    lineLayers.push(...stopLineLayers());
  } else if (route !== null && lines !== null) {
    sources[ROUTE_SOURCE] = { type: "geojson", data: skippedPieces(lines, routeDetours, new Date()) };
    // Dashed from where the detours' own paths appear.
    lineLayers.push(...routeLayers(t, route.badge, directionShown(), VEHICLE_ZOOM));
  }
  if (detours !== null) {
    sources[PATHS_SOURCE] = { type: "geojson", data: pathData() };
    lineLayers.push(...pathLayers(t, VEHICLE_ZOOM));
  }
  const style = insertBelowLabels(baseStyle(t, GLYPHS), sources, lineLayers);
  // The marks go over the names, so a name that would cover one is left out.
  const marks = detours === null ? {} : { [MARKS_SOURCE]: { type: "geojson", data: markData() } };
  const position = stopPosition();
  const stop = position === null ? {} : { [STOP_SOURCE]: { type: "geojson", data: stopCollection(position) } };
  const signs = placeOnTop() ? placeSignsNow() : [];
  const place = signs.length === 0 ? {} : { [PLACE_SOURCE]: { type: "geojson", data: placeCollection(t, signs) } };
  const rider = nearby?.position == null ? {} : { [RIDER_SOURCE]: { type: "geojson", data: riderCollection(nearby.position, nearby.accuracy) } };
  const [riderDisc, riderRing] = nearby?.position == null ? [[], []] : [riderLayers(t).slice(0, 1), riderLayers(t).slice(1)];
  const plates = nearbyShown() ? { [NEARBY_PLATES_SOURCE]: { type: "geojson", data: plateData(t) } } : {};
  const wayStops = vehicleBadge === null ? {} : { [WAY_STOPS_SOURCE]: { type: "geojson", data: vehicleDrawn.stops } };
  // A new style (a new theme's looks, say) ends a glide where it is headed, so the glide's later frames don't bring the old looks back.
  glide = null;
  vehiclesShown = vehicleData(t);
  // A route, a stop or a vehicle's route has a handful of vehicles, so they show at every zoom.
  const vehicleZoom = focus === null && stopId === null && vehicleId === null ? VEHICLE_ZOOM : 0;
  return {
    ...style,
    sources: { ...style.sources, ...marks, ...wayStops, ...stop, ...place, ...plates, ...rider, [VEHICLES_SOURCE]: { type: "geojson", data: vehiclesShown } },
    // Under the vehicles, so a vehicle at the stop isn't hidden by its key.
    layers: [
      ...style.layers,
      ...(detours === null ? [] : markLayers(t)),
      ...(vehicleBadge === null ? [] : wayStopLayers(t, vehicleBadge)),
      ...riderDisc,
      ...(position === null ? [] : stopLayers(t)),
      ...(signs.length === 0 ? [] : placeLayers()),
      ...(nearbyShown() ? nearbyPlateLayers() : []),
      // The rider's ring over the stops' marks, so a stop at the rider's feet doesn't hide them.
      ...riderRing,
      ...vehicleLayers(vehicleZoom),
    ],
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

async function loadRoute(key) {
  await statusChecked;
  const detail = await getJson(`${DETOURS_DATA}/routes/${encodeURIComponent(key)}.json`);
  checkRouteDetail(detail, key);
  return { lines: routeLines(detail), directions: routeDirections(detail), routeDetours: detail.detours };
}

/** The bus stops by id, loaded once, the first time a stop panel opens: 2.7 MB, which the overview doesn't need. */
let stopsLoading = null;
function loadStops() {
  stopsLoading ??= statusChecked.then(() => features("stops.geojson")).then((list) => stopEntries({ features: list }));
  return stopsLoading;
}

/** The Worker's arrivals at the stops `ids` names, asked in as many requests as its MAX_STOPS needs; any failed request fails the whole. */
async function loadArrivals(ids) {
  const bodies = await Promise.all(chunked(ids).map(async (chunk) => {
    const path = `/bus/arrivals?stops=${chunk.map(encodeURIComponent).join(",")}`;
    const body = await getJson(`${WORKER}${path}`);
    if (!Array.isArray(body?.arrivals)) throw new Error(`${path} has no arrival list`);
    return body;
  }));
  return joinArrivals(bodies);
}

async function loadVehicles() {
  const body = await getJson(`${WORKER}/bus/vehicles`);
  if (!Array.isArray(body?.vehicles)) throw new Error("/bus/vehicles has no vehicle list");
  return body.vehicles;
}

async function loadVehicleTrips(id) {
  const path = `/bus/vehicles/${encodeURIComponent(id)}/trips`;
  const body = await getJson(`${WORKER}${path}`);
  if (!Array.isArray(body?.trips)) throw new Error(`${path} has no trip list`);
  return body;
}

async function loadRouteTrips(routeId) {
  const path = `/bus/routes/${encodeURIComponent(routeId)}`;
  const body = await getJson(`${WORKER}${path}`);
  if (!Array.isArray(body?.trips)) throw new Error(`${path} has no trip list`);
  return body;
}

const ROUTE_DATA_UNAVAILABLE = "Route data is unavailable right now.";
const ROUTE_LINE_UNAVAILABLE = "This route's line is unavailable right now.";
const VEHICLES_UNAVAILABLE = "Live vehicles are unavailable right now.";
const TIMES_UNAVAILABLE = "Live times are unavailable right now.";
const notices = new Set();

function setNotice(text, shown) {
  if (shown) notices.add(text);
  else notices.delete(text);
  const notice = document.getElementById("notice");
  notice.textContent = [...notices].join("\n");
  notice.hidden = notices.size === 0;
}

/** What failed to fetch live times: "route" (a route's trips), "stop" (a stop's arrivals), "place" (a place's stops'), "nearby" (the stops near the rider's), "vehicle" (a vehicle's trips). */
const timesFailed = new Set();

/** Note whether `source`'s times failed; the notice shows while any has. */
function setTimesFailed(source, failed) {
  if (failed) timesFailed.add(source);
  else timesFailed.delete(source);
  setNotice(TIMES_UNAVAILABLE, timesFailed.size > 0);
}

/** Whether `source`'s times last failed to fetch. */
const timesFailedFor = (source) => timesFailed.has(source);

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
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

function setVehicles(collection) {
  vehiclesShown = collection;
  map.getSource(VEHICLES_SOURCE)?.setData(collection);
}

/** Draw the vehicles as they are now, each that has moved gliding there (with reduced motion, a jump). */
function refreshVehicles() {
  const target = vehicleData(theme());
  const from = vehiclesShown;
  glide = null;
  if (from === null || reducedMotion.matches || !moved(from, target)) {
    setVehicles(target);
    return;
  }
  const start = performance.now();
  const run = {};
  glide = run;
  const step = () => {
    if (glide !== run) return;
    const progress = glideProgress(performance.now() - start);
    setVehicles(glideCollection(from, target, progress));
    if (progress === 1) glide = null;
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

darkScheme.addEventListener("change", redraw);

map.setMissingStyleImageResolver((id) => {
  const spec = parseImageId(id) ?? parseMarkId(id) ?? parseStopKeyId(id) ?? parseLetterKeyId(id) ?? parsePlateId(id) ?? parseWayStopId(id);
  if (spec === null || map.hasImage(id)) return;
  const ratio = window.devicePixelRatio || 1;
  map.addImage(id, paint(spec, ratio), { pixelRatio: ratio });
});

map.on("error", (e) => {
  if (e.sourceId === NETWORK_SOURCE) setNotice(ROUTE_DATA_UNAVAILABLE, true);
  console.error(e.error ?? e);
});

/** Room for fitting a route, clear of the route's field where it lies over the map (on a phone) and of the attribution. */
function fitPadding() {
  const field = document.getElementById("route-field").getBoundingClientRect();
  const box = map.getContainer().getBoundingClientRect();
  const overMap = field.height > 0 && field.right > box.left && field.bottom > box.top;
  // The attribution alone: the buttons stacked above it cover only the map's right edge.
  const credit = map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.getBoundingClientRect().height ?? 0;
  return {
    top: overMap ? field.bottom - box.top + FIT_PADDING / 2 : FIT_PADDING,
    right: FIT_PADDING,
    bottom: credit + FIT_PADDING / 2,
    left: FIT_PADDING,
  };
}

/**
 * The map's height under the sheet at rest, where the map runs under a
 * sheet narrower than it (a tablet); else 0. css/layouts.css stands the map's
 * bottom-right controls on the sheet there.
 */
function sheetCover() {
  const box = map.getContainer().getBoundingClientRect();
  const corner = map.getContainer().querySelector(".maplibregl-ctrl-bottom-right")?.getBoundingClientRect();
  return corner === undefined ? 0 : Math.max(0, Math.round(box.bottom - corner.bottom));
}

/** Keep the camera's centre and every fit clear of the sheet over the map. */
function clearOfSheet() {
  const bottom = sheetCover();
  if (map.getPadding().bottom !== bottom) map.setPadding({ top: 0, right: 0, bottom, left: 0 });
}

clearOfSheet();
addEventListener("resize", clearOfSheet);

/**
 * Fit the map to its box after the sheet moves, its top left where it was:
 * MapLibre keeps the centre, which would slide the map by half the change.
 */
function resizeKeepingTop() {
  const before = map.getCanvas().clientHeight;
  map.resize();
  const change = map.getCanvas().clientHeight - before;
  if (change !== 0) map.panBy([0, change / 2], { animate: false });
  clearOfSheet();
}

// A map the rider has moved stays where they put it: the stop's framing would undo their move.
map.on("movestart", (e) => {
  if (e.originalEvent === undefined) return;
  centreOnFix = false;
  if (stopId !== null) stopFramed = true;
  if (vehicleId !== null) vehicleFramed = true;
  if (nearbyShown()) nearbyFramed = true;
});

// A pan by the rider stops following; a zoom keeps it.
map.on("dragstart", () => {
  if (vehicleId === null || !following) return;
  following = false;
  showVehicleLive();
});

/** The square of `half` CSS pixels around `point`, as queryRenderedFeatures takes it. */
const tapBox = ({ x, y }, half) => [
  [x - half, y - half],
  [x + half, y + half],
];

/**
 * Open what a click on the map picked. With search open beside the map
 * (a wide screen), the pick closes search as a result picked in it does;
 * a click that picks nothing leaves it open.
 *
 * @param open openVehicle or openStop.
 * @param isOpen whether `id` is already open under search, so closing search is all there is to do.
 */
function openFromMap(open, id, isOpen) {
  if (document.getElementById("search").hidden) {
    open(id);
    return;
  }
  if (isOpen) {
    searchBack();
    return;
  }
  const fromSearch = history.state?.search === true;
  setSearchOpen(false);
  searchPushed = false;
  open(id, fromSearch);
}

// What a tap picks, where marks crowd a corner: what is drawn under the
// finger, top first (a vehicle, the rider's ring, a stop's plate), then
// the nearest vehicle.
map.on("click", (e) => {
  const project = (lonLat) => map.project(lonLat);
  const capsules = map.getLayer(CAPSULES_LAYER) === undefined ? null : { layers: [CAPSULES_LAYER] };
  const under = capsules === null ? [] : map.queryRenderedFeatures(e.point, capsules);
  const vehicle = tappedVehicle(under, [], e.point, project);
  if (vehicle !== null) {
    openFromMap(openVehicle, vehicle, vehicle === vehicleId);
    return;
  }
  // A tap on the rider's ring takes a new fix.
  const rider = nearby?.position == null ? null : project(nearby.position);
  if (rider !== null && Math.hypot(e.point.x - rider.x, e.point.y - rider.y) <= RIDER_TAP) {
    locate();
    return;
  }
  // Nearer stops' plates draw on top, and the first feature found is the top one.
  const plate = map.getLayer(NEARBY_PLATES_LAYER) === undefined ? undefined : map.queryRenderedFeatures(e.point, { layers: [NEARBY_PLATES_LAYER] })[0];
  if (plate !== undefined) {
    const id = plate.properties.stop_id;
    openFromMap(openStop, id, id === stopId);
    return;
  }
  if (capsules === null) return;
  const id = tappedVehicle([], map.queryRenderedFeatures(tapBox(e.point, TAP_SIZE / 2), capsules), e.point, project);
  if (id !== null) openFromMap(openVehicle, id, id === vehicleId);
});

// A pointer over what a click opens: a vehicle, the rider's ring or a stop's plate.
map.on("mousemove", (e) => {
  const rider = nearby?.position == null ? null : map.project(nearby.position);
  const layers = [CAPSULES_LAYER, NEARBY_PLATES_LAYER].filter((id) => map.getLayer(id) !== undefined);
  const over =
    (rider !== null && Math.hypot(e.point.x - rider.x, e.point.y - rider.y) <= RIDER_TAP) ||
    (layers.length > 0 && map.queryRenderedFeatures(e.point, { layers }).length > 0);
  map.getCanvas().style.cursor = over ? "pointer" : "";
});

/** The open vehicle's `[lon, lat]`, while it is in the feed with a position; else null. */
function openVehiclePosition() {
  const vehicle = vehicleId === null ? undefined : vehicles.find((v) => v.vehicle_id === vehicleId);
  return vehicle === undefined ? null : positionOf(vehicle);
}

/** Glide the map to the followed vehicle when it nears the edge of the map's clear area (nearEdge), once it has been framed. */
function followVehicle() {
  const position = openVehiclePosition();
  if (position === null || !following || !vehicleFramed || map.isMoving()) return;
  const box = map.getContainer();
  const clear = fitPadding();
  clear.bottom += map.getPadding().bottom;
  if (nearEdge(map.project(position), { width: box.clientWidth, height: box.clientHeight }, clear)) glideTo(position);
}

/**
 * Bring the followed vehicle at `position` into view: with a stop open
 * under it that the vehicle hasn't passed, frame the two together, so the
 * rider sees the vehicle coming to their stop; else centre it at the zoom
 * the rider chose.
 */
function glideTo(position) {
  const stop = followedStop();
  // In step with the vehicle's own glide, so it moves smoothly on the screen.
  const motion = { duration: GLIDE_MS, easing: glideEase };
  if (stop === null) map.easeTo({ center: position, ...motion });
  // Framed clear of the edge nearEdge watches, so the next reading doesn't frame again.
  else moveToFrame(vehicleFrame(position, stop), FOLLOW_EDGE, motion);
}

/**
 * A plate on the map holding one icon button, added to the bottom-right
 * corner, where each one added stacks above the last.
 *
 * @param className the plate's class, for css/mapbuttons.css.
 * @param icon the button's SVG, on a 24 px grid.
 */
function mapButton(className, icon) {
  const box = document.createElement("div");
  box.className = `maplibregl-ctrl map-button ${className}`;
  const button = document.createElement("button");
  button.type = "button";
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
  box.append(button);
  map.addControl({ onAdd: () => box, onRemove: () => box.remove() }, "bottom-right");
  return { box, button };
}

// The locate button: a circle with four ticks.
const locateControl = mapButton("locate", '<circle cx="12" cy="12" r="5.5"/><path d="M12 2.5v4M21.5 12h-4M12 21.5v-4M2.5 12h4"/>');
locateControl.button.setAttribute("aria-label", "Show my location");

// Set by a tap on locate: the next fix centres the map, rather than Near you framing its stops.
let centreOnFix = false;

/** Centre the map on `position`, at street scale if the map is zoomed out past the vehicles. */
const centreOn = (position) => map.easeTo({ center: position, zoom: Math.max(map.getZoom(), VEHICLE_ZOOM) });

locateControl.button.addEventListener("click", () => {
  // The vehicle followed would pull the map back from the rider at its next reading.
  if (vehicleId !== null && following) {
    following = false;
    showVehicleLive();
  }
  if (nearby?.position != null) centreOn(nearby.position);
  centreOnFix = true;
  locate();
});

/** Show whether the map is centred on the rider: the locate button's crosshair turns spruce. */
function showCentred() {
  const rider = nearby?.position == null ? null : map.project(nearby.position);
  const centred = centredOn(rider, map.project(map.getCenter()));
  locateControl.box.classList.toggle("centred", centred);
}

map.on("move", showCentred);

// The follow button: a ring with a dot.
const followControl = mapButton("follow", '<circle cx="12" cy="12" r="7.5"/><circle class="dot" cx="12" cy="12" r="3"/>');
followControl.box.hidden = true;
followControl.button.addEventListener("click", () => {
  const position = openVehiclePosition();
  following = true;
  showVehicleLive();
  if (position !== null) glideTo(position);
});

/**
 * Show the follow button while the open vehicle is in the feed, pressed
 * while it is followed, named as the panel names it.
 *
 * @param fleet the panel's "Bus 3237", or null when the panel is closed.
 */
function showFollow(fleet) {
  const shown = fleet !== null && openVehiclePosition() !== null;
  if (shown) {
    followControl.button.setAttribute("aria-label", `Follow ${fleet.charAt(0).toLowerCase()}${fleet.slice(1)}`);
    followControl.button.setAttribute("aria-pressed", String(following));
  }
  if (followControl.box.hidden === shown) followControl.box.hidden = !shown;
}

/** Frame the map on the open stop and each row's next vehicle, once (stopFrame). */
function frameStop(rows) {
  const frame = stopFrame(stopPosition(), rows, new globalThis.Map(vehicles.map((v) => [v.vehicle_id, positionOf(v)]).filter(([, p]) => p !== null)));
  if (frame === null) return;
  stopFramed = true;
  moveToFrame(frame);
}

/**
 * Frame the open vehicle, and the rider's stop under it, once: when its
 * position is in and, with a stop open, stops.geojson has settled. A
 * vehicle the feed hasn't listed isn't framed.
 */
function frameVehicle() {
  if (vehicleId === null || vehicleFramed || !vehiclesPolled) return;
  if (stopId !== null && stops === null && !stopsFailed) return;
  const vehicle = shownOpen();
  const frame = vehicle === null ? null : vehicleFrame(positionOf(vehicle), followedStop());
  if (frame === null) return;
  vehicleFramed = true;
  // Clear of the edge nearEdge watches, so following doesn't frame again at once.
  moveToFrame(frame, FOLLOW_EDGE);
}

/**
 * Move the map to stopFrame()'s, vehicleFrame()'s or nearbyFrame()'s
 * frame, with room for the stop's key.
 *
 * @param margin more room on every side of a frame's bounds, in CSS pixels.
 * @param motion the move's `duration` and `easing`, MapLibre's by default.
 */
function moveToFrame(frame, margin = 0, motion = {}) {
  const out = matchMedia(WIDE).matches ? WIDE_ZOOM_OUT : 0;
  if (frame.bounds === undefined) {
    map.easeTo({ center: frame.center, zoom: frame.zoom - out, ...motion });
    return;
  }
  // Room up and to the right for the key on its leader; on every side for a centred frame, so its middle stays the clear area's.
  const { top, right, bottom, left } = fitPadding();
  const key = KEY_OFFSET + KEY_SIDE / 2;
  const even = frame.centred === true ? key : 0;
  const padding = { top: top + key + margin, right: right + key + margin, bottom: bottom + even + margin, left: left + even + margin };
  map.fitBounds(frame.bounds, { padding, maxZoom: frame.maxZoom - out, ...motion });
}

/** This page's address with the query `search`, keeping the map's hash. */
const address = (search) => `${location.pathname}${search}${location.hash}`;

/**
 * Show the route named in the address, or the overview: the route's field,
 * its lines and directions once loaded, and the map fitted to it.
 */
function showFocus() {
  lines = null;
  directions = null;
  routeDetours = null;
  routeTrips = null;
  setNotice(ROUTE_LINE_UNAVAILABLE, false);
  setTimesFailed("route", false);
  const route = focusRoute();
  showRoute(route === null ? null : { ...route.badge, name: route.entry.long_name ?? null, note: routeNote(route.entry.key, route.badge.faded) });
  showDirection();
  redraw();
  if (route === null) return;
  const bounds = routeBounds(route.entry);
  // Under an open stop, the route's view is where closing the stop returns to.
  if (bounds !== null && stopId !== null) viewBeforeStop = map.cameraForBounds(bounds, { padding: fitPadding() }) ?? viewBeforeStop;
  else if (bounds !== null) map.fitBounds(bounds, { padding: fitPadding() });
  if (route.badge.faded) return;
  refreshTimes();
  const key = focus;
  loadRoute(key).then(
    (loaded) => {
      // The rider may have moved on to another route meanwhile.
      if (focus !== key) return;
      ({ lines, directions, routeDetours } = loaded);
      showDirection();
      redraw();
    },
    (error) => {
      console.error(error);
      if (focus === key) setNotice(ROUTE_LINE_UNAVAILABLE, true);
    },
  );
}

/** The route on view's directions in the sheet, once loaded: the one the address names, or the ones to pick from. */
function showDirection() {
  const route = focusRoute();
  if (route === null || directions === null) {
    showDirections(null);
    return;
  }
  if (direction !== null && directionOnView(directions, direction) === null) {
    // A direction the route doesn't list opens the choice, rather than a direction that may not exist.
    direction = null;
    history.replaceState(null, "", address(withDirection(location.search, null)));
  }
  const onView = directionOnView(directions, direction);
  showDirections({ directions, onView, color: route.badge.color });
  showDiagramDetours();
  showTimes();
  if (scrollTarget !== null && onView !== null) {
    scrollToStop(scrollTarget);
    scrollTarget = null;
  }
}

/** The direction on view's times and vehicles, and the panels', after their data changes or a second passes. */
function showLive() {
  showTimes();
  showVehiclesOnDiagram();
  showStopLive();
  showPlaceLive();
  showVehicleLive();
  showNearbyLive();
}

/** The detours in effect now on the direction on view's diagram. */
function showDiagramDetours() {
  if (directions === null) return;
  const onView = directionOnView(directions, direction);
  if (onView === null) return;
  showDetours(diagramSpans(routeDetours, onView, new Date()));
  showVehiclesOnDiagram();
}

/** Fetch the route on view's trips from the Worker, when it has a line and is in the live feed, and show its times. */
async function refreshTimes() {
  const route = focusRoute();
  if (route === null || route.badge.faded || route.entry.feed !== "bus" || NO_LIVE_DATA.has(route.entry.key)) return;
  const key = focus;
  try {
    const body = await loadRouteTrips(route.entry.route_id);
    // The rider may have moved on to another route meanwhile.
    if (focus !== key) return;
    routeTrips = { key, feed_timestamp: body.feed_timestamp, trips: body.trips };
    setTimesFailed("route", false);
  } catch (error) {
    console.error(error);
    if (focus !== key) return;
    // An old time is a wrong one, so the times go rather than stay.
    routeTrips = null;
    setTimesFailed("route", true);
  }
  showLive();
}

/** The times of the direction on view's stops, counted against the clock now. */
function showTimes() {
  if (routeTrips === null || routeTrips.key !== focus || directions === null) {
    showStopTimes(null, null);
    return;
  }
  const onView = directionOnView(directions, direction);
  if (onView === null) return;
  const now = Date.now() / 1000;
  const next = nextTimes(routeTrips.trips, onView.direction_id, now);
  const there = stopsWithVehicle(vehicles, focusRoute().entry.route_id, onView, now);
  showStopTimes((id) => stopLabel(next, id, now, there.has(id)), ageLabel(routeTrips.feed_timestamp, now));
}

/** The route on view's vehicles on its direction's diagram, where their positions and trips place them. */
function showVehiclesOnDiagram() {
  const onView = directions === null ? null : directionOnView(directions, direction);
  if (onView === null) return;
  if (!fontReady || routeTrips === null || routeTrips.key !== focus) {
    showDiagramVehicles([], []);
    return;
  }
  const t = theme();
  const now = Date.now() / 1000;
  const spans = diagramSpans(routeDetours, onView, new Date());
  const routeId = focusRoute().entry.route_id;
  const placed = [];
  for (const vehicle of shownVehicles()) {
    const place = stopPlace(vehicle, routeId, onView, now) ?? placeVehicle(vehicle, routeTrips.trips, onView, spans);
    if (place !== null) {
      placed.push({ place, vehicle_id: vehicle.vehicle_id, capsule: capsuleSpec(vehicle, t, { page: t.sheet, edge: t.sheet }, now) });
    }
  }
  showDiagramVehicles(placed, spans);
}

/** The stop panel's route keys, once the stop and routes.json are loaded; null until then. */
function stopKeys() {
  if (stopId === null || stops === null || routes === null) return null;
  const arrivals = stopArrivals?.stopId === stopId ? stopArrivals.arrivals : [];
  return stopRouteKeys({ stopId, entry: stops.get(stopId) ?? null, arrivals, routes });
}

/** Load the file of each route `keys` names not loaded yet, and draw the panels again as each settles. */
function loadRouteFiles(keys) {
  for (const key of keys) {
    if (routeFiles.has(key)) continue;
    const loading = loadRoute(key).catch((error) => {
      console.error(error);
      return null;
    });
    routeFiles.set(key, loading);
    loading.then((loaded) => {
      fileDirections.set(key, loaded?.directions ?? null);
      fileLines.set(key, loaded?.lines ?? null);
      if (loaded !== null) fileDetours.set(key, loaded.routeDetours);
      showStopLive();
      showPlaceLive();
      showVehicleLive();
      showNearbyLive();
      if (nearbyListed().some((r) => r.key === key)) refreshNearbyArrivals();
    });
  }
}

const loadStopRoutes = () => loadRouteFiles(stopKeys() ?? []);

/** Fit the sheet to the panel on top, once it holds its rows or a note, and give the map the rest. */
function fitPanels() {
  const id = vehicleId !== null ? (vehicleFits ? "vehicle-panel" : null)
    : stopId !== null ? (stopFits ? "stop-panel" : null)
    : placeIds !== null && placeFits ? "place-panel" : null;
  if (!fitSheet(id)) return;
  map.resize();
  clearOfSheet();
}

/** Show the stop panel (showStopPanel's `view`) in a sheet fitted to it, and the map in the rest. */
function showPanel(view) {
  showStopPanel(view);
  stopFits = view !== null && (view.rows !== null || view.note !== null);
  fitPanels();
}

/**
 * Draw the stop panel from what is loaded, counted against the clock now;
 * or hide it when no stop is open.
 */
function showStopLive() {
  if (stopId === null) {
    showPanel(null);
    return;
  }
  const entry = stops?.get(stopId) ?? null;
  // Until the stop is loaded nothing is said about access; a stop whose access is missing says it isn't known.
  const wheelchair = entry === null ? true : entry.wheelchair;
  const base = { name: entry?.name ?? null, letter: null, wheelchair, age: null, rows: null, note: null };
  if (stopsFailed) {
    showPanel({ ...base, note: "This stop's details are unavailable right now." });
    return;
  }
  const keys = stopKeys();
  // Rows wait for every route's file, so a row doesn't change direction as they come.
  if (keys === null || !keys.every((key) => fileDirections.has(key))) {
    showPanel(base);
    return;
  }
  const known = stopArrivals !== null && stopArrivals.stopId === stopId;
  const now = Date.now() / 1000;
  const positioned = new Set(vehicles.filter((v) => positionOf(v) !== null).map((v) => v.vehicle_id));
  // Redrawn every second, so a detour starting or ending shows within one.
  const rows = stopRows({
    stopId,
    position: entry?.position ?? null,
    keys,
    routes,
    directions: fileDirections,
    detours: fileDetours,
    arrivals: known ? stopArrivals.arrivals : [],
    positioned,
    now: new Date(),
  });
  // The feed's age says nothing about routes it doesn't carry.
  const live = known && rows.some((row) => !NO_LIVE_DATA.has(row.key));
  showPanel({
    ...base,
    age: live ? ageLabel(stopArrivals.feed_timestamp, now) : null,
    rows: rows.map((row) => ({ row, display: rowDisplay(row, now, known) })),
    note: rows.length === 0 ? "No routes are listed for this stop." : null,
  });
  showStopMap(rows, known || timesFailedFor("stop"));
}

/**
 * The open stop's routes and vehicles on the map, and its framing once the
 * times and positions it needs are in.
 *
 * @param settled whether the stop's arrivals have come or failed.
 */
function showStopMap(rows, settled) {
  // Sorted, since rows reorder as their times change.
  const pairs = rows.map((row) => `${row.key} ${row.direction_id}`).sort().join(",");
  if (pairs !== stopLinePairs) {
    stopLinePairs = pairs;
    stopLineRows = rows;
    redraw();
  }
  const ids = stopVehicleIds(rows);
  if (stopVehicles === null || ids.size !== stopVehicles.size || [...ids].some((id) => !stopVehicles.has(id))) {
    stopVehicles = ids;
    refreshVehicles();
  }
  // Under an open vehicle the map is the vehicle's.
  if (vehicleId === null && !stopFramed && settled && vehiclesPolled && stopPosition() !== null) frameStop(rows);
}

/** Fetch the open stop's arrivals from the Worker, then load any route they add and draw the panel. */
async function refreshArrivals() {
  if (stopId === null) return;
  const id = stopId;
  try {
    const body = await loadArrivals([id]);
    // The rider may have closed the panel or opened another stop meanwhile.
    if (stopId !== id) return;
    stopArrivals = { stopId: id, feed_timestamp: body.feed_timestamp, arrivals: body.arrivals };
    setTimesFailed("stop", false);
  } catch (error) {
    console.error(error);
    if (stopId !== id) return;
    // An old time is a wrong one, so the times go rather than stay.
    stopArrivals = null;
    setTimesFailed("stop", true);
  }
  loadStopRoutes();
  showStopLive();
}

/** Open the stop named in the address, or close the panel: load what it needs and draw it. */
function showStop() {
  stopArrivals = null;
  stopVehicles = null;
  stopFramed = false;
  stopLineRows = null;
  stopLinePairs = null;
  if (stopId === null) {
    setTimesFailed("stop", false);
    showStopLive();
    if (viewBeforeStop !== null) {
      redraw();
      map.easeTo(viewBeforeStop);
      viewBeforeStop = null;
    }
    return;
  }
  // Another stop opened over this one keeps the view from before the first.
  viewBeforeStop ??= { center: map.getCenter(), zoom: map.getZoom() };
  showStopLive();
  redraw();
  refreshArrivals();
  const id = stopId;
  loadStops().then(
    (loaded) => {
      stops = loaded;
      if (stopId !== id) return;
      // The stop's mark, now its position is known.
      redraw();
      if (!stops.has(id)) {
        // A stop stops.geojson doesn't list closes the panel, rather than showing a stop that may not exist.
        closeStopInPlace();
        return;
      }
      loadStopRoutes();
      showStopLive();
    },
    (error) => {
      console.error(error);
      stopsFailed = true;
      showStopLive();
    },
  );
}

/** Close the panel without a history entry: the stop goes from the address. */
function closeStopInPlace() {
  stopId = null;
  stopPushed = false;
  history.replaceState(null, "", address(withStop(location.search, null)));
  showStop();
}

/**
 * Open the stop `id` from a route's diagram: put it in the address beside the route.
 *
 * @param replace whether the current history entry becomes the stop's, as search's does when the stop is picked beside it.
 */
function openStop(id, replace = false) {
  if (id === stopId) return;
  stopId = id;
  stopPushed = true;
  history[replace ? "replaceState" : "pushState"](null, "", address(withStop(location.search, id)));
  showStop();
}

/** The back chevron: back to where the panel was opened, or, when it was opened from a link, close it in place. Returns whether it went back in history. */
function stopBack() {
  const pushed = stopPushed;
  if (pushed) history.back();
  else closeStopInPlace();
  return pushed;
}

/** The route keys of each of the place's stops, by `stop_id`, once routes.json is loaded; null until then. */
function placeKeys(signs) {
  if (routes === null) return null;
  const arrivals = placeArrivals !== null && placeArrivals.ids === placeIds?.join(",") ? placeArrivals.arrivals : [];
  return new globalThis.Map(signs.map((s) => [s.stop_id, stopRouteKeys({ stopId: s.stop_id, entry: stops.get(s.stop_id) ?? null, arrivals, routes })]));
}

const loadPlaceRoutes = () => loadRouteFiles([...(placeKeys(placeSignsNow())?.values() ?? [])].flat());

/** Show the place panel in a sheet fitted to it, and the map in the rest. */
function showPlace(view) {
  showPlacePanel(view);
  placeFits = view !== null && (view.stops !== null || view.note !== null);
  fitPanels();
}

/** Draw the place panel from what is loaded, counted against the clock now; or hide it when no place is open. */
function showPlaceLive() {
  if (placeIds === null) {
    showPlace(null);
    return;
  }
  const base = { title: null, facts: null, stops: null, note: null };
  if (stopsFailed) {
    showPlace({ ...base, note: "This place's stops are unavailable right now." });
    return;
  }
  if (stops === null) {
    showPlace(base);
    return;
  }
  const signs = placeSignsNow();
  const keys = placeKeys(signs);
  const known = placeArrivals !== null && placeArrivals.ids === placeIds.join(",");
  const now = Date.now() / 1000;
  const positioned = new Set(vehicles.filter((v) => positionOf(v) !== null).map((v) => v.vehicle_id));
  let live = false;
  const lineRows = [];
  const shown = signs.map((sign) => {
    const stopKeys = keys?.get(sign.stop_id) ?? null;
    const view = { stop_id: sign.stop_id, letter: sign.letter, name: sign.name, distance: sign.metres === null ? null : distanceLabel(sign.metres), rows: null, note: null };
    // Rows wait for every route's file, so a row doesn't change direction as they come.
    if (stopKeys === null || !stopKeys.every((key) => fileDirections.has(key))) return view;
    const rows = stopRows({
      stopId: sign.stop_id,
      position: sign.position,
      keys: stopKeys,
      routes,
      directions: fileDirections,
      detours: fileDetours,
      arrivals: known ? placeArrivals.arrivals : [],
      positioned,
      now: new Date(),
    });
    // The feed's age says nothing about routes it doesn't carry.
    live ||= known && rows.some((row) => !NO_LIVE_DATA.has(row.key));
    lineRows.push(...rows);
    if (rows.length === 0) return { ...view, note: "No routes are listed for this stop." };
    // A place shows the next time and the one after; the stop's own panel has the rest.
    return { ...view, rows: rows.map((row) => { const d = rowDisplay(row, now, known); return { row, display: { ...d, later: d.later.slice(0, 1) } }; }) };
  });
  const count = `${signs.length} ${signs.length === 1 ? "stop" : "stops"}`;
  showPlace({
    ...base,
    title: placeTitle(signs),
    facts: live ? `${count} · ${ageLabel(placeArrivals.feed_timestamp, now)}` : count,
    stops: shown,
  });
  // Sorted, since rows reorder as their times change.
  const pairs = [...new Set(lineRows.map((row) => `${row.key} ${row.direction_id}`))].sort().join(",");
  if (pairs !== placeLinePairs) {
    placeLinePairs = pairs;
    // None yet leaves the network as it is, rather than faded under no lines.
    placeLineRows = lineRows.length === 0 ? null : lineRows;
    redraw();
  }
  if (placeOnTop() && !placeFramed) {
    const frame = placeFrame(signs);
    if (frame !== null) {
      placeFramed = true;
      moveToFrame(frame);
    }
  }
}

/** Fetch the place's arrivals from the Worker, then load any route they add and draw the panel. */
async function refreshPlaceArrivals() {
  if (placeIds === null) return;
  const ids = placeIds.join(",");
  try {
    const body = await loadArrivals(placeIds);
    // The rider may have closed the place or opened another meanwhile.
    if (placeIds?.join(",") !== ids) return;
    placeArrivals = { ids, feed_timestamp: body.feed_timestamp, arrivals: body.arrivals };
    setTimesFailed("place", false);
  } catch (error) {
    console.error(error);
    if (placeIds?.join(",") !== ids) return;
    // An old time is a wrong one, so the times go rather than stay.
    placeArrivals = null;
    setTimesFailed("place", true);
  }
  loadPlaceRoutes();
  showPlaceLive();
}

/** Open the place named in the address, or close it: load what it needs and draw it. */
function showPlaceView() {
  placeArrivals = null;
  placeFramed = false;
  placeLineRows = null;
  placeLinePairs = null;
  setTimesFailed("place", false);
  showPlaceLive();
  redraw();
  if (placeIds === null) return;
  refreshPlaceArrivals();
  const ids = placeIds;
  loadStops().then(
    (loaded) => {
      stops = loaded;
      if (placeIds !== ids) return;
      if (placeSignsNow().length === 0) {
        // Stops stops.geojson doesn't list close the place, rather than showing stops that may not exist.
        closePlaceInPlace();
        return;
      }
      // The keys, now their positions are known.
      redraw();
      loadPlaceRoutes();
      showPlaceLive();
    },
    (error) => {
      console.error(error);
      stopsFailed = true;
      showPlaceLive();
    },
  );
}

/** Close the place without a history entry: it goes from the address. */
function closePlaceInPlace() {
  placeIds = null;
  placePushed = false;
  history.replaceState(null, "", address(withPlace(location.search, null)));
  showPlaceView();
}

/** The place's back chevron: back to where it was opened, or, when it was opened from a link, close it in place. Returns whether it went back in history. */
function placeBack() {
  const pushed = placePushed;
  if (pushed) history.back();
  else closePlaceInPlace();
  return pushed;
}

/** Clear the place when a route opens in its stead; returns the `location.search` without it. */
function dropPlace(search) {
  if (placeIds === null) return search;
  placeIds = null;
  placePushed = false;
  showPlaceView();
  return withPlace(search, null);
}

/** A panel row: the route's view in the row's direction, at the stop. */
function openStopRow(key, id) {
  const from = stopId;
  stopId = null;
  stopPushed = false;
  const routeChanged = key !== focus;
  focus = key;
  direction = id;
  scrollTarget = from;
  history.pushState(null, "", address(withStop(withDirection(withRoute(dropPlace(location.search), key), id), null)));
  showStop();
  if (routeChanged) showFocus();
  else showDirection();
}

/** Put the route `key` (or null, for the overview) in the address, and show it. */
function openRoute(key) {
  if (key === focus) return;
  focus = key;
  direction = null;
  history.pushState(null, "", address(withRoute(key === null ? location.search : dropPlace(location.search), key)));
  showFocus();
}

/** Put the direction `id` in the address, list its stops, and draw the other direction paler. */
function openDirection(id) {
  if (id === direction) return;
  direction = id;
  history.pushState(null, "", address(withDirection(location.search, id)));
  showDirection();
  redraw();
}

/** Show the vehicle panel (showVehiclePanel's `view`) in a sheet fitted to it, and the map in the rest. */
function showVehicleView(view) {
  showVehiclePanel(view);
  showFollow(view?.fleet ?? null);
  vehicleFits = view !== null && (view.diagram !== null || view.note !== null || Boolean(view.sign?.plain) || view.gone === true);
  fitPanels();
  // Once the sheet fits the panel, so the map doesn't change size under the frame.
  if (vehicleFits) frameVehicle();
}

/**
 * Draw the vehicle panel from what is loaded, counted against the clock
 * now; or hide it when no vehicle is open.
 */
function showVehicleLive() {
  if (vehicleId === null) {
    showVehicleView(null);
    return;
  }
  const waiting = { sign: null, fleet: `Vehicle ${vehicleId}`, age: null, capsule: null, pinned: null, diagram: null, note: null };
  if (!vehiclesPolled || routes === null) {
    showVehicleView(waiting);
    return;
  }
  showVehicleMap();
  const vehicle = shownOpen();
  if (vehicle === null) {
    showVehicleView({ ...waiting, note: "This vehicle isn't in the live feed right now." });
    return;
  }
  const key = vehicleSign(vehicle, routes, null).key;
  if (key !== null) loadRouteFiles([key]);
  // The sign and rows wait for the route's file, so the direction and the stops' names don't change as it comes.
  if (key !== null && !fileDirections.has(key)) {
    showVehicleView(waiting);
    return;
  }
  const directions = key === null ? null : fileDirections.get(key);
  const { badge, direction, fleet } = vehicleSign(vehicle, routes, directions);
  const now = Date.now() / 1000;
  const t = theme();
  const [joined] = joinVehicles([vehicle], routes);
  const capsule = fontReady ? capsuleSpec(joined, t, { page: t.sheet, edge: t.sheet }, now) : null;
  const view = {
    // The sign's plate shows through the ring's disc.
    sign: { badge, direction, ringed: capsule === null ? null : ringedSpec(capsule, t.ink, "transparent") },
    fleet,
    age: positionLabel(vehicle.timestamp, now).text,
    capsule,
    pinned: null,
    diagram: null,
    note: null,
  };
  if (vehicle.trip_id === null) view.sign.plain = { title: fleet, under: "No trip listed" };
  if (vehicle.gone) {
    // Its times go, since nothing updates them.
    showVehicleView({ ...view, age: "No longer in the live feed", gone: true });
    return;
  }
  if (vehicle.trip_id === null) {
    showVehicleView(view);
    return;
  }
  if (vehicleTrips === null || vehicleTrips.vehicleId !== vehicleId) {
    showVehicleView(view);
    return;
  }
  const { trips, feed_timestamp } = vehicleTrips;
  // A next trip may be on another route, whose file names its direction and stops.
  const keys = [...new Set(trips.map((trip) => tripKey(trip, routes)).filter((k) => k !== null))];
  loadRouteFiles(keys);
  if (!keys.every((k) => fileDirections.has(k))) {
    showVehicleView(view);
    return;
  }
  // The stop panel under this one is the rider's stop.
  const diagram = vehicleDiagram({ vehicle, trips, feedTime: feed_timestamp, routes, directions: fileDirections, stops, riderStop: stopId });
  const seen = riderSeen?.vehicleId === vehicleId && riderSeen.stopId === stopId ? riderSeen.tripId : null;
  const { pin, seenOn } = riderPin({ diagram, tripId: vehicle.trip_id, riderStop: stopId, name: stops?.get(stopId)?.name ?? null, seenOn: seen });
  riderSeen = seenOn === null ? null : { vehicleId, stopId, tripId: seenOn };
  riderPassed = pin?.passed === true ? { vehicleId, stopId } : null;
  view.pinned = pin === null ? null : { name: pin.name, label: tripStopLabel(pin, now), passed: pin.passed, listed: pin.rider === true };
  if (diagram === null) {
    showVehicleView({ ...view, note: "No live times for this trip right now." });
    return;
  }
  if (diagram.rows.length === 0) {
    showVehicleView({ ...view, note: "No stops ahead are listed for this trip." });
    return;
  }
  const labelled = (rows) => rows.map((row) => ({ ...row, label: tripStopLabel(row, now) }));
  const next =
    diagram.next === null ? null : (
      {
        color: badgeOf(diagram.next.key)?.color ?? null,
        turn: {
          ...diagram.next.turn,
          leaves: diagram.next.turn.leaves === null ? null : { ...diagram.next.turn.leaves, clock: diagram.next.turn.leaves.at === null ? null : clockTime(diagram.next.turn.leaves.at) },
        },
        rows: labelled(diagram.next.rows),
      }
    );
  showVehicleView({ ...view, diagram: { rows: labelled(diagram.rows), next, later: diagram.later } });
}

/**
 * The open vehicle's trip on the map (vehicleLines), worked out again
 * only when the vehicles, its trips, routes.json or the route files
 * loaded change. The map is restyled when the route or direction drawn
 * changes, else only the lines' data is replaced.
 */
function showVehicleMap() {
  const from = [vehicles, keptOpen, vehicleTrips, routes, fileLines.size, stopId];
  if (vehicleDrawnFrom !== null && from.every((x, i) => x === vehicleDrawnFrom[i])) return;
  vehicleDrawnFrom = from;
  const vehicle = shownOpen();
  const ready = vehicle !== null && routes !== null && vehicleTrips?.vehicleId === vehicleId;
  const drawn = !ready
    ? null
    : vehicleLines({
        vehicle,
        trips: vehicleTrips.trips,
        feedTime: vehicleTrips.feed_timestamp,
        routes,
        directions: fileDirections,
        lines: fileLines,
        detours: fileDetours,
        now: new Date(),
        riderStop: stopId,
      });
  const restyle = drawn?.key !== vehicleDrawn?.key || drawn?.direction_id !== vehicleDrawn?.direction_id;
  vehicleDrawn = drawn;
  if (restyle) redraw();
  else if (drawn !== null) {
    map.getSource(VEHICLE_LINES_SOURCE)?.setData(drawn.collection);
    map.getSource(WAY_STOPS_SOURCE)?.setData(drawn.stops);
  }
}

/** The badge of the route `key`, or null when routes.json isn't loaded or doesn't list it once with a label. */
function badgeOf(key) {
  if (key === null || routes === null) return null;
  const entry = listedOnce(routes).find((r) => r.key === key);
  return entry ? routeBadge(entry) : null;
}

/** Fetch the trips naming the open vehicle from the Worker, and draw the panel. */
async function refreshVehicleTrips() {
  if (vehicleId === null) return;
  const id = vehicleId;
  try {
    const body = await loadVehicleTrips(id);
    // The rider may have closed the panel or opened another vehicle meanwhile.
    if (vehicleId !== id) return;
    vehicleTrips = { vehicleId: id, feed_timestamp: body.feed_timestamp, trips: body.trips };
    setTimesFailed("vehicle", false);
  } catch (error) {
    console.error(error);
    if (vehicleId !== id) return;
    // An old time is a wrong one, so the times go rather than stay.
    vehicleTrips = null;
    setTimesFailed("vehicle", true);
  }
  showVehicleLive();
}

/** The take-over running, or null; a newer one stops an older one. */
let takeover = null;
/** The vehicle last followed, whose mark shrinks back as following stops. */
let lastLead = null;

/** Let the followed vehicle's mark grow into its ring and the others shrink to dots, or the reverse. */
function startTakeover(opening, id) {
  const setSize = (size) => {
    for (const layer of [CAPSULES_LAYER, NOSES_LAYER]) {
      if (map.getLayer(layer) !== undefined) map.setLayoutProperty(layer, "icon-size", size);
    }
  };
  takeover = null;
  if (id === null || reducedMotion.matches) {
    // One cut short mustn't leave the marks half-way.
    setSize(1);
    return;
  }
  const start = performance.now();
  const run = {};
  takeover = run;
  const step = () => {
    if (takeover !== run) return;
    // Set each frame, since a redraw puts the layers back at their usual size.
    const size = takeoverSize(performance.now() - start, opening, id);
    setSize(size);
    if (size === 1) takeover = null;
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Open the vehicle named in the address, or close the panel: load what it needs and draw it. */
function showVehicle() {
  vehicleTrips = null;
  vehicleDrawn = null;
  vehicleDrawnFrom = null;
  vehicleFramed = false;
  following = true;
  // The vehicles shown and the lines leading change with the panel.
  redraw();
  startTakeover(vehicleId !== null, vehicleId ?? lastLead);
  lastLead = vehicleId;
  if (vehicleId === null) {
    setTimesFailed("vehicle", false);
    showVehicleLive();
    if (viewBeforeVehicle !== null) {
      // A stop under the vehicle not yet framed frames itself (showStopMap), so the map moves once.
      if (stopId !== null && !stopFramed) showStopLive();
      else map.easeTo(viewBeforeVehicle);
      viewBeforeVehicle = null;
    }
    return;
  }
  // Another vehicle opened over this one keeps the view from before the first.
  viewBeforeVehicle ??= { center: map.getCenter(), zoom: map.getZoom() };
  showVehicleLive();
  refreshVehicleTrips();
  // Names a stop the route's file doesn't list.
  loadStops().then(
    (loaded) => {
      stops = loaded;
      showVehicleLive();
    },
    (error) => console.error(error),
  );
}

/**
 * Follow the vehicle `id`: put it in the address beside what is open.
 *
 * @param replace whether the current history entry becomes the vehicle's, as search's does when the vehicle is picked beside it.
 */
function openVehicle(id, replace = false) {
  if (id === vehicleId) return;
  vehicleId = id;
  vehiclePushed = true;
  history[replace ? "replaceState" : "pushState"](null, "", address(withVehicle(location.search, id)));
  showVehicle();
}

/** Close the vehicle panel without a history entry: the vehicle goes from the address. */
function closeVehicleInPlace() {
  vehicleId = null;
  vehiclePushed = false;
  history.replaceState(null, "", address(withVehicle(location.search, null)));
  showVehicle();
}

/** The vehicle panel's back chevron: back to where it was opened, or, when it was opened from a link, close it in place. Returns whether it went back in history. */
function vehicleBack() {
  const pushed = vehiclePushed;
  if (pushed) history.back();
  else closeVehicleInPlace();
  return pushed;
}

/** The stops Near you's routes read times at, so far as their files have loaded. */
const nearbyStopsLoaded = () => (nearby?.position == null ? [] : nearbyItemStops(nearbyListed(), fileDirections, nearby.position));

/** Those stops' `stop_id`s, joined, so arrivals for an older list aren't shown against a newer one. */
const nearbyIds = () => nearbyStopsLoaded().map((s) => s.stop_id).join(",");

/** Whether every listed route's file has loaded or failed. */
const nearbyFilesSettled = () => nearbyListed().every((r) => fileDirections.has(r.key));

/** Note that the location can't be had: "denied" or "unavailable". */
function locationFailed(reason) {
  centreOnFix = false;
  nearby = { position: null, accuracy: null, listed: null, ...nearby, state: reason };
  showNearbyLive();
  redraw();
}

/** Ask for the rider's location (the browser prompts the first time), then list the routes near it and frame their stops. */
function locate() {
  if (!("geolocation" in navigator)) {
    locationFailed("unavailable");
    return;
  }
  nearby = { position: null, accuracy: null, listed: null, ...nearby, state: "locating" };
  showNearbyLive();
  navigator.geolocation.getCurrentPosition(
    (fix) => {
      const position = [fix.coords.longitude, fix.coords.latitude];
      loadStops().then(
        (loaded) => {
          stops = loaded;
          nearby = { state: "fixed", position, accuracy: fix.coords.accuracy, listed: nearbyRoutes(loaded, position) };
          nearbyFramed = centreOnFix;
          if (centreOnFix) centreOn(position);
          centreOnFix = false;
          showCentred();
          loadNearbyRoutes();
          redraw();
          showNearbyLive();
          refreshNearbyArrivals();
        },
        (error) => {
          console.error(error);
          stopsFailed = true;
          locationFailed("unavailable");
        },
      );
    },
    (error) => {
      console.error(error);
      locationFailed(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable");
    },
    // A fix half a minute old is still the rider's corner.
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 },
  );
}

const loadNearbyRoutes = () => loadRouteFiles(nearbyListed().map((r) => r.key));

/**
 * Fetch the arrivals at the stops Near you's routes read times at, in one
 * request, once every listed route's file has settled, so the list's
 * times come at once rather than a request per file; then draw the list.
 */
async function refreshNearbyArrivals() {
  if (!nearbyFilesSettled()) return;
  const ids = nearbyIds();
  if (ids === "") return;
  try {
    const body = await loadArrivals(nearbyStopsLoaded().map((s) => s.stop_id));
    // A new fix may have listed other stops meanwhile.
    if (nearbyIds() !== ids) return;
    nearbyArrivals = { ids, feed_timestamp: body.feed_timestamp, arrivals: body.arrivals };
    setTimesFailed("nearby", false);
  } catch (error) {
    console.error(error);
    if (nearbyIds() !== ids) return;
    // An old time is a wrong one, so the times go rather than stay.
    nearbyArrivals = null;
    setTimesFailed("nearby", true);
  }
  showNearbyLive();
}

/** Near you's route items from what is loaded, counted against the clock now; empty until there is a fix and routes.json. */
function nearbyItemsNow() {
  if (nearby?.position == null || nearby.listed == null || routes === null) return [];
  const known = nearbyArrivals !== null && nearbyArrivals.ids === nearbyIds();
  return nearbyItems({
    listed: nearby.listed,
    position: nearby.position,
    routes,
    directions: fileDirections,
    detours: fileDetours,
    arrivals: known ? nearbyArrivals.arrivals : [],
    timesKnown: known,
    positioned: new Set(vehicles.filter((v) => positionOf(v) !== null).map((v) => v.vehicle_id)),
    now: new Date(),
  });
}

/** The map's plates for the routes near the rider, while the overview shows them and the plates' font has loaded; else none. */
function plateData(t) {
  if (!nearbyShown() || !fontReady) return { type: "FeatureCollection", features: [] };
  const [items, listed] = [nearbyItemsNow(), nearbyStopsLoaded()];
  const plain = nearbyPlates(t, items, listed, nearby.position, nearbyOpen);
  // Spread at the map's zoom now, the plates drawn on top placed first.
  const plates = [...plain.features]
    .sort((a, b) => b.properties.order - a.properties.order)
    .map(({ geometry, properties }) => {
      const { badges, more } = parsePlateId(properties.image);
      return { stop_id: properties.stop_id, point: map.project(geometry.coordinates), size: plateSize(badges.map((b) => b.label), more, measure) };
    });
  plateSides = spreadPlates(plates, map.project(nearby.position));
  return nearbyPlates(t, items, listed, nearby.position, nearbyOpen, plateSides);
}

// A zoom changes how close plates sit on the screen, so it can change their sides.
map.on("zoomend", () => {
  if (!nearbyShown() || plateSides === null) return;
  const before = JSON.stringify([...plateSides]);
  const data = plateData(theme());
  if (JSON.stringify([...plateSides]) !== before) map.getSource(NEARBY_PLATES_SOURCE)?.setData(data);
});

/** Draw the Near you section from what is loaded, counted against the clock now, and frame the map on a new fix. */
function showNearbyLive() {
  if (nearby === null) {
    showNearby({ state: "offer", items: [], open: null });
    return;
  }
  // A new fix keeps showing the last one's routes until it settles.
  if (!nearbyShownState()) {
    showNearby({ state: nearby.state, items: [], open: null });
    return;
  }
  if (nearby.listed.length === 0) {
    showNearby({ state: "none", items: [], open: null });
    return;
  }
  // A new fix that no longer lists the opened route folds it.
  if (nearbyOpen !== null && !nearby.listed.some((r) => r.key === nearbyOpen)) nearbyOpen = null;
  showNearby({ state: "list", items: nearbyItemsNow(), open: nearbyOpen });
  map.getSource(NEARBY_PLATES_SOURCE)?.setData(plateData(theme()));
  // Framed once the routes' files say where their stops are.
  if (nearbyShown() && !nearbyFramed && nearbyFilesSettled()) {
    nearbyFramed = true;
    moveToFrame(nearbyFrame(nearby.position, framedStops(nearbyStopsLoaded()), { streetZoom: STREET_ZOOM, maxZoom: NEARBY_MAX_ZOOM }), PLATE_ROOM);
  }
}

/**
 * A panel's ×: close the vehicle, the stop and the route at once and show
 * the overview, framed on the stops near the rider when there is a fix,
 * else on the city's core. A new history entry, so the browser's back
 * returns to what was open.
 */
function closeToOverview() {
  const [hadVehicle, hadStop, hadRoute, hadPlace] = [vehicleId !== null, stopId !== null, focus !== null, placeIds !== null];
  vehicleId = null;
  vehiclePushed = false;
  stopId = null;
  stopPushed = false;
  focus = null;
  direction = null;
  placeIds = null;
  placePushed = false;
  // The views to return to are those panels', not the overview's.
  viewBeforeVehicle = null;
  viewBeforeStop = null;
  history.pushState(null, "", address(withPlace(withVehicle(withStop(withRoute(location.search, null), null), null), null)));
  if (hadVehicle) showVehicle();
  if (hadStop) showStop();
  if (hadRoute) showFocus();
  if (hadPlace) showPlaceView();
  // showStop redraws only when it has a view to return to.
  redraw();
  if (nearbyShownState()) {
    nearbyFramed = false;
    showNearbyLive();
  } else {
    map.easeTo(HOME);
  }
}

/** Whether this page put the open search's history entry there, so Back can close it. */
let searchPushed = false;

/** The stops grouped into places for search, built once the stops load: about 70 ms, too slow for each keystroke. */
let allPlaces = null;
let placesFailed = false;

/** The search results for the field's text, places nearest the rider's last fix first when there is one. */
function showSearch() {
  const text = searchText();
  searchShown = searchView(routes, allPlaces, text, nearby?.position ?? null);
  showSearchResults(searchShown, text, placesFailed);
}

/** Start loading the stops search finds places among, and list the places once they're in. */
function loadPlaces() {
  if (allPlaces !== null) return;
  loadStops().then(
    (loaded) => {
      stops = loaded;
      allPlaces ??= places(loaded);
      placesFailed = false;
      showSearch();
    },
    (error) => {
      console.error(error);
      placesFailed = true;
      showSearch();
    },
  );
}

/** Search opened from its button: a history entry of its own, so Back closes it. */
function openSearch() {
  searchPushed = true;
  history.pushState({ search: true }, "", location.href);
  showSearch();
  loadPlaces();
}

/** The chevron: back to before search, or, when the page opened on it, close it in place. Returns whether it went back in history. */
function searchBack() {
  if (searchPushed) {
    history.back();
    return true;
  }
  setSearchOpen(false);
  history.replaceState(null, "", location.href);
  return false;
}

/**
 * A result picked in search: a route, a stop or a place, in place of
 * whatever was open, the search's history entry becoming the result's, so
 * Back skips the search.
 */
function pickResult({ route = null, stop = null, place = null }) {
  const fromSearch = history.state?.search === true;
  setSearchOpen(false);
  searchPushed = false;
  const placeKey = place?.join(",") ?? null;
  const [hadVehicle, stopChanged, routeChanged, placeChanged] = [vehicleId !== null, stop !== stopId, route !== focus, placeKey !== (placeIds?.join(",") ?? null)];
  vehicleId = null;
  vehiclePushed = false;
  viewBeforeVehicle = null;
  viewBeforeStop = null;
  stopId = stop;
  // The panel's chevron goes back to before the search.
  stopPushed = stop !== null && fromSearch;
  focus = route;
  direction = null;
  placeIds = place;
  placePushed = place !== null && fromSearch;
  const url = address(withPlace(withVehicle(withStop(withDirection(withRoute(location.search, route), null), stop), null), place));
  if (fromSearch) history.replaceState(null, "", url);
  else history.pushState(null, "", url);
  if (hadVehicle) showVehicle();
  if (stopChanged) showStop();
  if (placeChanged) showPlaceView();
  if (routeChanged) {
    showFocus();
  } else {
    showDirection();
    redraw();
  }
}

/** The results last shown, so a picked place's index finds it. */
let searchShown = null;

/** A place picked in search: a place of one stop opens that stop's panel, since a place view would only repeat it. */
function pickPlace(index) {
  const stopsThere = searchShown?.places?.[index]?.place.stops;
  if (stopsThere === undefined) return;
  if (stopsThere.length === 1) pickResult({ stop: stopsThere[0] });
  else pickResult({ place: stopsThere });
}

/** A time on a nearby stop's sign: open the stop, then follow the vehicle over it, so the map keeps both in view. */
function openNearbyFollow(stop, vehicle) {
  openStop(stop);
  openVehicle(vehicle);
}

setUpSheet({ onMapArea: resizeKeepingTop });
setUpRoutes({ onPick: openRoute, onClear: () => openRoute(null) });
setUpDirections({ onFollow: openVehicle, onDirection: openDirection, onStop: openStop });
setUpStopPanel({ onClose: closeToOverview, onStopBack: stopBack, onFollow: openVehicle, onStopRow: openStopRow });
setUpPlacePanel({ onClose: closeToOverview, onPlaceBack: placeBack, onNearbyFollow: openNearbyFollow, onStop: openStop });
setUpVehiclePanel({ onClose: closeToOverview, onVehicleBack: vehicleBack });
setUpNearby({ onNearby: locate, onNearbyFollow: openNearbyFollow, onStop: openStop, onNearbyOpen: toggleNearby });

setUpSearch({
  onOpen: openSearch,
  onBack: searchBack,
  onQuery: showSearch,
  onRoute: (key) => pickResult({ route: key }),
  onPlace: pickPlace,
});

/**
 * Give the focus to the back chevron of the panel left on top, else the route field's ×, else the search button.
 * The wide overview shows none of them, and focusing its search field would open search, so there the focus stays put.
 */
function focusLeftOnTop() {
  const candidates = [document.querySelector("#sheet-body > section:not([hidden]) .panel-back"), document.getElementById("route-clear"), document.getElementById("search-open")];
  candidates.find((c) => c?.checkVisibility())?.focus({ preventScroll: true });
}

/** Close search, else the top panel, as its back chevron does, else the route on view; returns whether the close waits for popstate. */
function closeTop() {
  if (!document.getElementById("search").hidden) return searchBack();
  if (vehicleId !== null) return vehicleBack();
  if (stopId !== null) return stopBack();
  if (placeIds !== null) return placeBack();
  if (focus !== null) openRoute(null);
  return false;
}

/** Esc: closeTop(), and a focus left on something hidden by the close moves to what is now on top. */
function escape() {
  const held = document.activeElement;
  const moveFocus = () => {
    if (held !== null && held !== document.body && !held.checkVisibility()) focusLeftOnTop();
  };
  if (closeTop()) addEventListener("popstate", moveFocus, { once: true });
  else moveFocus();
}

addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  // A field keeps its keys; search's own field closes search on Esc.
  if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
  if (e.key === "/") {
    e.preventDefault();
    focusSearch();
  } else if (e.key === "Escape") {
    escape();
  }
});

addEventListener("popstate", () => {
  const searching = history.state?.search === true;
  // History may hold no entry before this one, so the chevron closes search in place.
  searchPushed = false;
  setSearchOpen(searching);
  if (searching) {
    showSearch();
    loadPlaces();
  }
  const key = routeParam(location.search);
  const id = directionParam(location.search);
  const stop = stopParam(location.search);
  const vehicle = vehicleParam(location.search);
  if (vehicle !== vehicleId) {
    vehicleId = vehicle;
    // History may hold no entry before this one, so the chevron closes the panel in place.
    vehiclePushed = false;
    showVehicle();
  }
  if (stop !== stopId) {
    stopId = stop;
    // History may hold no entry before this one, so the chevron closes the panel in place.
    stopPushed = false;
    showStop();
  }
  const place = placeParam(location.search);
  if ((place?.join(",") ?? null) !== (placeIds?.join(",") ?? null)) {
    placeIds = place;
    // History may hold no entry before this one, so the chevron closes the place in place.
    placePushed = false;
    showPlaceView();
  } else if (placeIds !== null) {
    // Back from a stop opened over the place: its keys return to the map.
    redraw();
  }
  if (key !== focus) {
    focus = key;
    direction = id;
    showFocus();
  } else if (id !== direction) {
    direction = id;
    showDirection();
    redraw();
  }
});

loadRoutes().then(
  (list) => {
    routes = list;
    showRoutes(routeGroups(list));
    if (focus !== null && focusRoute() === null) {
      // A key routes.json doesn't list opens nothing, rather than a route that may not exist.
      focus = null;
      direction = null;
      history.replaceState(null, "", address(withRoute(location.search, null)));
    }
    showFocus();
    showSearch();
    loadStopRoutes();
    loadPlaceRoutes();
    loadNearbyRoutes();
    showStopLive();
    showPlaceLive();
    showVehicleLive();
    showNearbyLive();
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
    const before = shownOpen();
    vehicles = await loadVehicles();
    keptOpen = vehicleId === null ? null : keptVehicle(vehicles, vehicleId, before);
    setNotice(VEHICLES_UNAVAILABLE, false);
  } catch (error) {
    // An old position is a wrong one, so the vehicles go rather than stay put.
    console.error(error);
    vehicles = [];
    // A failed poll isn't the feed dropping the vehicle.
    keptOpen = null;
    setNotice(VEHICLES_UNAVAILABLE, true);
  }
  vehiclesPolled = true;
  refreshVehicles();
  followVehicle();
  showVehiclesOnDiagram();
  showStopLive();
  showPlaceLive();
  showVehicleLive();
}

setInterval(() => {
  if (focus !== null) refreshTimes();
  refreshArrivals();
  refreshPlaceArrivals();
  refreshNearbyArrivals();
  refreshVehicleTrips();
}, POLL_MS);
showStop();
showPlaceView();
showVehicle();
showNearbyLive();
// A reload keeps the history entry's state, so search reopens where it was.
if (history.state?.search === true) {
  setSearchOpen(true);
  loadPlaces();
}
// Once the rider has allowed the location, the page opens on the stops near them.
navigator.permissions?.query({ name: "geolocation" }).then(
  (status) => {
    if (status.state === "granted") locate();
  },
  (error) => console.error(error),
);
// A detour starts or ends on the diagram as it does on the map.
setInterval(showDiagramDetours, DETOUR_CHECK_MS);
// Every second, so the data's age, each countdown and an old position are never a step behind the clock.
setInterval(showLive, 1000);

document.fonts.load(CAPSULE_FONT).then(
  () => {
    fontReady = true;
    map.getSource(NEARBY_PLATES_SOURCE)?.setData(plateData(theme()));
    poll();
    setInterval(poll, POLL_MS);
  },
  (error) => console.error(error),
);
