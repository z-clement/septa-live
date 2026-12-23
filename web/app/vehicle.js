// The vehicle panel: a vehicle's trip, its stops and times, and the map
// following it.

import { CAPSULES_LAYER, NOSES_LAYER, capsuleSpec, takeoverSize } from "../lib/capsule.js";
import { detourNotices } from "../lib/detours.js";
import { positionOf } from "../lib/directions.js";
import { GLIDE_MS, glideEase } from "../lib/glide.js";
import { clockTime } from "../lib/times.js";
import { withStop } from "../lib/stop.js";
import { choosableRows, keptVehicle, positionLabel, riderPin, tripKey, tripStopLabel, vehicleDiagram, vehicleNotices, vehicleSign, withVehicle } from "../lib/vehicle.js";
import { FOLLOW_EDGE, VEHICLE_LINES_SOURCE, WAY_STOPS_SOURCE, nearEdge, vehicleFrame, vehicleLines } from "../lib/vehiclemap.js";
import { joinVehicles } from "../lib/vehicles.js";
import { backName, openFromTop, putStopUnderVehicle } from "../ui/title.js";
import { showVehiclePanel } from "../ui/vehicle.js";
import { showFollow } from "./controls.js";
import { loadVehicleTrips, staysShown } from "./data.js";
import { dropDetour } from "./detourplace.js";
import { fitPadding, fitPanels, map, moveToFrame, reducedMotion, theme } from "./map.js";
import { address } from "./navigation.js";
import { setTimesFailed } from "./notices.js";
import { badgeOf } from "./route.js";
import { fileDetours, fileDirections, fileLines, loadRouteFiles, routeFilesVersion } from "./routefiles.js";
import { state } from "./state.js";
import { showStop, showStopLive, stopPosition } from "./stop.js";
import { needStops } from "./stops.js";
import { loadedTimetables, loadTimetables } from "./timetables.js";
import { redraw } from "./style.js";

/** The open vehicle: in the feed, or `gone` from it (keptVehicle); null when none is open or the feed hasn't listed it. */
export const shownOpen = () => (state.vehicleId === null ? null : keptVehicle(state.vehicles, state.vehicleId, state.keptOpen));
/** The trip the rider's stop was last seen ahead on (`{vehicleId, stopId, tripId}`, riderPin()'s `seenOn`), or null. */
let riderSeen = null;
/** The rider's stop's position for the followed vehicle's frame: none once the vehicle has passed it, so the map follows the vehicle alone. */
const followedStop = () => (state.riderPassed?.vehicleId === state.vehicleId && state.riderPassed.stopId === state.stopId ? null : stopPosition());

/** The open vehicle's `[lon, lat]`, while it is in the feed with a position; else null. */
export function openVehiclePosition() {
  const vehicle = state.vehicleId === null ? undefined : state.vehicles.find((v) => v.vehicle_id === state.vehicleId);
  return vehicle === undefined ? null : positionOf(vehicle);
}

