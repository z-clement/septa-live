import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { DecodeError, decodeTripUpdates, decodeVehiclePositions } from "../../worker/gtfsrt.js";
import { parseTextProto } from "../support/textproto.js";

const FIXTURE = new URL("../fixtures/vehicle-positions/20261212T210815Z", import.meta.url).pathname;
const TRIPS_FIXTURE = new URL("../fixtures/trip-updates/20261212T213011Z", import.meta.url).pathname;

// --- A minimal encoder for hand-built feeds -------------------------------

/** A negative number is encoded as protobuf does an int32: ten bytes. */
function varint(n) {
  let v = BigInt.asUintN(64, BigInt(n));
  const out = [];
  while (v >= 128n) {
    out.push(Number(v % 128n) | 128);
    v /= 128n;
  }
  out.push(Number(v));
  return out;
}
const tag = (field, wire) => varint(field * 8 + wire);
const vint = (field, n) => [...tag(field, 0), ...varint(n)];
const bytesField = (field, bytes) => [...tag(field, 2), ...varint(bytes.length), ...bytes];
const str = (field, s) => bytesField(field, [...new TextEncoder().encode(s)]);
const msg = (field, ...parts) => bytesField(field, parts.flat());
function fixed(field, wire, setter, x) {
  const size = wire === 5 ? 4 : 8;
  const view = new DataView(new ArrayBuffer(size));
  view[setter](0, x, true);
  return [...tag(field, wire), ...new Uint8Array(view.buffer)];
}
const float = (field, x) => fixed(field, 5, "setFloat32", x);
const double = (field, x) => fixed(field, 1, "setFloat64", x);
const feed = (...parts) => new Uint8Array(parts.flat());

const HEADER = msg(1, str(1, "2.0"), vint(3, 1797109680));
const NO_VEHICLE = {
  route_id: null,
  trip_id: null,
  direction_id: null,
  lon: null,
  lat: null,
  bearing: null,
  timestamp: null,
  stop_id: null,
  current_status: null,
  vehicle_id: null,
};

// --- The real snapshots, checked against protoc --decode -------------------

const one = (m, key) => {
  const values = m?.[key];
  if (values === undefined) return undefined;
  assert.equal(values.length, 1, `${key} repeats`);
  return values[0];
};
const int = (x) => (x === undefined ? null : Number(x));
const f32 = (x) => (x === undefined ? null : Math.fround(Number(x)));

function headerFromProtoc(root) {
  const header = one(root, "header");
  assert.equal(one(header, "incrementality"), "FULL_DATASET");
  assert.ok(root.entity.every((e) => one(e, "is_deleted") === undefined));
  return { version: one(header, "gtfs_realtime_version"), timestamp: int(one(header, "timestamp")) };
}

function expectedFromProtoc(text) {
  const root = parseTextProto(text);
  return {
    header: headerFromProtoc(root),
    vehicles: root.entity
      .filter((e) => one(e, "vehicle") !== undefined)
      .map((e) => {
        const v = one(e, "vehicle");
        const trip = one(v, "trip");
        const pos = one(v, "position");
        return {
          route_id: one(trip, "route_id") ?? null,
          trip_id: one(trip, "trip_id") ?? null,
          direction_id: int(one(trip, "direction_id")),
          lon: f32(one(pos, "longitude")),
          lat: f32(one(pos, "latitude")),
          bearing: f32(one(pos, "bearing")),
          timestamp: int(one(v, "timestamp")),
          stop_id: one(v, "stop_id") ?? null,
          current_status: one(v, "current_status") ?? null,
          vehicle_id: one(one(v, "vehicle"), "id") ?? null,
        };
      }),
  };
}

test("decodes the real snapshot exactly as protoc does", async () => {
  const bytes = await readFile(`${FIXTURE}.pb`);
  const expected = expectedFromProtoc(await readFile(`${FIXTURE}.protoc.txt`, "utf8"));
  assert.equal(expected.vehicles.length, 920);
  assert.deepEqual(decodeVehiclePositions(bytes), expected);
});

test("the real snapshot decodes well inside the Worker's 10 ms CPU budget", async (t) => {
  const bytes = await readFile(`${FIXTURE}.pb`);
  for (let i = 0; i < 5; i++) decodeVehiclePositions(bytes);
  const times = [];
  for (let i = 0; i < 21; i++) {
    const t0 = performance.now();
    decodeVehiclePositions(bytes);
    times.push(performance.now() - t0);
  }
  const median = times.sort((a, b) => a - b)[10];
  t.diagnostic(`median decode: ${median.toFixed(2)} ms`);
  assert.ok(median < 5, `median ${median} ms`);
});

