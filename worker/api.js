// The Worker's request handling, kept free of fetch, caches and clocks:
// a request in, the feed it needs named, then a decoded feed in and a
// response body out.

/** The most stops one arrivals request may name. */
export const MAX_STOPS = 20;

/**
 * Work out what a request asks for.
 *
 * @param {string} method the HTTP method.
 * @param {URL} url the request URL.
 * @returns One of
 *   `{kind: "vehicles", feed: "vehicles"}`,
 *   `{kind: "arrivals", feed: "trips", stopIds: string[]}` (distinct, in
 *   the request's order),
 *   `{kind: "trip", feed: "trips", tripId: string}`,
 *   `{kind: "route", feed: "trips", routeId: string}`,
 *   `{kind: "vehicle-trips", feed: "trips", vehicleId: string}`, or
 *   `{status: number, error: string}` for a request that can't be served.
 */
export function parseRequest(method, url) {
  if (method !== "GET" && method !== "HEAD") return { status: 405, error: `method ${method} is not allowed` };
  const path = url.pathname;
  if (path === "/bus/vehicles") return { kind: "vehicles", feed: "vehicles" };
  if (path === "/bus/arrivals") return parseArrivals(url.searchParams.get("stops"));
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

function parseArrivals(stops) {
  if (stops === null || stops === "") return { status: 400, error: "stops is required: ?stops=<id>,<id>" };
  const ids = stops.split(",");
  if (ids.includes("")) return { status: 400, error: "stops has an empty stop id" };
  const stopIds = [...new Set(ids)];
  if (stopIds.length > MAX_STOPS) return { status: 400, error: `stops names more than ${MAX_STOPS} stops` };
  return { kind: "arrivals", feed: "trips", stopIds };
}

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
    case "arrivals":
      return { status: 200, body: { feed_timestamp, arrivals: arrivalsAt(feed.trips, request.stopIds) } };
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
