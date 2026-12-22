// The Worker's request handling, kept free of fetch, caches and clocks:
// a request in, the feed it needs named, then a decoded feed in and a
// response body out.

/** The most stops one arrivals request may name. */
export const MAX_STOPS = 20;
/** The most routes one arrivals request may name: over three times what any one stop has. */
export const MAX_ROUTES = 40;

/** Stop statuses whose time is a visit. */
const VISITED = new Set(["SCHEDULED", "UNSCHEDULED"]);

/**
 * Work out what a request asks for.
 *
 * @param {string} method the HTTP method.
 * @param {URL} url the request URL.
 * @returns One of
 *   `{kind: "vehicles", feed: "vehicles"}`,
 *   `{kind: "arrivals", feed: "trips", stopIds: string[], routeIds?:
 *   string[]}` (each distinct, in the request's order; `routeIds` only
 *   when the request names routes),
 *   `{kind: "trip", feed: "trips", tripId: string}`,
 *   `{kind: "route", feed: "trips", routeId: string}`,
 *   `{kind: "vehicle-trips", feed: "trips", vehicleId: string}`, or
 *   `{status: number, error: string}` for a request that can't be served.
 */
export function parseRequest(method, url) {
  if (method !== "GET" && method !== "HEAD") return { status: 405, error: `method ${method} is not allowed` };
  const path = url.pathname;
  if (path === "/bus/vehicles") return { kind: "vehicles", feed: "vehicles" };
  if (path === "/bus/arrivals") return parseArrivals(url.searchParams.get("stops"), url.searchParams.get("routes"));
  const trip = /^\/bus\/trips\/([^/]+)$/.exec(path);
  if (trip) return withId(trip[1], "trip", (tripId) => ({ kind: "trip", feed: "trips", tripId }));
  const route = /^\/bus\/routes\/([^/]+)$/.exec(path);
  if (route) return withId(route[1], "route", (routeId) => ({ kind: "route", feed: "trips", routeId }));
  const vehicle = /^\/bus\/vehicles\/([^/]+)\/trips$/.exec(path);
  if (vehicle) return withId(vehicle[1], "vehicle", (vehicleId) => ({ kind: "vehicle-trips", feed: "trips", vehicleId }));
  return { status: 404, error: `no such path: ${path}` };
}

/** `make` applied to a path segment, decoded, or a 400 naming `what` when it isn't valid percent-encoding. */
function withId(segment, what, make) {
  try {
    return make(decodeURIComponent(segment));
  } catch {
    return { status: 400, error: `the ${what} id is not valid percent-encoding` };
  }
}

function parseArrivals(stops, routes) {
  if (stops === null || stops === "") return { status: 400, error: "stops is required: ?stops=<id>,<id>" };
  const stopIds = distinctIds(stops);
  if (stopIds.includes("")) return { status: 400, error: "stops has an empty stop id" };
  if (stopIds.length > MAX_STOPS) return { status: 400, error: `stops names more than ${MAX_STOPS} stops` };
  if (routes === null) return { kind: "arrivals", feed: "trips", stopIds };
  const routeIds = distinctIds(routes);
  if (routeIds.includes("")) return { status: 400, error: "routes has an empty route id" };
  if (routeIds.length > MAX_ROUTES) return { status: 400, error: `routes names more than ${MAX_ROUTES} routes` };
  return { kind: "arrivals", feed: "trips", stopIds, routeIds };
}

const distinctIds = (list) => [...new Set(list.split(","))];