function expectedTripsFromProtoc(text) {
  const root = parseTextProto(text);
  return {
    header: headerFromProtoc(root),
    trips: root.entity
      .filter((e) => one(e, "trip_update") !== undefined)
      .map((e) => {
        const tu = one(e, "trip_update");
        const trip = one(tu, "trip");
        return {
          route_id: one(trip, "route_id") ?? null,
          trip_id: one(trip, "trip_id") ?? null,
          direction_id: int(one(trip, "direction_id")),
          schedule_relationship: one(trip, "schedule_relationship") ?? "SCHEDULED",
          vehicle_id: one(one(tu, "vehicle"), "id") ?? null,
          timestamp: int(one(tu, "timestamp")),
          stops: (tu.stop_time_update ?? []).map((s) => ({
            stop_sequence: int(one(s, "stop_sequence")),
            stop_id: one(s, "stop_id") ?? null,
            arrival: int(one(one(s, "arrival"), "time")),
            departure: int(one(one(s, "departure"), "time")),
            schedule_relationship: one(s, "schedule_relationship") ?? "SCHEDULED",
          })),
        };
      }),
  };
}

test("decodes the real trip updates exactly as protoc does", async () => {
  const bytes = await readFile(`${TRIPS_FIXTURE}.pb`);
  const expected = expectedTripsFromProtoc(await readFile(`${TRIPS_FIXTURE}.protoc.txt`, "utf8"));
  const stops = expected.trips.flatMap((t) => t.stops);
  assert.deepEqual(
    [expected.trips.length, expected.trips.filter((t) => t.schedule_relationship === "CANCELED").length],
    [1354, 176],
  );
  assert.deepEqual([stops.length, stops.filter((s) => s.schedule_relationship === "SKIPPED").length], [29220, 1194]);
  assert.deepEqual(decodeTripUpdates(bytes), expected);
});

test("each decoder leaves out the other feed's entities", async () => {
  const vehicles = await readFile(`${FIXTURE}.pb`);
  const trips = await readFile(`${TRIPS_FIXTURE}.pb`);
  assert.deepEqual(decodeTripUpdates(vehicles).trips, []);
  assert.deepEqual(decodeVehiclePositions(trips).vehicles, []);
});

// The free plan's 10 ms is too little for this feed; this guards against a
// slowdown, with room for a noisy machine.
test("the real trip updates decode well inside the paid Worker's CPU budget", async (t) => {
  const bytes = await readFile(`${TRIPS_FIXTURE}.pb`);
  for (let i = 0; i < 5; i++) decodeTripUpdates(bytes);
  const times = [];
  for (let i = 0; i < 21; i++) {
    const t0 = performance.now();
    decodeTripUpdates(bytes);
    times.push(performance.now() - t0);
  }
  const median = times.sort((a, b) => a - b)[10];
  t.diagnostic(`median decode: ${median.toFixed(2)} ms`);
  assert.ok(median < 200, `median ${median} ms`);
});

// --- Hand-built feeds -------------------------------------------------------

test("a vehicle with no trip and no bearing has nulls for them", () => {
  const bytes = feed(
    HEADER,
    msg(2, str(1, "e1"), msg(4, msg(2, float(1, 40.0), float(2, -75.25)), vint(5, 1797109610), msg(8, str(1, "3631")))),
  );
  assert.deepEqual(decodeVehiclePositions(bytes), {
    header: { version: "2.0", timestamp: 1797109680 },
    vehicles: [{ ...NO_VEHICLE, lon: -75.25, lat: 40, timestamp: 1797109610, vehicle_id: "3631" }],
  });
});

test("unknown fields of every wire type are skipped", () => {
  const bytes = feed(
    vint(15, 7),
    HEADER,
    msg(
      2,
      str(1, "e1"),
      float(77, 1.5),
      msg(
        4,
        vint(3, 12),
        msg(1, str(1, "841300"), str(2, "16:10:00"), str(5, "130"), vint(6, 1), msg(7, str(1, "m"))),
        msg(2, float(1, 40.5), float(2, -74.75), float(3, 90), double(4, 1234.5), float(5, 3.25)),
        str(7, "1809"),
        vint(5, 1797109677),
        msg(8, str(1, "3639"), str(2, "label")),
        double(99, 2.5),
      ),
    ),
  );
  assert.deepEqual(decodeVehiclePositions(bytes).vehicles, [
    { ...NO_VEHICLE, route_id: "130", trip_id: "841300", direction_id: 1, lon: -74.75, lat: 40.5, bearing: 90, timestamp: 1797109677, stop_id: "1809", vehicle_id: "3639" },
  ]);
});

