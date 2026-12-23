// The map's style, and what it draws from the loaded data: the lines and
// detours in focus, and the vehicles gliding between readings.

import { baseStyle, insertBelowLabels } from "../lib/basemap.js";
import { VEHICLES_SOURCE, vehicleCollection, vehicleLayers } from "../lib/capsule.js";
import { sourceKeys } from "../lib/detourplace.js";
import { MARKS_SOURCE, PATHS_SOURCE, detourRoutes, markCollection, markLayers, ofRoutes, pathCollection, pathLayers, skippedPieces } from "../lib/detours.js";
import { directionOnView } from "../lib/directions.js";
import { glideCollection, glideProgress, moved } from "../lib/glide.js";
import { NEARBY_PLATES_SOURCE, RIDER_SOURCE, nearbyPlateLayers, riderCollection, riderLayers } from "../lib/nearby.js";
import { networkLayers, networkSource } from "../lib/network.js";
import { PLACE_SOURCE, placeCollection, placeLayers } from "../lib/place.js";
import { ROUTE_SOURCE, routeLayers } from "../lib/route.js";
import { STOP_LINES_SOURCE, STOP_SOURCE, stopCollection, stopLayers, stopLineLayers, stopLines } from "../lib/stopmap.js";
import { STOP_MARKS_SOURCE, routeStopIds, stopMarkLayers, stopMarks } from "../lib/stopmarks.js";
import { VEHICLE_LINES_SOURCE, WAY_STOPS_SOURCE,vehicleLineLayers, wayStopLayers } from "../lib/vehiclemap.js";
import { joinVehicles } from "../lib/vehicles.js";
import { measure } from "../ui/draw.js";
import { DETOURS_DATA } from "./config.js";
import { openDetourPlace } from "./detourplace.js";
import { VEHICLE_ZOOM, map, reducedMotion, theme } from "./map.js";
import { nearbyShown, plateData } from "./nearby.js";
import { placeOnTop, placeSignsNow } from "./place.js";
import { badgeOf, focusRoute } from "./route.js";
import { fileDirections, fileLines } from "./routefiles.js";
import { state } from "./state.js";
import { stopPosition } from "./stop.js";
import { shownOpen } from "./vehicle.js";

// Built by hand: URL() would percent-encode the template's braces.
const GLYPHS = `${new URL("glyphs/", location.href).href}{fontstack}/{range}.pbf`;

/** The vehicles as last drawn, part way through a glide included; null before any. */
let vehiclesShown = null;
/** The glide running, or null; a newer one starts from where an older one has got to. */
let glide = null;

/** The rows whose routes the map draws: the open stop's, or the place's when it is on top; null for neither, or until they are ready. */
function lineRows() {
  if (state.stopId !== null) return state.stopLineRows;
  return placeOnTop() ? state.placeLineRows : null;
}

/** Only the features of the routes whose detours the map draws (detourRoutes), and those at the open mark's place, whose `source_key`s are `open`. */
function shownDetours(features, open) {
  const shown = new Set(ofRoutes(features, detourRoutes(state.vehicleDrawn?.key ?? null, lineRows(), state.focus)));
  return features.filter((f) => shown.has(f) || open.has(f.properties?.source_key));
}

/**
 * The vehicles to draw, joined to their routes: with a vehicle open, it
 * and its route's others; with a stop open, only those with a live time
 * there (none until its rows are ready); else only the route on view's,
 * when there is one. An open vehicle gone from the feed is drawn at its
 * last position.
 */
export function shownVehicles() {
  const open = shownOpen();
  const joined = joinVehicles(open?.gone ? [...state.vehicles, open] : state.vehicles, state.routes ?? []);
  if (state.vehicleId !== null) {
    const open = joined.find((v) => v.vehicle_id === state.vehicleId);
    const key = open?.route?.key ?? null;
    if (open === undefined || key === null) return open === undefined ? [] : [open];
    return joined.filter((v) => v.route?.key === key);
  }
  if (state.stopId !== null) return state.stopVehicles === null ? [] : joined.filter((v) => state.stopVehicles.has(v.vehicle_id));
  return state.focus === null ? joined : joined.filter((v) => v.route?.key === state.focus);
}

