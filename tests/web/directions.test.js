import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { directionOnView, routeDirections, stopName } from "../../web/lib/directions.js";

const fixture = (key) =>
  JSON.parse(readFileSync(new URL(`../fixtures/detours-route-${key}/20261214T041848Z.json`, import.meta.url), "utf8"));
const R47 = fixture("bus-47");
const G1 = fixture("bus-G1");
const D1_BUS = fixture("bus-D1_BUS");

const detail = (directions) => ({ schema_version: 12, key: "bus-47", directions, shapes: { type: "FeatureCollection", features: [] }, detours: [] });
const stop = (stop_id, name) => ({ stop_id, name, lon: -75.13, lat: 40.02, wheelchair: true });

test("far and near side codes are left out, and a midblock code says so in words", () => {
  assert.equal(stopName("Godfrey Loop - FS"), "Godfrey Loop");
  assert.equal(stopName("Girard Av & 63rd St - MBFS"), "Girard Av & 63rd St (midblock)");
  assert.equal(stopName("Southampton Rd & Roosevelt Blvd- MBNS"), "Southampton Rd & Roosevelt Blvd (midblock)");
  assert.equal(stopName("5th St & Godfrey Av"), "5th St & Godfrey Av");
});

test("a number or place that tells stops apart stays", () => {
  assert.equal(stopName("Whitman Plaza - 1"), "Whitman Plaza - 1");
  assert.equal(stopName("Whitman Plaza - 2 MBFS"), "Whitman Plaza - 2 (midblock)");
  assert.equal(stopName("Broad St & Pattison Av - 2 NS"), "Broad St & Pattison Av - 2");
  assert.equal(stopName("Whitman Plaza - MBNS 2"), "Whitman Plaza - 2 (midblock)");
  assert.equal(stopName("Beaver St & Garden St - FS - Bristol Station"), "Beaver St & Garden St - Bristol Station");
  assert.equal(stopName("Frankford Transit Center - BLVDDIR - L1 OWL"), "Frankford Transit Center - BLVDDIR - L1 OWL");
  assert.equal(stopName("Olney Transit Center - Rt 18"), "Olney Transit Center - Rt 18");
});

test("codes written without SEPTA's usual spacing are left out too", () => {
  assert.equal(stopName("Street Rd & Dutton Mill Rd-FS"), "Street Rd & Dutton Mill Rd");
  assert.equal(stopName("Washington Ln & Chew -MBNS"), "Washington Ln & Chew (midblock)");
  assert.equal(stopName("Conshohocken Av & E Cntry Club MBFS"), "Conshohocken Av & E Cntry Club (midblock)");
  assert.equal(stopName("Bustleton Av & Rhawn St -  FS"), "Bustleton Av & Rhawn St");
  assert.equal(stopName("Pine Rd & Fox Chase Rd - MBN"), "Pine Rd & Fox Chase Rd (midblock)");
  assert.equal(stopName("5th St &  Pike St"), "5th St & Pike St");
});

test("a code inside a word, or a name that is only a code, is left as it is", () => {
  assert.equal(stopName("NSA Way & FSX Rd"), "NSA Way & FSX Rd");
  assert.equal(stopName("FS"), "FS");
});

test("a missing or empty name is null", () => {
  assert.equal(stopName(null), null);
  assert.equal(stopName(undefined), null);
  assert.equal(stopName(""), null);
  assert.equal(stopName("   "), null);
  assert.equal(stopName(17), null);
});

test("route 47's stops at one corner, one of them midblock, get different names", () => {
  const northbound = routeDirections(R47).find((d) => d.direction_id === 1);
  const at = (id) => northbound.stops.find((s) => s.stop_id === id).name;
  assert.deepEqual(
    ["18520", "26056", "26057", "18523", "26065", "18524"].map(at),
    [
      "7th St & Willow St",
      "7th St & Willow St (midblock)",
      "7th St & Brown St",
      "7th St & Brown St (midblock)",
      "7th St & Poplar St",
      "7th St & Poplar St (midblock)",
    ],
  );
});

/** Each direction with its stop count, first two and last stops in place of its stops. */
const summary = (directions) =>
  directions.map(({ stops, ...rest }) => ({ ...rest, count: stops.length, first: stops.slice(0, 2), last: stops.at(-1) }));

test("route 47's directions are read with their stops in the file's order", () => {
  const directions = routeDirections(R47);
  assert.deepEqual(summary(directions), [
    {
      direction_id: 0,
      name: "Southbound",
      destination: "Whitman Plaza",
      compass: "south",
      count: 102,
      first: [
        { stop_id: "722", name: "Godfrey Loop", position: [-75.127989, 40.046292] },
        { stop_id: "16236", name: "5th St & Godfrey Av", position: [-75.128523, 40.045882] },
      ],
      last: { stop_id: "99", name: "Whitman Plaza - 1", position: [-75.156475, 39.912812] },
    },
    {
      direction_id: 1,
      name: "Northbound",
      destination: "5th-Godfrey",
      compass: "north",
      count: 99,
      first: [
        { stop_id: "24973", name: "Whitman Plaza - 2", position: [-75.155728, 39.91373] },
        { stop_id: "16496", name: "Oregon Av & 5th St", position: [-75.156573, 39.915035] },
      ],
      last: { stop_id: "722", name: "Godfrey Loop", position: [-75.127989, 40.046292] },
    },
  ]);
  for (const [i, direction] of directions.entries()) {
    assert.deepEqual(direction.stops.map((s) => s.stop_id), R47.directions[i].stops.map((s) => s.stop_id));
  }
});