/**
 * Build the response to a parsed request from its decoded feed.
 *
 * @param request a successful result of `parseRequest`.
 * @param feed the output of `decodeVehiclePositions` for `feed: "vehicles"`,
 *   of `decodeTripUpdates` for `feed: "trips"`.
 * @returns {{status: number, body: object}} Every body has
 *   `feed_timestamp` (the feed header's, POSIX seconds, or null).
 *   - vehicles: `{feed_timestamp, vehicles}`, the decoded vehicles.
 *   - arrivals: `{feed_timestamp, arrivals}`, one entry per visit of a
 *     trip to a requested stop (a trip that loops back visits twice),
 *     sorted by `arrival ?? departure`; visits with neither (such as
 *     skipped stops) come last, since their place in the order is unknown.
 *     With `routeIds`, also `trips`: every trip update of those routes in
 *     the feed's order, each as tripReach() gives it.
 *   - trip: `{feed_timestamp, trip}`, or status 404 with `{feed_timestamp,
 *     error}` when the feed has no update for that trip.
 *   - route: `{feed_timestamp, trips}`, every trip update of the route in
 *     the feed's order; empty when it has none, since the feed can't tell
 *     a route that isn't running from one that doesn't exist.
 *   - vehicle-trips: `{feed_timestamp, trips}`, every trip update naming
 *     the vehicle, on any route, in the feed's order; empty when there are
 *     none, for the same reason.
 */
export function buildBody(request, feed) {
  const feed_timestamp = feed.header.timestamp;
  switch (request.kind) {
    case "vehicles":
      return { status: 200, body: { feed_timestamp, vehicles: feed.vehicles } };
    case "arrivals": {
      const body = { feed_timestamp, arrivals: arrivalsAt(feed.trips, request.stopIds) };
      if (request.routeIds !== undefined) {
        const wanted = new Set(request.routeIds);
        body.trips = feed.trips.filter((t) => wanted.has(t.route_id)).map(tripReach);
      }
      return { status: 200, body };
    }
    case "trip": {
      const trip = feed.trips.find((t) => t.trip_id === request.tripId);
      if (!trip) return { status: 404, body: { feed_timestamp, error: `no trip update for trip ${request.tripId}` } };
      return { status: 200, body: { feed_timestamp, trip } };
    }
    case "route":
      return { status: 200, body: { feed_timestamp, trips: feed.trips.filter((t) => t.route_id === request.routeId) } };
    case "vehicle-trips":
      return { status: 200, body: { feed_timestamp, trips: feed.trips.filter((t) => t.vehicle_id === request.vehicleId) } };
    default:
      throw new Error(`unknown request kind: ${request.kind}`);
  }
}

/**
 * A trip update without its stops, but how far along it the feed gives
 * times: `last_time` the latest, POSIX seconds, or null for none;
 * `last_stop_sequence` the furthest stop's, or null for none, or when a
 * stop with a time has no `stop_sequence`.
 */
function tripReach({ route_id, trip_id, schedule_relationship, vehicle_id, stops }) {
  const timed = stops
    .filter((s) => VISITED.has(s.schedule_relationship) && (s.arrival ?? s.departure) !== null)
    .map((s) => ({ time: s.arrival ?? s.departure, sequence: s.stop_sequence }));
  const placed = timed.length > 0 && timed.every((s) => s.sequence !== null);
  return {
    route_id,
    trip_id,
    schedule_relationship,
    vehicle_id,
    last_time: timed.length === 0 ? null : Math.max(...timed.map((s) => s.time)),
    last_stop_sequence: placed ? Math.max(...timed.map((s) => s.sequence)) : null,
  };
}

function arrivalsAt(trips, stopIds) {
  const wanted = new Set(stopIds);
  const out = [];
  for (const trip of trips) {
    for (const stop of trip.stops) {
      if (!wanted.has(stop.stop_id)) continue;
      out.push({
        stop_id: stop.stop_id,
        arrival: stop.arrival,
        departure: stop.departure,
        status: stop.schedule_relationship,
        route_id: trip.route_id,
        direction_id: trip.direction_id,
        trip_id: trip.trip_id,
        trip_status: trip.schedule_relationship,
        vehicle_id: trip.vehicle_id,
        stop_sequence: stop.stop_sequence,
      });
    }
  }
  // Array.prototype.sort is stable, so ties and untimed visits keep the
  // feed's order.
  return out.sort(byTime);
}

function byTime(a, b) {
  const ta = a.arrival ?? a.departure;
  const tb = b.arrival ?? b.departure;
  if (ta === null || tb === null) return (ta === null) - (tb === null);
  return ta - tb;
}