/**
 * The `direction_id` on view, for the map to draw the other direction
 * paler: null while no direction is picked, the route's file isn't
 * loaded, or a panel is open (its map is the panel's, not the route's).
 */
function directionShown() {
  if (state.stopId !== null || state.vehicleId !== null || state.directions === null) return null;
  return directionOnView(state.directions, state.direction)?.direction_id ?? null;
}

function vehicleData(t) {
  if (!state.fontReady) return { type: "FeatureCollection", features: [] };
  return vehicleCollection(shownVehicles(), t, measure, Date.now() / 1000, directionShown(), state.vehicleId);
}

function markData() {
  const marks = openDetourPlace()?.marks ?? [];
  return markCollection(shownDetours(state.detours.starts, sourceKeys(marks)), new Date(), new Set(marks.map((m) => m.id)));
}

function pathData() {
  const open = sourceKeys(openDetourPlace()?.marks ?? []);
  return pathCollection(shownDetours(state.detours.paths, open), new Date(), open);
}

/** Every stop's mark, and the stops they were made from: worked out once for each load of them. */
let everyStop = { stops: null, marks: null };

/**
 * The stops the map marks: with a route on view its own, in the direction
 * on view once one is picked; else every stop. Null until the stops are in,
 * and beside an open vehicle, whose trip marks its own.
 */
function stopMarkData() {
  if (state.stops === null || state.vehicleId !== null) return null;
  if (state.focus !== null && state.stopId === null && !placeOnTop()) return stopMarks(state.stops, routeStopIds(state.directions, directionShown()));
  if (everyStop.stops !== state.stops) everyStop = { stops: state.stops, marks: stopMarks(state.stops) };
  return everyStop.marks;
}

/** Draw the detours in effect now, without restyling the map. */
export function refreshDetours() {
  map.getSource(MARKS_SOURCE)?.setData(markData());
  map.getSource(PATHS_SOURCE)?.setData(pathData());
}

