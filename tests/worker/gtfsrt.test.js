import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { DecodeError, decodeVehiclePositions } from "../../worker/gtfsrt.js";
import { parseTextProto } from "../support/textproto.js";

const FIXTURE = new URL("../fixtures/vehicle-positions/20261212T210815Z", import.meta.url).pathname;

// --- A minimal encoder for hand-built feeds -------------------------------

function varint(n) {
  const out = [];
  while (n >= 128) {
    out.push((n % 128) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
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
  vehicle_id: null,
};

// --- The real snapshot, checked against protoc --decode --------------------

function expectedFromProtoc(text) {
  const root = parseTextProto(text);
  const one = (m, key) => {
    const values = m?.[key];
    if (values === undefined) return undefined;
    assert.equal(values.length, 1, `${key} repeats`);
    return values[0];
  };
  const int = (x) => (x === undefined ? null : Number(x));
  const f32 = (x) => (x === undefined ? null : Math.fround(Number(x)));
  const header = one(root, "header");
  assert.equal(one(header, "incrementality"), "FULL_DATASET");
  return {
    header: { version: one(header, "gtfs_realtime_version"), timestamp: int(one(header, "timestamp")) },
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
    { route_id: "130", trip_id: "841300", direction_id: 1, lon: -74.75, lat: 40.5, bearing: 90, timestamp: 1797109677, vehicle_id: "3639" },
  ]);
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
    "varint beyond 2^53": feed(HEADER, tag(9, 0), Array(9).fill(0xff), [1]),
    "length past the end": feed(HEADER, tag(2, 2), varint(50), [1, 2]),
    "field number 0": feed(HEADER, [0x00, 0x01]),
  };
  for (const [name, bytes] of Object.entries(cases)) {
    assert.throws(() => decodeVehiclePositions(bytes), DecodeError, name);
  }
});