test("a vehicle's stop status is named, and one the spec doesn't name is null", () => {
  const vehicle = (status) => msg(2, str(1, "e1"), msg(4, str(7, "21260"), vint(4, status), msg(8, str(1, "3237"))));
  const decoded = decodeVehiclePositions(feed(HEADER, vehicle(1), vehicle(0), vehicle(2), vehicle(9))).vehicles;
  assert.deepEqual(
    decoded.map((v) => [v.stop_id, v.current_status]),
    [
      ["21260", "STOPPED_AT"],
      ["21260", "INCOMING_AT"],
      ["21260", "IN_TRANSIT_TO"],
      ["21260", null],
    ],
  );
});

test("entities with no vehicle, and deleted ones, are left out", () => {
  const bytes = feed(
    HEADER,
    msg(2, str(1, "tu"), msg(3, msg(1, str(1, "t")))),
    msg(2, str(1, "gone"), vint(2, 1), msg(4, vint(5, 5))),
    msg(2, str(1, "kept"), msg(4, vint(5, 6))),
  );
  assert.deepEqual(decodeVehiclePositions(bytes).vehicles, [{ ...NO_VEHICLE, timestamp: 6 }]);
});

test("a repeated message merges into one, as protobuf specifies", () => {
  const bytes = feed(HEADER, msg(2, str(1, "e"), msg(4, msg(1, str(1, "t1"))), msg(4, msg(1, str(5, "21")), msg(1, vint(6, 0)))));
  assert.deepEqual(decodeVehiclePositions(bytes).vehicles, [{ ...NO_VEHICLE, route_id: "21", trip_id: "t1", direction_id: 0 }]);
});

test("timestamps past 2^32 and bytes at a buffer offset decode", () => {
  const inner = feed(msg(1, str(1, "2.0"), vint(3, 2 ** 40 + 5)), msg(2, str(1, "e"), msg(4, msg(2, float(1, 39.75), float(2, -75.5)))));
  const padded = new Uint8Array(inner.length + 3);
  padded.set(inner, 3);
  assert.deepEqual(decodeVehiclePositions(padded.subarray(3)), {
    header: { version: "2.0", timestamp: 2 ** 40 + 5 },
    vehicles: [{ ...NO_VEHICLE, lon: -75.5, lat: 39.75 }],
  });
});

test("malformed feeds throw DecodeError", async () => {
  const real = await readFile(`${FIXTURE}.pb`);
  const cases = {
    "no header": feed(msg(2, str(1, "e"))),
    "header without version": feed(msg(1, vint(3, 1))),
    differential: feed(msg(1, str(1, "2.0"), vint(2, 1))),
    "truncated feed": real.subarray(0, real.length - 1),
    "group wire type": feed(HEADER, tag(5, 3)),
    "known field with the wrong wire type": feed(HEADER, msg(2, msg(4, msg(2, vint(1, 40))))),
    "invalid UTF-8": feed(HEADER, msg(2, msg(4, msg(1, bytesField(5, [0xc3, 0x28]))))),
    // Zero, padded to 11 bytes: small enough that only the length limit catches it.
    "varint over 10 bytes": feed(HEADER, tag(9, 0), Array(10).fill(0x80), [0]),
    "kept varint beyond 2^53": feed(msg(1, str(1, "2.0"), tag(3, 0), Array(9).fill(0xff), [1])),
    "length past the end": feed(HEADER, tag(2, 2), varint(50), [1, 2]),
    "field number 0": feed(HEADER, [0x00, 0x01]),
  };
  for (const [name, bytes] of Object.entries(cases)) {
    assert.throws(() => decodeVehiclePositions(bytes), DecodeError, name);
  }
});

// --- Hand-built trip updates ------------------------------------------------

const NO_TRIP = {
  route_id: null,
  trip_id: null,
  direction_id: null,
  schedule_relationship: "SCHEDULED",
  vehicle_id: null,
  timestamp: null,
  stops: [],
};
const NO_STOP = { stop_sequence: null, stop_id: null, arrival: null, departure: null, schedule_relationship: "SCHEDULED" };

