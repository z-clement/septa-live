// The MapLibre map: made once in the device's theme, kept clear of the sheet,
// and moved to frames.

import { Map as MapLibreMap } from "../vendor/maplibre-gl-6.22.0/maplibre-gl.mjs";
import { parseImageId } from "../lib/capsule.js";
import { parseMarkId } from "../lib/detours.js";
import { parsePlateId } from "../lib/nearby.js";
import { NETWORK_SOURCE } from "../lib/network.js";
import { KEY_OFFSET, KEY_SIDE, parseLetterKeyId, parseStopKeyId } from "../lib/stopmap.js";
import { parseStopMarkId } from "../lib/stopmarks.js";
import { THEMES } from "../lib/theme.js";
import { parseWayStopId } from "../lib/vehiclemap.js";
import { paint } from "../ui/draw.js";
import { WIDE, fitSheet } from "../ui/sheet.js";
import { HOME } from "./config.js";
import { setRouteDataFailed } from "./notices.js";
import { state } from "./state.js";
import { redraw, styleFor } from "./style.js";

/** Vehicles show only at street scale: about 500 at once would bury the map. */
export const VEHICLE_ZOOM = 13.5;
/** Room around a route fitted to the map, in CSS pixels. */
const FIT_PADDING = 40;
/** How much less close a frame comes on a wide screen, whose map has room for the neighbourhood. */
export const WIDE_ZOOM_OUT = 1;
/** The data's credits, ahead of the map tiles' own in the attribution: one entry, as MapLibre sorts its entries. Few words, since on a phone they cover the map until its first drag. */
const CREDITS = 'SEPTA data, unofficial | <a href="https://phldetours.fyi/" target="_blank">phldetours.fyi</a>';

const darkScheme = matchMedia("(prefers-color-scheme: dark)");
export const theme = () => (darkScheme.matches ? THEMES.dark : THEMES.light);

/** The page's MapLibre map, once createMap() has made it. */
export let map;

/** Make the map, in the device's theme, and keep it clear of the sheet. */
export function createMap() {
  map = new MapLibreMap({
    container: "map",
    style: styleFor(theme()),
    ...HOME,
    attributionControl: { compact: true, customAttribution: CREDITS },
    hash: true,
    // Capsules stay level and their noses point by compass bearing, so north stays up.
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();

  darkScheme.addEventListener("change", redraw);

  map.setMissingStyleImageResolver((id) => {
    const spec = parseImageId(id) ?? parseMarkId(id) ?? parseStopKeyId(id) ?? parseLetterKeyId(id) ?? parsePlateId(id) ?? parseWayStopId(id) ?? parseStopMarkId(id);
    if (spec === null || map.hasImage(id)) return;
    const ratio = window.devicePixelRatio || 1;
    map.addImage(id, paint(spec, ratio), { pixelRatio: ratio });
  });

  map.on("error", (e) => {
    if (e.sourceId === NETWORK_SOURCE) setRouteDataFailed("network", true);
    console.error(e.error ?? e);
  });

  clearOfSheet();
  addEventListener("resize", clearOfSheet);
}

export const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

/** Room for fitting a route, clear of the route's field where it lies over the map (on a phone) and of the attribution. */
export function fitPadding() {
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

/**
 * Fit the map to its box after the sheet moves, its top left where it was:
 * MapLibre keeps the centre, which would slide the map by half the change.
 */
export function resizeKeepingTop() {
  const before = map.getCanvas().clientHeight;
  map.resize();
  const change = map.getCanvas().clientHeight - before;
  if (change !== 0) map.panBy([0, change / 2], { animate: false });
  clearOfSheet();
}

/** Centre the map on `position`, at street scale if the map is zoomed out past the vehicles. */
export const centreOn = (position) => map.easeTo({ center: position, zoom: Math.max(map.getZoom(), VEHICLE_ZOOM) });

/**
 * Move the map to stopFrame()'s, vehicleFrame()'s or nearbyFrame()'s
 * frame, with room for the stop's key.
 *
 * @param margin more room on every side of a frame's bounds, in CSS pixels.
 * @param motion the move's `duration` and `easing`, MapLibre's by default.
 */
export function moveToFrame(frame, margin = 0, motion = {}) {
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

/** Fit the sheet to the panel on top, once it holds its rows or a note, or to the overview when it shows what is saved, and give the map the rest. */
export function fitPanels() {
  const saved = state.saved !== null && state.saved.stops.length + state.saved.routes.length > 0;
  const id = state.detourId !== null ? (state.detourFits ? "detour-panel" : null)
    : state.vehicleId !== null ? (state.vehicleFits ? "vehicle-panel" : null)
    : state.stopId !== null ? (state.stopFits ? "stop-panel" : null)
    : state.placeIds !== null ? (state.placeFits ? "place-panel" : null)
    : state.focus === null && !state.detourListOpen && saved ? "overview" : null;
  if (!fitSheet(id)) return;
  map.resize();
  clearOfSheet();
}