export function styleFor(t) {
  const sources = {};
  const lineLayers = [];
  const vehicleBadge = state.vehicleId !== null && state.vehicleDrawn !== null ? badgeOf(state.vehicleDrawn.key) : null;
  const stopLeads = state.stopId !== null && state.stopLineRows !== null;
  const placeLeads = placeOnTop() && state.placeLineRows !== null;
  const nearbyLeads = nearbyShown() && state.nearbyOpen !== null && fileLines.get(state.nearbyOpen) != null;
  // A route, a stop or a vehicle's route has a handful of vehicles and detours, so they show at every zoom.
  // Until a stop's rows are ready its routes aren't known, and every route's detours are drawn as in the overview.
  const streetZoom = state.focus === null && !stopLeads && state.vehicleId === null ? VEHICLE_ZOOM : 0;
  if (state.routes !== null) {
    Object.assign(sources, networkSource(`${DETOURS_DATA}/network.geojson`));
    const faint = vehicleBadge !== null || stopLeads || placeLeads || nearbyLeads ? { except: null, web: true } : state.focus !== null ? { except: state.focus, web: false } : null;
    lineLayers.push(...networkLayers(t, state.routes, faint));
  }
  const route = focusRoute();
  if (vehicleBadge !== null) {
    sources[VEHICLE_LINES_SOURCE] = { type: "geojson", data: state.vehicleDrawn.collection };
    lineLayers.push(...vehicleLineLayers(t, vehicleBadge));
  } else if (stopLeads) {
    // The route the panel was opened from stays on top where the stop's routes share a street.
    sources[STOP_LINES_SOURCE] = { type: "geojson", data: stopLines(t, state.stopLineRows, fileLines, state.focus) };
    lineLayers.push(...stopLineLayers());
  } else if (placeLeads) {
    // Every route stopping at the place, drawn as a stop's lines are.
    sources[STOP_LINES_SOURCE] = { type: "geojson", data: stopLines(t, state.placeLineRows, fileLines, null) };
    lineLayers.push(...stopLineLayers());
  } else if (nearbyLeads) {
    // The route opened in Near you, both directions, drawn as a stop's lines are.
    const badge = badgeOf(state.nearbyOpen);
    const rows = badge === null ? [] : (fileDirections.get(state.nearbyOpen) ?? []).map((d) => ({ key: state.nearbyOpen, direction_id: d.direction_id, badge }));
    sources[STOP_LINES_SOURCE] = { type: "geojson", data: stopLines(t, rows, fileLines, state.nearbyOpen) };
    lineLayers.push(...stopLineLayers());
  } else if (route !== null && state.lines !== null) {
    sources[ROUTE_SOURCE] = { type: "geojson", data: skippedPieces(state.lines, state.routeDetours, new Date()) };
    // Dashed from where the detours' own paths appear.
    lineLayers.push(...routeLayers(t, route.badge, directionShown(), streetZoom));
  }
  if (state.detours !== null) {
    sources[PATHS_SOURCE] = { type: "geojson", data: pathData() };
    lineLayers.push(...pathLayers(t, streetZoom));
  }
  const style = insertBelowLabels(baseStyle(t, GLYPHS), sources, lineLayers);
  // The marks go over the names, so a name that would cover one is left out.
  const marks = state.detours === null ? {} : { [MARKS_SOURCE]: { type: "geojson", data: markData() } };
  const stopMarkers = stopMarkData();
  const stops = stopMarkers === null ? {} : { [STOP_MARKS_SOURCE]: { type: "geojson", data: stopMarkers } };
  const position = stopPosition();
  const stop =position === null ? {} : { [STOP_SOURCE]: { type: "geojson", data: stopCollection(position) } };
  const signs = placeOnTop() ? placeSignsNow() : [];
  const place = signs.length === 0 ? {} : { [PLACE_SOURCE]: { type: "geojson", data: placeCollection(t, signs) } };
  const rider = state.nearby?.position == null ? {} : { [RIDER_SOURCE]: { type: "geojson", data: riderCollection(state.nearby.position, state.nearby.accuracy) } };
  const [riderDisc, riderRing] = state.nearby?.position == null ? [[], []] : [riderLayers(t).slice(0, 1), riderLayers(t).slice(1)];
  const plates = nearbyShown() ? { [NEARBY_PLATES_SOURCE]: { type: "geojson", data: plateData(t) } } : {};
  const wayStops = vehicleBadge === null ? {} : { [WAY_STOPS_SOURCE]: { type: "geojson", data: state.vehicleDrawn.stops } };
  // A new style (a new theme's looks, say) ends a glide where it is headed, so the glide's later frames don't bring the old looks back.
  glide = null;
  vehiclesShown = vehicleData(t);
  return {
    ...style,
    sources: { ...style.sources, ...stops, ...marks,...wayStops, ...stop, ...place, ...plates, ...rider, [VEHICLES_SOURCE]: { type: "geojson", data: vehiclesShown } },
    // Under the vehicles, so a vehicle at the stop isn't hidden by its key.
    layers: [
      ...style.layers,
      ...(stopMarkers === null ? [] : stopMarkLayers(t)),
      ...(state.detours === null ? [] : markLayers(t)),
      ...(vehicleBadge === null ? [] : wayStopLayers(t, vehicleBadge)),
      ...riderDisc,
      ...(position === null ? [] : stopLayers(t)),
      ...(signs.length === 0 ? [] : placeLayers()),
      ...(nearbyShown() ? nearbyPlateLayers() : []),
      // The rider's ring over the stops' marks, so a stop at the rider's feet doesn't hide them.
      ...riderRing,
      ...vehicleLayers(streetZoom),
    ],
  };
}

export const redraw = () => map.setStyle(styleFor(theme()));

function setVehicles(collection) {
  vehiclesShown = collection;
  map.getSource(VEHICLES_SOURCE)?.setData(collection);
}

/** Draw the vehicles as they are now, each that has moved gliding there (with reduced motion, a jump). */
export function refreshVehicles() {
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
