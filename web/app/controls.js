// The rider's hand on the map: taps that open a vehicle, a stop or a detour,
// moves that stop framing or following, and the locate and follow buttons.

import { CAPSULES_LAYER } from "../lib/capsule.js";
import { MARKS_LAYER } from "../lib/detours.js";
import { NEARBY_PLATES_LAYER, RIDER_CASING, RIDER_RADIUS, RIDER_RING, centredOn } from "../lib/nearby.js";
import { STOP_MARKS_LAYER } from "../lib/stopmarks.js";
import { TAP_SIZE, tapped } from "../lib/tap.js";
import { setSearchOpen } from "../ui/search.js";
import { openDetour, openDetourPlace } from "./detourplace.js";
import { centreOn, map } from "./map.js";
import { locate, nearbyShown } from "./nearby.js";
import { placeOnTop } from "./place.js";
import { searchBack } from "./search.js";
import { state } from "./state.js";
import { openStop } from "./stop.js";
import { glideTo, openVehicle, openVehiclePosition, showVehicleLive } from "./vehicle.js";

/** How near the rider's mark, in CSS pixels, a tap takes a new fix: its ring alone, so it doesn't steal taps from the keys under and around it. */
const RIDER_TAP = RIDER_RADIUS + RIDER_RING + RIDER_CASING;

/** The locate button (mapButton()'s), once setUpMapControls() has added it. */
let locateControl;

/** The follow button (mapButton()'s), once setUpMapControls() has added it. */
let followControl;

/** Listen for the rider's moves and taps on the map, and add the locate and follow buttons. */
export function setUpMapControls() {
  // A map the rider has moved stays where they put it: a framing would undo their move.
  map.on("movestart", (e) => {
    if (e.originalEvent === undefined) return;
    state.movedByHand = true;
    state.centreOnFix = false;
    if (placeOnTop()) state.placeFramed = true;
    if (state.stopId !== null) state.stopFramed = true;
    if (state.vehicleId !== null) state.vehicleFramed = true;
    if (state.detourId !== null) state.detourFramed = true;
    if (nearbyShown()) state.nearbyFramed = true;
  });

  // A pan by the rider stops following; a zoom keeps it.
  map.on("dragstart", () => {
    if (state.vehicleId === null || !state.following) return;
    state.following = false;
    showVehicleLive();
  });

  // What a tap picks, where marks crowd a corner: what is drawn under the
  // finger, top first (a vehicle, the rider's ring, a stop's plate, a
  // detour's mark, a stop), then the nearest vehicle, detour's mark or stop,
  // in that order.
  map.on("click", (e) => {
    const drawn = (layer, where) => (map.getLayer(layer) === undefined ? [] : map.queryRenderedFeatures(where, { layers: [layer] }));
    const under = (layer, property) => tapped(property, drawn(layer, e.point), [], e.point, (lonLat) => map.project(lonLat));
    const near = (layer, property) => tapped(property, [], drawn(layer, tapBox(e.point, TAP_SIZE / 2)), e.point, (lonLat) => map.project(lonLat));
    // Under a detour's panel, what is open isn't what is on top.
    const pickVehicle = (id) => openFromMap(openVehicle, id, id === state.vehicleId && state.detourId === null);
    const pickDetour = (id) => openFromMap(openDetour, id, openDetourPlace()?.marks.some((m) => m.id === id) ?? false);
    const pickStop = (id) => openFromMap(openStop, id, id === state.stopId && state.detourId === null);

    const vehicle = under(CAPSULES_LAYER, "vehicle_id");
    if (vehicle !== null) return pickVehicle(vehicle);
    // A tap on the rider's ring takes a new fix.
    const rider = state.nearby?.position == null ? null : map.project(state.nearby.position);
    if (rider !== null && Math.hypot(e.point.x - rider.x, e.point.y - rider.y) <= RIDER_TAP) return locate();
    // Nearer stops' plates draw on top.
    const plate = under(NEARBY_PLATES_LAYER, "stop_id");
    if (plate !== null) return pickStop(plate);
    const detour = under(MARKS_LAYER, "id");
    if (detour !== null) return pickDetour(detour);
    const stop = under(STOP_MARKS_LAYER, "stop_id");
    if (stop !== null) return pickStop(stop);
    const nearVehicle = near(CAPSULES_LAYER, "vehicle_id");
    if (nearVehicle !== null) return pickVehicle(nearVehicle);
    const nearDetour = near(MARKS_LAYER, "id");
    if (nearDetour !== null) return pickDetour(nearDetour);
    const nearStop = near(STOP_MARKS_LAYER, "stop_id");
    if (nearStop !== null) pickStop(nearStop);
  });

  // A pointer over what a click opens: a vehicle, the rider's ring, a stop's plate, a detour's mark or a stop.
  map.on("mousemove", (e) => {
    const rider = state.nearby?.position == null ? null : map.project(state.nearby.position);
    const layers = [CAPSULES_LAYER, NEARBY_PLATES_LAYER, MARKS_LAYER, STOP_MARKS_LAYER].filter((id) => map.getLayer(id) !== undefined);
    const over =
      (rider !== null && Math.hypot(e.point.x - rider.x, e.point.y - rider.y) <= RIDER_TAP) ||
      (layers.length > 0 && map.queryRenderedFeatures(e.point, { layers }).length > 0);
    map.getCanvas().style.cursor = over ? "pointer" : "";
  });

  // The locate button: a circle with four ticks.
  locateControl = mapButton("locate", '<circle cx="12" cy="12" r="5.5"/><path d="M12 2.5v4M21.5 12h-4M12 21.5v-4M2.5 12h4"/>');
  locateControl.button.setAttribute("aria-label", "Show my location");

  locateControl.button.addEventListener("click", () => {
    // The vehicle followed would pull the map back from the rider at its next reading.
    if (state.vehicleId !== null && state.following) {
      state.following = false;
      showVehicleLive();
    }
    if (state.nearby?.position != null) centreOn(state.nearby.position);
    state.centreOnFix = true;
    locate();
  });

  map.on("move", showCentred);

  // The follow button: a ring with a dot.
  followControl = mapButton("follow", '<circle cx="12" cy="12" r="7.5"/><circle class="dot" cx="12" cy="12" r="3"/>');
  followControl.box.hidden = true;
  followControl.button.addEventListener("click", () => {
    const position = openVehiclePosition();
    state.following = true;
    showVehicleLive();
    if (position !== null) glideTo(position);
  });
}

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
 * @param open openVehicle, openStop or openDetour.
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
  state.searchPushed = false;
  open(id, fromSearch);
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

/** Show whether the map is centred on the rider: the locate button's crosshair turns spruce. */
export function showCentred() {
  const rider = state.nearby?.position == null ? null : map.project(state.nearby.position);
  const centred = centredOn(rider, map.project(map.getCenter()));
  locateControl.box.classList.toggle("centred", centred);
}

/**
 * Show the follow button while the open vehicle is in the feed, pressed
 * while it is followed, named as the panel names it.
 *
 * @param fleet the panel's "Bus 3237", or null when the panel is closed.
 */
export function showFollow(fleet) {
  const shown = fleet !== null && openVehiclePosition() !== null;
  if (shown) {
    followControl.button.setAttribute("aria-label", `Follow ${fleet.charAt(0).toLowerCase()}${fleet.slice(1)}`);
    followControl.button.setAttribute("aria-pressed", String(state.following));
  }
  if (followControl.box.hidden === shown) followControl.box.hidden = !shown;
}
