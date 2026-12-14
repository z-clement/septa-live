process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/directions.js";
import { buildBody } from "../../worker/api.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";

// Imported after TZ is set: times.js makes its clock format on load.
const { stopEntries, stopRouteKeys, stopRows } = await import("../../web/stop.js");
const { FRAME_MAX_ZOOM, STOP_SOURCE, STREET_ZOOM, parseStopKeyId, stopCollection, stopFrame, stopKeyId, stopLayers, stopVehicleIds } =
  await import("../../web/stopmap.js");
const { THEMES } = await import("../../web/theme.js");

const fixture = (path) => new URL(`../fixtures/${path}`, import.meta.url);
const json = (path) => JSON.parse(readFileSync(fixture(path), "utf8"));
const RUN = "20261214T143904Z";

const tripFeed = decodeTripUpdates(new Uint8Array(readFileSync(fixture("trip-updates/20261212T213011Z.pb"))));
const vehicleFeed = decodeVehiclePositions(new Uint8Array(readFileSync(fixture("vehicle-positions/20261212T213011Z.pb"))));
const POSITIONS = new Map(vehicleFeed.vehicles.filter((v) => v.lon !== null && v.lat !== null).map((v) => [v.vehicle_id, [v.lon, v.lat]]));
const ROUTES = json(`detours-routes/${RUN}.json`);
const ENTRIES = stopEntries(json(`detours-stops/${RUN}.geojson`));
const FILES = new Map(["bus-23", "bus-53", "bus-56", "bus-B1", "bus-B2", "bus-B3"].map((key) => [key, json(`detours-route-${key}/${RUN}.json`)]));

/** The panel's rows at a fixture stop, as stopRows() gives them. */
function rowsAt(stopId) {
  const arrivals = buildBody({ kind: "arrivals", feed: "trips", stopIds: [stopId] }, tripFeed).body.arrivals;
  const entry = ENTRIES.get(stopId);
  return stopRows({
    stopId,
    position: entry.position,
    keys: stopRouteKeys({ stopId, entry, arrivals, routes: ROUTES }),
    routes: ROUTES,
    directions: new Map([...FILES].map(([key, file]) => [key, routeDirections(file)])),
    detours: new Map([...FILES].map(([key, file]) => [key, file.detours])),
    arrivals,
    positioned: new Set(POSITIONS.keys()),
    now: new Date(tripFeed.header.timestamp * 1000),
  });
}

const frameAt = (stopId) => stopFrame(ENTRIES.get(stopId).position, rowsAt(stopId), POSITIONS);

test("the map draws every vehicle with a live time at the stop", () => {
  assert.deepEqual(stopVehicleIds(rowsAt("21261")), new Set(["3336", "3796", "3819", "3311"]));
  assert.deepEqual(stopVehicleIds(rowsAt("140")), new Set());
});

test("Erie Av & Broad St: framed on the stop and each row's next vehicle, not the later ones", () => {
  // Route 56's next, 3237, to the west; route 53's, 3335, far to the north-west. Route 56's 3794 is
  // farther west than 3237 but isn't next.
  assert.deepEqual(frameAt("21260"), {
    bounds: [
      [-75.19436645507812, 40.009208],
      [-75.151439, 40.0512809753418],
    ],
    maxZoom: FRAME_MAX_ZOOM,
  });
});

test("Erie Av & Germantown Av: a next vehicle with no position isn't framed, nor is the one after it", () => {
  // Route 53's next, 3336, is a few metres from the stop; route 56's next, 3819, has no position, and
  // its 3311 in Frankford would zoom out for the wrong trip.
  assert.deepEqual(frameAt("21261"), {
    bounds: [
      [-75.150671, 40.009193420410156],
      [-75.15062713623047, 40.009233],
    ],
    maxZoom: FRAME_MAX_ZOOM,
  });
});

test("a stop with no vehicle to frame is shown at street scale; one with no position isn't framed", () => {
  assert.deepEqual(frameAt("140"), { center: [-75.15125, 40.009234], zoom: STREET_ZOOM });
  assert.deepEqual(stopFrame([-75.150671, 40.009233], rowsAt("21261"), new Map()), { center: [-75.150671, 40.009233], zoom: STREET_ZOOM });
  assert.equal(stopFrame(null, rowsAt("21260"), POSITIONS), null);
});

test("the stop's key is drawn in the theme's stop, ink, accent and key colours, and its id reads back", () => {
  const light = THEMES.light;
  assert.deepEqual(parseStopKeyId(stopKeyId(light)), {
    kind: "stopkey",
    fill: light.stopFill,
    stroke: light.stopStroke,
    leader: light.ink,
    accent: light.accent,
    onAccent: light.onAccent,
    edge: light.mapKeyStroke,
  });
  const dark = THEMES.dark;
  assert.deepEqual(parseStopKeyId(stopKeyId(dark)), {
    kind: "stopkey",
    fill: dark.stopFill,
    stroke: dark.stopStroke,
    leader: dark.ink,
    accent: dark.accent,
    onAccent: dark.onAccent,
    edge: dark.mapKeyStroke,
  });
  for (const id of ["stopkey|a|b|c|d|e", "stopkey|a|b|c|d|e|f|g", "diamond|a|b", "capsule"]) assert.equal(parseStopKeyId(id), null, id);
});

test("the stop is one point for its key's layer, drawn at every zoom over the names", () => {
  assert.deepEqual(stopCollection([-75.151439, 40.009208]), {
    type: "FeatureCollection",
    features: [{ type: "Feature", geometry: { type: "Point", coordinates: [-75.151439, 40.009208] }, properties: {} }],
  });
  assert.deepEqual(stopCollection(null), { type: "FeatureCollection", features: [] });
  assert.deepEqual(stopLayers(THEMES.light), [
    {
      id: "stop-key",
      type: "symbol",
      source: STOP_SOURCE,
      layout: {
        "icon-image": stopKeyId(THEMES.light),
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-rotation-alignment": "viewport",
      },
    },
  ]);
});