/** Glide the map to the followed vehicle when it nears the edge of the map's clear area (nearEdge), once it has been framed. */
export function followVehicle() {
  const position = openVehiclePosition();
  // Under an open detour the map is the detour's.
  if (position === null || !state.following || !state.vehicleFramed || state.detourId !== null || map.isMoving()) return;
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
export function glideTo(position) {
  const stop = followedStop();
  // In step with the vehicle's own glide, so it moves smoothly on the screen.
  const motion = { duration: GLIDE_MS, easing: glideEase };
  if (stop === null) map.easeTo({ center: position, ...motion });
  // Framed clear of the edge nearEdge watches, so the next reading doesn't frame again.
  else moveToFrame(vehicleFrame(position, stop), FOLLOW_EDGE, motion);
}

/**
 * Frame the open vehicle, and the rider's stop under it, once: when its
 * position is in and, with a stop open, stops.geojson has settled. A
 * vehicle the feed hasn't listed isn't framed.
 */
function frameVehicle() {
  if (state.vehicleId === null || state.vehicleFramed || state.detourId !== null || !state.vehiclesPolled) return;
  if (state.stopId !== null && state.stops === null && !state.stopsFailed) return;
  const vehicle = shownOpen();
  const frame = vehicle === null ? null : vehicleFrame(positionOf(vehicle), followedStop());
  if (frame === null) return;
  state.vehicleFramed = true;
  // Clear of the edge nearEdge watches, so following doesn't frame again at once.
  moveToFrame(frame, FOLLOW_EDGE);
}

/** Show the vehicle panel (showVehiclePanel's `view`) in a sheet fitted to it, and the map in the rest. */
function showVehicleView(view) {
  showVehiclePanel(view);
  showFollow(view?.fleet ?? null);
  state.vehicleFits = view !== null && (view.diagram !== null || view.note !== null || view.sign?.tripless === true || view.gone === true);
  fitPanels();
  // Once the sheet fits the panel, so the map doesn't change size under the frame.
  if (state.vehicleFits) frameVehicle();
}

/**
 * Draw the vehicle panel from what is loaded, counted against the clock
 * now; or hide it when no vehicle is open.
 */
export function showVehicleLive() {
  if (state.vehicleId === null) {
    showVehicleView(null);
    return;
  }
  const back = backName("vehicle", state.vehiclePushed);
  const waiting = { back, sign: null, fleet: `Vehicle ${state.vehicleId}`, age: null, capsule: null, pinned: null, notices: [], open: [], diagram: null, note: null };
  if (!state.vehiclesPolled || state.routes === null) {
    showVehicleView(waiting);
    return;
  }
  showVehicleMap();
  const vehicle = shownOpen();
  if (vehicle === null) {
    showVehicleView({ ...waiting, note: "This vehicle isn't in the live feed right now." });
    return;
  }
  const key = vehicleSign(vehicle, state.routes, null).key;
  if (key !== null) loadRouteFiles([key]);
  // The sign and rows wait for the route's file, so the direction and the stops' names don't change as it comes.
  if (key !== null && !fileDirections.has(key)) {
    showVehicleView(waiting);
    return;
  }
  const directions = key === null ? null : fileDirections.get(key);
  const { badge, direction, fleet } = vehicleSign(vehicle, state.routes, directions);
  const now = Date.now() / 1000;
  const t = theme();
  const [joined] = joinVehicles([vehicle], state.routes);
  const capsule = state.fontReady ? capsuleSpec(joined, t, { page: t.sheet, edge: t.sheet }, now) : null;
  const view = {
    back,
    sign: { badge, direction, tripless: vehicle.trip_id === null },
    fleet,
    age: positionLabel(vehicle.timestamp, now).text,
    capsule,
    pinned: null,
    notices: [],
    open: [],
    diagram: null,
    note: null,
  };
  if (vehicle.gone) {
    // Its times go, since nothing updates them.
    showVehicleView({ ...view, age: "No longer in the live feed", gone: true });
    return;
  }
  if (vehicle.trip_id === null) {
    showVehicleView(view);
    return;
  }
  if (state.vehicleTrips === null || state.vehicleTrips.vehicleId !== state.vehicleId) {
    showVehicleView(view);
    return;
  }
  const { trips, feed_timestamp } = state.vehicleTrips;
  // A next trip may be on another route, whose file names its direction and stops.
  const keys = [...new Set(trips.map((trip) => tripKey(trip, state.routes)).filter((k) => k !== null))];
  loadRouteFiles(keys);
  if (!keys.every((k) => fileDirections.has(k))) {
    showVehicleView(view);
    return;
  }
  // The current trip's timetable gives the stops behind the vehicle, which the trip feed has dropped.
  const current = trips.find((trip) => trip.trip_id === vehicle.trip_id);
  const currentKey = current === undefined ? null : tripKey(current, state.routes);
  if (currentKey !== null) loadTimetables([currentKey], showVehicleLive);
  const timetables = currentKey === null ? new Map() : loadedTimetables([currentKey], now);
  // The stop panel under this one is the rider's stop.
  const diagram = vehicleDiagram({ vehicle, trips, feedTime: feed_timestamp, routes: state.routes, directions: fileDirections, stops: state.stops, riderStop: state.stopId, timetables });
  const seen = riderSeen?.vehicleId === state.vehicleId && riderSeen.stopId === state.stopId ? riderSeen.tripId : null;
  const { pin, seenOn } = riderPin({ diagram, tripId: vehicle.trip_id, riderStop: state.stopId, name: state.stops?.get(state.stopId)?.name ?? null, seenOn: seen });
  riderSeen = seenOn === null ? null : { vehicleId: state.vehicleId, stopId: state.stopId, tripId: seenOn };
  state.riderPassed = pin?.passed === true ? { vehicleId: state.vehicleId, stopId: state.stopId } : null;
  // In the diagram, its own row stays in view.
  view.pinned = pin === null || pin.rider === true ? null : { name: pin.name, label: tripStopLabel(pin, now), passed: pin.passed };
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
  const choosable = choosableRows(diagram.rows, state.stops);
  const rows = labelled(diagram.rows).map((row, i) => ({ ...row, choosable: choosable[i] }));
  const tripDirections = fileDirections.get(currentKey) ?? null;
  view.notices = vehicleNotices({
    notices: detourNotices(fileDetours.get(currentKey), tripDirections, new Date(now * 1000)),
    directionId: current.direction_id,
    directions: tripDirections,
    rows: diagram.rows,
  });
  view.open = [...state.vehicleNoticesOpen];
  showVehicleView({ ...view, diagram: { earlier: diagram.earlier, earlierOpen: state.earlierOpen, rows, next, later: diagram.later } });
}

/** Fold or unfold the vehicle panel's notice `key`. */
export function toggleVehicleNotice(key) {
  if (!state.vehicleNoticesOpen.delete(key)) state.vehicleNoticesOpen.add(key);
  showVehicleLive();
}

/** Fold or unfold the open vehicle's earlier stops. */
export function toggleEarlier() {
  state.earlierOpen = !state.earlierOpen;
  showVehicleLive();
}

/**
 * The open vehicle's trip on the map (vehicleLines), worked out again
 * only when the vehicles, its trips, routes.json or the route files
 * loaded change. The map is restyled when the route or direction drawn
 * changes, else only the lines' data is replaced.
 */
function showVehicleMap() {
  const from = [state.vehicles, state.keptOpen, state.vehicleTrips, state.routes, routeFilesVersion(), state.stopId];
  if (state.vehicleDrawnFrom !== null && from.every((x, i) => x === state.vehicleDrawnFrom[i])) return;
  state.vehicleDrawnFrom = from;
  const vehicle = shownOpen();
  const ready = vehicle !== null && state.routes !== null && state.vehicleTrips?.vehicleId === state.vehicleId;
  const drawn = !ready
    ? null
    : vehicleLines({
        vehicle,
        trips: state.vehicleTrips.trips,
        feedTime: state.vehicleTrips.feed_timestamp,
        routes: state.routes,
        directions: fileDirections,
        lines: fileLines,
        detours: fileDetours,
        now: new Date(),
        riderStop: state.stopId,
      });
  const restyle = drawn?.key !== state.vehicleDrawn?.key || drawn?.direction_id !== state.vehicleDrawn?.direction_id;
  state.vehicleDrawn = drawn;
  if (restyle) redraw();
  else if (drawn !== null) {
    map.getSource(VEHICLE_LINES_SOURCE)?.setData(drawn.collection);
    map.getSource(WAY_STOPS_SOURCE)?.setData(drawn.stops);
  }
}

/** Fetch the trips naming the open vehicle from the Worker, and draw the panel. */
export async function refreshVehicleTrips() {
  if (state.vehicleId === null) return;
  const id = state.vehicleId;
  try {
    const body = await loadVehicleTrips(id);
    // The rider may have closed the panel or opened another vehicle meanwhile.
    if (state.vehicleId !== id) return;
    state.vehicleTrips = { vehicleId: id, received: Date.now() / 1000, feed_timestamp: body.feed_timestamp, trips: body.trips };
    setTimesFailed("vehicle", false);
  } catch (error) {
    console.error(error);
    if (state.vehicleId !== id) return;
    // The last times stay a while, aging; then they are wrong ones, so they go.
    if (!staysShown(state.vehicleTrips?.received)) {
      state.vehicleTrips = null;
      setTimesFailed("vehicle", true);
    }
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
export function showVehicle() {
  state.vehicleTrips = null;
  state.earlierOpen = false;
  state.vehicleNoticesOpen = new Set();
  state.vehicleDrawn = null;
  state.vehicleDrawnFrom = null;
  state.vehicleFramed = false;
  state.following = true;
  // The vehicles shown and the lines leading change with the panel.
  redraw();
  startTakeover(state.vehicleId !== null, state.vehicleId ?? lastLead);
  lastLead = state.vehicleId;
  if (state.vehicleId === null) {
    setTimesFailed("vehicle", false);
    showVehicleLive();
    if (state.viewBeforeVehicle !== null) {
      // A stop under the vehicle not yet framed frames itself (showStopMap), so the map moves once.
      if (state.stopId !== null && !state.stopFramed) showStopLive();
      else map.easeTo(state.viewBeforeVehicle);
      state.viewBeforeVehicle = null;
    }
    return;
  }
  // Another vehicle opened over this one keeps the view from before the first.
  state.viewBeforeVehicle ??= { center: map.getCenter(), zoom: map.getZoom() };
  showVehicleLive();
  refreshVehicleTrips();
  // Names a stop the route's file doesn't list.
  needStops();
}

/**
 * Follow the vehicle `id`: put it in the address beside what is open. A
 * detour's panel over the page gives way to it.
 *
 * @param replace whether the current history entry becomes the vehicle's, as search's does when the vehicle is picked beside it.
 */
export function openVehicle(id, replace = false) {
  if (id === state.vehicleId && state.detourId === null) return;
  openFromTop("vehicle");
  const search = dropDetour(location.search);
  state.vehicleId = id;
  state.vehiclePushed = true;
  history[replace ? "replaceState" : "pushState"](null, "", address(withVehicle(search, id)));
  showVehicle();
}

/**
 * Make the stop `id` the open vehicle's rider's stop, as if the vehicle
 * had been opened from it: the stop's panel goes under the vehicle's, and
 * the map frames the two and follows again.
 */
export function pickStop(id) {
  if (state.vehicleId === null || id === state.stopId) return;
  // The vehicle's entry becomes the stop's, and the vehicle's goes over it, so the chevron and Back land on the stop.
  const stopAlone = withVehicle(withStop(location.search, id), null);
  history.replaceState(null, "", address(stopAlone));
  history.pushState(null, "", address(withVehicle(stopAlone, state.vehicleId)));
  // The stop's entry stands where the vehicle's did, so its chevron can go back in history when the vehicle's could.
  state.stopPushed = state.vehiclePushed;
  state.vehiclePushed = true;
  putStopUnderVehicle();
  state.stopId = id;
  // Closing the stop returns to the view from before the vehicle, as when the stop was opened first.
  state.viewBeforeStop ??= state.viewBeforeVehicle;
  showStop();
  state.vehicleFramed = false;
  state.following = true;
  showVehicleLive();
}

/** Close the vehicle panel without a history entry: the vehicle goes from the address. */
function closeVehicleInPlace() {
  state.vehicleId = null;
  state.vehiclePushed = false;
  history.replaceState(null, "", address(withVehicle(location.search, null)));
  showVehicle();
}

/** The vehicle panel's back chevron: back to where it was opened, or, when it was opened from a link, close it in place. Returns whether it went back in history. */
export function vehicleBack() {
  const pushed = state.vehiclePushed;
  if (pushed) history.back();
  else closeVehicleInPlace();
  return pushed;
}