test("G1's directions run west and east", () => {
  const directions = routeDirections(G1);
  assert.deepEqual(
    directions.map(({ direction_id, name, destination, compass, stops }) => [direction_id, name, destination, compass, stops.length]),
    [
      [0, "Westbound", "63rd-Girard", "west", 62],
      [1, "Eastbound", "Richmond-Westmoreland", "east", 59],
    ],
  );
});

test("a shuttle's directions are named but list no stops", () => {
  assert.deepEqual(routeDirections(D1_BUS), [
    { direction_id: 0, name: "Southbound", destination: "Media", compass: "south", stops: [] },
    { direction_id: 1, name: "Northbound", destination: "69th Street Transit Center", compass: "north", stops: [] },
  ]);
});

test("a name that isn't a compass direction has no compass, and a missing name or destination is null", () => {
  assert.deepEqual(
    routeDirections(
      detail([
        { direction_id: 0, name: "Inbound", destination: " Center City ", stops: [] },
        { direction_id: 1, name: null, destination: "  ", stops: [] },
        { direction_id: 2, name: "constructor", stops: [] },
        { direction_id: 3, name: "", destination: "Frankford TC", stops: [] },
      ]),
    ),
    [
      { direction_id: 0, name: "Inbound", destination: "Center City", compass: null, stops: [] },
      { direction_id: 1, name: null, destination: null, compass: null, stops: [] },
      { direction_id: 2, name: "constructor", destination: null, compass: null, stops: [] },
      { direction_id: 3, name: null, destination: "Frankford TC", compass: null, stops: [] },
    ],
  );
});

test("a stop list that can't be read is null; a stop without an id is left off; a stop without a name keeps its place", () => {
  assert.deepEqual(
    routeDirections(
      detail([
        { direction_id: 0, name: "Southbound", destination: "Whitman Plaza", stops: "722" },
        {
          direction_id: 1,
          name: "Northbound",
          destination: "5th-Godfrey",
          stops: [stop("722", "Godfrey Loop - FS"), stop("", "5th St & Spencer St"), null, stop("16236", null), stop(16237, "5th St & Champlost St")],
        },
      ]),
    ),
    [
      { direction_id: 0, name: "Southbound", destination: "Whitman Plaza", compass: "south", stops: null },
      {
        direction_id: 1,
        name: "Northbound",
        destination: "5th-Godfrey",
        compass: "north",
        stops: [
          { stop_id: "722", name: "Godfrey Loop", position: [-75.13, 40.02] },
          { stop_id: "16236", name: null, position: [-75.13, 40.02] },
        ],
      },
    ],
  );
});

test("a stop whose position is missing or out of range keeps its place with a null position", () => {
  const at = (lon, lat) => ({ stop_id: "16238", name: "5th St & Olney Av", lon, lat });
  const [{ stops }] = routeDirections(
    detail([
      {
        direction_id: 0,
        name: "Southbound",
        destination: "Whitman Plaza",
        stops: [at(-75.1327, 40.0389), at(null, 40.0389), at(-75.1327), at("-75.1327", 40.0389), at(-75.1327, "40.0389"), at(-75.1327, 91), at(-181, 40.0389), at(NaN, 40.0389)],
      },
    ]),
  );
  assert.deepEqual(
    stops.map((s) => s.position),
    [[-75.1327, 40.0389], null, null, null, null, null, null, null],
  );
});

test("the direction on view is the one the address names, else the rider picks", () => {
  const directions = routeDirections(R47);
  assert.equal(directionOnView(directions, 1), directions[1]);
  assert.equal(directionOnView(directions, 0), directions[0]);
  assert.equal(directionOnView(directions, null), null);
  assert.equal(directionOnView(directions, 2), null);
});

test("a route's only direction is on view without picking, unless the address names another", () => {
  const loop = routeDirections(detail([{ direction_id: 1, name: "Loop", destination: "Frankford TC", stops: [] }]));
  assert.equal(directionOnView(loop, null), loop[0]);
  assert.equal(directionOnView(loop, 1), loop[0]);
  assert.equal(directionOnView(loop, 0), null);
  assert.equal(directionOnView([], null), null);
});

test("a direction without a whole-number id, or with one listed twice, is left off", () => {
  const named = (direction_id, destination) => ({ direction_id, name: "Loop", destination, stops: [] });
  assert.deepEqual(
    routeDirections(detail([named("0", "A"), named(1, "B"), named(1.5, "C"), named(2, "D"), named(1, "E"), null, named(3, "F")])).map(
      (d) => [d.direction_id, d.destination],
    ),
    [
      [2, "D"],
      [3, "F"],
    ],
  );
  assert.deepEqual(routeDirections({ ...detail([]), directions: undefined }), []);
});