test("a trip update keeps times, and skips delays, uncertainty and unknown fields", () => {
  const bytes = feed(
    HEADER,
    msg(
      2,
      str(1, "869397_3812_52320"),
      msg(
        3,
        msg(1, str(1, "869397"), str(2, "14:32:00"), str(3, "20261212"), vint(4, 0), str(5, "16"), vint(6, 1)),
        msg(2, vint(1, 72), msg(2, vint(1, -45), vint(2, 1797111040), vint(3, 300)), str(4, "17166"), vint(5, 0)),
        msg(
          2,
          vint(1, 73),
          msg(2, vint(2, 1797111099)),
          msg(3, vint(1, -30), vint(2, 1797111130), vint(4, 1797111000)),
          str(4, "17167"),
          msg(6, str(1, "17168")),
        ),
        msg(3, str(1, "3812"), str(2, "label")),
        vint(4, 1797110980),
        vint(5, -120),
        msg(6, str(1, "other")),
      ),
    ),
  );
  assert.deepEqual(decodeTripUpdates(bytes), {
    header: { version: "2.0", timestamp: 1797109680 },
    trips: [
      {
        route_id: "16",
        trip_id: "869397",
        direction_id: 1,
        schedule_relationship: "SCHEDULED",
        vehicle_id: "3812",
        timestamp: 1797110980,
        stops: [
          { stop_sequence: 72, stop_id: "17166", arrival: 1797111040, departure: null, schedule_relationship: "SCHEDULED" },
          { stop_sequence: 73, stop_id: "17167", arrival: 1797111099, departure: 1797111130, schedule_relationship: "SCHEDULED" },
        ],
      },
    ],
  });
});

test("cancelled trips, skipped stops, delay-only times and unknown enum values", () => {
  const bytes = feed(
    HEADER,
    msg(2, str(1, "c"), msg(3, msg(1, str(1, "t1"), str(5, "47"), vint(4, 3)))),
    msg(
      2,
      str(1, "s"),
      msg(
        3,
        msg(1, str(1, "t2"), str(5, "31"), vint(6, 0)),
        msg(2, vint(1, 5), str(4, "100"), vint(5, 1)),
        msg(2, vint(1, 6), str(4, "101"), msg(2, vint(1, 60))),
        msg(2, vint(1, 7), vint(5, 9)),
      ),
    ),
    msg(2, str(1, "u"), msg(3, msg(1, str(1, "t3"), vint(4, 4)))),
  );
  assert.deepEqual(decodeTripUpdates(bytes).trips, [
    { ...NO_TRIP, route_id: "47", trip_id: "t1", schedule_relationship: "CANCELED" },
    {
      ...NO_TRIP,
      route_id: "31",
      trip_id: "t2",
      direction_id: 0,
      stops: [
        { ...NO_STOP, stop_sequence: 5, stop_id: "100", schedule_relationship: "SKIPPED" },
        { ...NO_STOP, stop_sequence: 6, stop_id: "101" },
        { ...NO_STOP, stop_sequence: 7, schedule_relationship: null },
      ],
    },
    { ...NO_TRIP, trip_id: "t3", schedule_relationship: null },
  ]);
});

test("a repeated trip update merges and appends its stops; deleted and vehicle entities are left out", () => {
  const bytes = feed(
    HEADER,
    msg(2, str(1, "gone"), vint(2, 1), msg(3, msg(1, str(1, "t9")))),
    msg(2, str(1, "v"), msg(4, vint(5, 6))),
    msg(
      2,
      str(1, "e"),
      msg(3, msg(1, str(1, "t1")), msg(2, vint(1, 1))),
      msg(3, msg(1, str(5, "64")), msg(2, vint(1, 2), msg(2, vint(2, 1797111000)), msg(2, vint(1, -5)))),
    ),
  );
  assert.deepEqual(decodeTripUpdates(bytes).trips, [
    {
      ...NO_TRIP,
      route_id: "64",
      trip_id: "t1",
      stops: [
        { ...NO_STOP, stop_sequence: 1 },
        { ...NO_STOP, stop_sequence: 2, arrival: 1797111000 },
      ],
    },
  ]);
});

test("malformed trip updates throw DecodeError", async () => {
  const real = await readFile(`${TRIPS_FIXTURE}.pb`);
  const cases = {
    "truncated feed": real.subarray(0, real.length - 1),
    "stop_sequence with the wrong wire type": feed(HEADER, msg(2, msg(3, msg(2, str(1, "5"))))),
    "trip relationship with the wrong wire type": feed(HEADER, msg(2, msg(3, msg(1, str(4, "CANCELED"))))),
    "negative arrival time": feed(HEADER, msg(2, msg(3, msg(2, msg(2, vint(2, -1)))))),
  };
  for (const [name, bytes] of Object.entries(cases)) {
    assert.throws(() => decodeTripUpdates(bytes), DecodeError, name);
  }
});
