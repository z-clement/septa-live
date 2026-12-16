process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { routeDirections } from "../../web/lib/directions.js";
import { buildBody } from "../../worker/api.js";
import { decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";

// Imported after TZ is set: times.js makes its clock format on load.
const { stopEntries, stopRouteKeys, stopRows } = await import("../../web/lib/stop.js");
const {
  FRAME_MAX_ZOOM,
  STOP_LINES_SOURCE,
  STOP_SOURCE,
  STREET_ZOOM,
  letterKeyId,
  parseLetterKeyId,
  parseStopKeyId,
  stopCollection,
  stopFrame,
  stopKeyId,
  stopLayers,
  stopLineLayers,
  stopLines,
  stopVehicleIds,
} = await import("../../web/lib/stopmap.js");
const { THEMES } = await import("../../web/lib/theme.js");
const { routeLines } = await import("../../web/lib/route.js");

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

/** A centred frame: the stop at `[lon, lat]` with `dLon` and `dLat` to each side. */
const around = ([lon, lat], dLon, dLat) => ({
  bounds: [
    [lon - dLon, lat - dLat],
    [lon + dLon, lat + dLat],
  ],
  maxZoom: FRAME_MAX_ZOOM,
  centred: true,
});

test("Erie Av & Broad St: centred on the stop, wide enough for each row's next vehicle, not the later ones", () => {
  // Route 56's next, 3237, is due west at -75.19436645507812; route 53's, 3335, far to the north at
  // 40.0512809753418. Route 56's 3794 is farther west than 3237 but isn't next.
  const stop = [-75.151439, 40.009208];
  assert.deepEqual(frameAt("21260"), around(stop, stop[0] - -75.19436645507812, 40.0512809753418 - stop[1]));
});

test("Erie Av & Germantown Av: a next vehicle with no position isn't framed, nor is the one after it", () => {
  // Route 53's next, 3336, is a few metres from the stop; route 56's next, 3819, has no position, and
  // its 3311 in Frankford would zoom out for the wrong trip.
  const stop = [-75.150671, 40.009233];
  assert.deepEqual(frameAt("21261"), around(stop, -75.15062713623047 - stop[0], stop[1] - 40.009193420410156));
});

test("Aramingo Av & Venango St: a scheduled time draws and frames nothing; the first live time after it is framed", () => {
  assert.deepEqual(stopVehicleIds(rowsAt("24019")), new Set(["3299", "3522"]));
  // Route 25's next time is a trip not yet started; its bus 3522, to the north-east at
  // 40.023319244384766, is framed with route 53's 3299, farther away to the west at -75.14124298095703.
  const stop = [-75.096958, 39.99351];
  assert.deepEqual(frameAt("24019"), around(stop, stop[0] - -75.14124298095703, 40.023319244384766 - stop[1]));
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

test("a lettered key's image id carries the stop key's colours and its letter", () => {
  const light = THEMES.light;
  assert.deepEqual(parseLetterKeyId(letterKeyId(light, "C")), {
    kind: "letterkey",
    fill: light.stopFill,
    stroke: light.stopStroke,
    leader: light.ink,
    accent: light.accent,
    onAccent: light.onAccent,
    edge: light.mapKeyStroke,
    letter: "C",
  });
  assert.equal(parseLetterKeyId(letterKeyId(THEMES.dark, "H")).accent, THEMES.dark.accent);
  for (const id of ["letterkey|a|b|c|d|e|f", "letterkey|a|b|c|d|e|f|", "letterkey|a|b|c|d|e|f|AB", "letterkey|a|b|c|d|e|f|a", "stopkey|a|b|c|d|e|f"]) {
    assert.equal(parseLetterKeyId(id), null, id);
  }
  assert.equal(parseStopKeyId(letterKeyId(light, "A")), null);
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
  // A stop opened from the list near the rider keeps its letter.
  assert.equal(stopLayers(THEMES.dark, "D")[0].layout["icon-image"], letterKeyId(THEMES.dark, "D"));
});

const LINES = new Map([...FILES].map(([key, file]) => [key, routeLines(file)]));

/** A route's pieces in one direction, as routeLines() gives them. */
const pieces = (key, id) => LINES.get(key).features.filter((f) => f.properties.direction_id === id);

/** The stop's lines in short: `[key, rare, top]` each, in order. */
const summary = (collection) => collection.features.map((f) => [f.properties.key, f.properties.rare, f.properties.top]);

test("Erie Av & Broad St from route 56: routes 56 and 53 in their rows' direction, 56's rare piece too, 56 on top", () => {
  const drawn = stopLines(THEMES.light, rowsAt("21260"), LINES, "bus-56");
  assert.deepEqual(summary(drawn), [
    ["bus-56", false, 1],
    ["bus-56", false, 1],
    ["bus-56", true, 1],
    ["bus-53", false, 0],
  ]);
  // Both rows are direction 1; direction 0's pieces are left off.
  assert.deepEqual(
    drawn.features.map((f) => f.geometry),
    [...pieces("bus-56", 1), ...pieces("bus-53", 1)].map((f) => f.geometry),
  );
  assert.deepEqual(drawn.features[0].properties, {
    key: "bus-56",
    line: "#EF3340",
    casing: "#F3EEE3",
    rare_line: "#F19192",
    top: 1,
    rare: false,
  });
  assert.deepEqual(drawn.features[3].properties, {
    key: "bus-53",
    line: "#1A1818",
    casing: "#F3EEE3",
    rare_line: "#87837E",
    top: 0,
    rare: false,
  });
});

test("the selected route is the one on top; with none, every line is level", () => {
  const rows = rowsAt("21260");
  assert.deepEqual(summary(stopLines(THEMES.light, rows, LINES, "bus-53")).map(([key, , top]) => [key, top]), [
    ["bus-56", 0],
    ["bus-56", 0],
    ["bus-56", 0],
    ["bus-53", 1],
  ]);
  assert.deepEqual(new Set(summary(stopLines(THEMES.light, rows, LINES, null)).map(([, , top]) => top)), new Set([0]));
});

test("Erie: B1, B2 and B3 are each drawn in one shared colour, so they read as one line", () => {
  const drawn = stopLines(THEMES.light, rowsAt("140"), LINES, null);
  assert.deepEqual(summary(drawn), [
    ["bus-B1", false, 0],
    ["bus-B2", false, 0],
    ["bus-B3", false, 0],
  ]);
  assert.deepEqual(new Set(drawn.features.map((f) => f.properties.line)), new Set(["#F26100"]));
});

test("in dark mode the lines are cased in cream, so route 53's near-black shows on the dark land", () => {
  const drawn = stopLines(THEMES.dark, rowsAt("21261"), LINES, "bus-56");
  assert.deepEqual(new Set(drawn.features.map((f) => f.properties.casing)), new Set(["#E9E3D8"]));
});

test("a route whose file can't be read, a row with no direction and a repeated row draw nothing more", () => {
  const rows = rowsAt("21260");
  const unread = new Map([["bus-56", LINES.get("bus-56")], ["bus-53", null]]);
  assert.deepEqual(summary(stopLines(THEMES.light, rows, unread, null)), [
    ["bus-56", false, 0],
    ["bus-56", false, 0],
    ["bus-56", true, 0],
  ]);
  const missing = new Map([["bus-53", LINES.get("bus-53")]]);
  assert.deepEqual(summary(stopLines(THEMES.light, rows, missing, null)), [["bus-53", false, 0]]);
  const odd = [{ ...rows[1], direction_id: null }, rows[0], rows[0]];
  assert.deepEqual(summary(stopLines(THEMES.light, odd, LINES, null)), [
    ["bus-56", false, 0],
    ["bus-56", false, 0],
    ["bus-56", true, 0],
  ]);
});

test("the stop's lines take their colours from each line, rare pieces under every casing, the selected route sorted on top", () => {
  const round = { "line-cap": "round", "line-join": "round", "line-sort-key": ["get", "top"] };
  const usual = ["!", ["get", "rare"]];
  assert.equal(STOP_LINES_SOURCE, "stop-lines");
  assert.deepEqual(stopLineLayers(), [
    {
      id: "stop-route-rare",
      type: "line",
      source: "stop-lines",
      filter: ["get", "rare"],
      layout: round,
      paint: { "line-color": ["get", "rare_line"], "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.5, 15, 2.5, 18, 4] },
    },
    {
      id: "stop-route-casing",
      type: "line",
      source: "stop-lines",
      filter: usual,
      layout: round,
      paint: { "line-color": ["get", "casing"], "line-width": ["interpolate", ["linear"], ["zoom"], 11, 5.8, 15, 7.5, 18, 10] },
    },
    {
      id: "stop-route-line",
      type: "line",
      source: "stop-lines",
      filter: usual,
      layout: round,
      paint: { "line-color": ["get", "line"], "line-width": ["interpolate", ["linear"], ["zoom"], 11, 3.4, 15, 4.5, 18, 7] },
    },
  ]);
});
