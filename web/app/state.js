// What more than one module of the page reads or changes: what the address
// opens, what is loaded, and each view's bookkeeping. One object, as a module
// can't assign another's bindings; what one module alone uses stays in it.

import { detourListParam } from "../lib/detourlist.js";
import { detourParam } from "../lib/detourplace.js";
import { placeParam } from "../lib/place.js";
import { directionParam, routeParam } from "../lib/route.js";
import { stopParam } from "../lib/stop.js";
import { vehicleParam } from "../lib/vehicle.js";

export const state = {
  // Loaded data.

  /** phldetours.fyi's routes, once loaded and checked; null until then, or if they can't be used. */
  routes: null,
  /** phldetours.fyi's detours (loadDetours()'s `{starts, paths, unmatched, generated_at}`); null until loaded, or if they can't be. */
  detours: null,
  /** The bus stops by id (stopEntries); null until loaded. */
  stops: null,
  /** Whether `stops.geojson` couldn't be loaded or read. */
  stopsFailed: false,
  /** The Worker's last vehicles; empty until the first answer, or once they are cleared as old (staysShown). */
  vehicles: [],
  /** Whether the Worker has answered for the vehicles, or failed to, at least once. */
  vehiclesPolled: false,
  /** The vehicles feed's `feed_timestamp` from the last answer; null while there are no vehicles, or when it gives none. */
  vehiclesFeedTime: null,
  /** Whether CAPSULE_FONT has loaded, or failed to: capsules and plates are measured in it, so none is drawn before. */
  fontReady: false,

  /** Whether the rider has moved the map since the page opened. */
  movedByHand: false,

  // The route on view.

  /** The key of the route on view, from the address; null for the overview. */
  focus: routeParam(location.search),
  /** The `direction_id` on view, from the address; null while the rider picks one. */
  direction: directionParam(location.search),
  /** The route on view's lines (routeLines); null until its file is loaded, or if it can't be. */
  lines: null,
  /** The route on view's directions (routeDirections); null until its file is loaded, or if it can't be. */
  directions: null,
  /** The route on view's file's `detours`, unchecked (diagramSpans checks them); null until its file is loaded, or if it can't be. */
  routeDetours: null,
  /** The keys of the route on view's unfolded detour notices; emptied for each route opened. */
  routeNoticesOpen: new Set(),
  /** The Worker's last trips for the route on view (`{key, received, feed_timestamp, trips}`); null until they come, or once they are cleared as old (staysShown). */
  routeTrips: null,
  /**
   * How many history entries to go back to leave the route on view for where
   * it was opened: one for the route and one for each direction picked since.
   * 0 when this page doesn't know, so its chevron closes it in place.
   */
  routeSteps: 0,
  /** The stop the rider came from, and the route its row opened (`{key, stopId}`), so that route's diagram marks it; null when the route on view was opened otherwise. */
  cameFrom: null,
  /** A stop to scroll the diagram to, once its direction is listed: the stop the rider came from, or one a detour bypasses. */
  scrollTarget: null,

  // The stop panel.

  /** The `stop_id` in the stop panel, from the address; null when the panel is closed. */
  stopId: stopParam(location.search),
  /** Whether this page put the open stop in the address, so the back chevron can go back to where it was opened. */
  stopPushed: false,
  /** The Worker's last arrivals at the open stop (`{stopId, received, feed_timestamp, arrivals}`); null until they come, or once they are cleared as old (staysShown). */
  stopArrivals: null,
  /**
   * The live feed's trips on the open stop's routes, as `{stopId, keys,
   * feed}`: the stop's route keys when they were fetched, and stopRows()'s
   * `feed`. Null while stopArrivals is, or until they come: until then no
   * route in the feed gets timetable times.
   */
  stopTrips: null,
  /** The open stop's rows whose routes its map draws, once its rows are ready; else null, and the route on view's lines are drawn. */
  stopLineRows: null,
  /** Each of stopLineRows' route and direction, so the map is redrawn only when they change, not on every tick. */
  stopLinePairs: null,
  /** The vehicles with a live time at the open stop (stopVehicleIds); null until its rows are ready. */
  stopVehicles: null,
  /** The map's view when the panel opened (`{center, zoom}`), to return to when it closes; null while it is closed. */
  viewBeforeStop: null,
  /** Whether the open stop's map has been framed, or the rider moved it first: either way it isn't framed again. */
  stopFramed: false,
  /** Whether the stop panel holds its rows or a note, so the sheet can fit it. */
  stopFits: false,
  /** The keys of the stop panel's unfolded detour notices; emptied for each stop opened. */
  stopNoticesOpen: new Set(),

  // A place picked in search.

  /** The `stop_id`s of the place the address names, or null. */
  placeIds: placeParam(location.search),
  /** Whether this page put the open place in the address, so its chevron can go back. */
  placePushed: false,
  /** The Worker's last arrivals at the place's stops (`{ids, received, feed_timestamp, arrivals}`); null until they come, or once they are cleared as old (staysShown). */
  placeArrivals: null,
  /** Whether the map has been framed on the open place, or the rider moved it first: either way it isn't framed again. */
  placeFramed: false,
  /** Whether the place panel holds its stops, so the sheet can be fitted to it. */
  placeFits: false,
  /** The place's stops' rows (stopRows) for its map's lines, once every route's file has settled; null until then. */
  placeLineRows: null,
  /** Each of placeLineRows' route and direction, so the map is redrawn only when they change, not on every tick. */
  placeLinePairs: null,

  // The vehicle panel.

  /** The `vehicle_id` in the vehicle panel, from the address; null when the panel is closed. */
  vehicleId: vehicleParam(location.search),
  /** Whether this page put the open vehicle in the address, so the back chevron can go back to where it was opened. */
  vehiclePushed: false,
  /** The Worker's last trips naming the open vehicle (`{vehicleId, received, feed_timestamp, trips}`); null until they come, or once they are cleared as old (staysShown). */
  vehicleTrips: null,
  /** Whether the open vehicle's earlier stops are unfolded above it; folded again for each vehicle opened. */
  earlierOpen: false,
  /** The keys of the vehicle panel's unfolded detour notices; emptied for each vehicle opened. */
  vehicleNoticesOpen: new Set(),
  /** The open vehicle as last polled (keptVehicle()'s), so it stays at its last position once the feed drops it; null once the vehicles are cleared as old. */
  keptOpen: null,
  /** Whether the vehicle panel is complete (its rows, a note, a sign with nothing under it, or a vehicle gone from the feed), so the sheet can fit it. */
  vehicleFits: false,
  /** The vehicle and rider's stop of a pin that says "Passed" (`{vehicleId, stopId}`), or null. */
  riderPassed: null,
  /** The open vehicle's trip on the map (vehicleLines), once it can be drawn; else null, and the stop's or route's lines are drawn. */
  vehicleDrawn: null,
  /** What vehicleDrawn was worked out from, so it is worked out again only when they change, not on every tick. */
  vehicleDrawnFrom: null,
  /** The map's view when the vehicle panel opened (`{center, zoom}`), to return to when it closes; null while it is closed. */
  viewBeforeVehicle: null,
  /** Whether the open vehicle's map has been framed, or the rider moved it first: either way it isn't framed again. */
  vehicleFramed: false,
  /** Whether the map follows the open vehicle: until the rider pans it, and again from the follow button. */
  following: true,

  // Near you.

  /**
   * The rider's location and the stops near it: null until asked for; else
   * `{state, position, accuracy, listed}`, `state` "locating", "denied",
   * "unavailable" or "fixed". A new fix keeps the last one's position and
   * stops until it settles.
   */
  nearby: null,
  /** The Worker's last arrivals at the stops near the rider (`{ids, received, feed_timestamp, arrivals}`); null until they come, or once they are cleared as old (staysShown). */
  nearbyArrivals: null,
  /** The key of the route opened in place in Near you, or null: one at a time. */
  nearbyOpen: null,
  /** Whether the map has been framed on the latest fix, or the rider moved it first. */
  nearbyFramed: false,
  /** Set by a tap on locate: the next fix centres the map, rather than Near you framing its stops. */
  centreOnFix: false,

  // The list of detours in effect.

  /** Whether the list is open, from the address; a route, stop, place or vehicle opened from it goes over it. */
  detourListOpen: detourListParam(location.search),
  /** Whether this page put the open list in the address, so its chevron can go back. */
  detourListPushed: false,

  // A detour's or closed stop's mark, opened over everything else.

  /** The open mark's id (markPlaces()'s), from the address; null when none is open. */
  detourId: detourParam(location.search),
  /** Whether this page put the open mark in the address, so its chevron can go back. */
  detourPushed: false,
  /** Whether the map has been framed on the open mark's place, or the rider moved it first: either way it isn't framed again. */
  detourFramed: false,
  /** Whether the mark's panel holds its rows or a note, so the sheet can fit it. */
  detourFits: false,
  /** The map's view when the mark was opened (`{center, zoom}`), to return to when it closes. */
  viewBeforeDetour: null,

  // Saved stops and routes.

  /** What the rider has saved (savedFrom()'s `{stops, routes}`); null when the browser refuses its storage. */
  saved: null,

  // Search.

  /** Whether this page put the open search's history entry there, so Back can close it. */
  searchPushed: false,
};
