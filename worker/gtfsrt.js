// Decode GTFS-realtime VehiclePositions and TripUpdates feeds into plain
// objects.
//
// Reads only the fields septa-live uses and skips every other field by its
// wire type, so fields added to the spec later pass through harmlessly.
// Field numbers are from gtfs-realtime.proto (tests/fixtures/).

export class DecodeError extends Error {
  name = "DecodeError";
}

const VARINT = 0;
const I64 = 1;
const LEN = 2;
const I32 = 5;

// Incrementality.FULL_DATASET. A DIFFERENTIAL feed means something else
// entirely (changes since the last message), so it is refused.
const FULL_DATASET = 0;

// ADDED is deprecated in the spec, but a feed may still send it.
const TRIP_RELATIONSHIPS = new Map([
  [0, "SCHEDULED"],
  [1, "ADDED"],
  [2, "UNSCHEDULED"],
  [3, "CANCELED"],
  [5, "REPLACEMENT"],
  [6, "DUPLICATED"],
  [7, "DELETED"],
  [8, "NEW"],
]);
const STOP_RELATIONSHIPS = new Map([
  [0, "SCHEDULED"],
  [1, "SKIPPED"],
  [2, "NO_DATA"],
  [3, "UNSCHEDULED"],
]);

const STOP_STATUSES = new Map([
  [0, "INCOMING_AT"],
  [1, "STOPPED_AT"],
  [2, "IN_TRANSIT_TO"],
]);

const utf8 = new TextDecoder("utf-8", { fatal: true });

/**
 * Read the varint at `src.pos` and move `src.pos` past it. A value of 2^53
 * or more is inexact: a negative int32 (ten bytes) is valid in a field that
 * is skipped, so only `readInt` refuses it.
 */
function readVarint(src, end) {
  const { bytes } = src;
  let pos = src.pos;
  let value = 0;
  let scale = 1;
  for (let i = 0; i < 10; i++) {
    if (pos >= end) throw new DecodeError(`truncated varint at byte ${pos}`);
    const b = bytes[pos++];
    value += (b & 0x7f) * scale;
    if (b < 0x80) {
      src.pos = pos;
      return value;
    }
    scale *= 128;
  }
  throw new DecodeError(`varint longer than 10 bytes at byte ${pos}`);
}

/**
 * Call `onField(field, wire, value)` for each field in bytes[start, end).
 * `value` is the number for a varint, and the start offset for every
 * other wire type (with the end offset as a fourth argument for LEN).
 */
function eachField(src, start, end, onField) {
  let pos = start;
  while (pos < end) {
    const at = pos;
    src.pos = pos;
    const tag = readVarint(src, end);
    const field = Math.floor(tag / 8);
    const wire = tag % 8;
    if (field === 0) throw new DecodeError(`field number 0 at byte ${at}`);
    let value = src.pos;
    let valueEnd;
    switch (wire) {
      case VARINT:
        value = readVarint(src, end);
        pos = src.pos;
        break;
      case I64:
        pos = value + 8;
        break;
      case LEN: {
        const len = readVarint(src, end);
        value = src.pos;
        pos = valueEnd = value + len;
        break;
      }
      case I32:
        pos = value + 4;
        break;
      default:
        throw new DecodeError(`unsupported wire type ${wire} at byte ${at}`);
    }
    if (pos > end) throw new DecodeError(`field ${field} at byte ${at} runs past its message`);
    onField(field, wire, value, valueEnd);
  }
}

function expectWire(wire, want, what) {
  if (wire !== want) throw new DecodeError(`${what}: wire type ${wire}, expected ${want}`);
}

/** A varint field that is kept, so it must be exact. */
function readInt(wire, value, what) {
  expectWire(wire, VARINT, what);
  if (!Number.isSafeInteger(value)) throw new DecodeError(`${what}: ${value} is beyond 2^53`);
  return value;
}

function readString(src, start, end) {
  try {
    return utf8.decode(src.bytes.subarray(start, end));
  } catch {
    throw new DecodeError(`invalid UTF-8 at byte ${start}`);
  }
}

function readFloat(src, start) {
  return src.view.getFloat32(start, true);
}

function decodeHeader(src, start, end, header) {
  eachField(src, start, end, (field, wire, value, valueEnd) => {
    if (field === 1) {
      expectWire(wire, LEN, "header.gtfs_realtime_version");
      header.version = readString(src, value, valueEnd);
    } else if (field === 2) {
      header.incrementality = readInt(wire, value, "header.incrementality");
    } else if (field === 3) {
      header.timestamp = readInt(wire, value, "header.timestamp");
    }
  });
}

/** Sets `schedule_relationship` too when `out` has that key. */
function decodeTrip(src, start, end, out) {
  eachField(src, start, end, (field, wire, value, valueEnd) => {
    if (field === 1) {
      expectWire(wire, LEN, "trip.trip_id");
      out.trip_id = readString(src, value, valueEnd);
    } else if (field === 5) {
      expectWire(wire, LEN, "trip.route_id");
      out.route_id = readString(src, value, valueEnd);
    } else if (field === 6) {
      out.direction_id = readInt(wire, value, "trip.direction_id");
    } else if (field === 4 && "schedule_relationship" in out) {
      const n = readInt(wire, value, "trip.schedule_relationship");
      out.schedule_relationship = TRIP_RELATIONSHIPS.get(n) ?? null;
    }
  });
}

function decodePosition(src, start, end, out) {
  eachField(src, start, end, (field, wire, value) => {
    if (field === 1) {
      expectWire(wire, I32, "position.latitude");
      out.lat = readFloat(src, value);
    } else if (field === 2) {
      expectWire(wire, I32, "position.longitude");
      out.lon = readFloat(src, value);
    } else if (field === 3) {
      expectWire(wire, I32, "position.bearing");
      out.bearing = readFloat(src, value);
    }
  });
}

function decodeVehicleDescriptor(src, start, end, out) {
  eachField(src, start, end, (field, wire, value, valueEnd) => {
    if (field === 1) {
      expectWire(wire, LEN, "vehicle.vehicle.id");
      out.vehicle_id = readString(src, value, valueEnd);
    }
  });
}

function decodeVehiclePosition(src, start, end, out) {
  eachField(src, start, end, (field, wire, value, valueEnd) => {
    if (field === 1) {
      expectWire(wire, LEN, "vehicle.trip");
      decodeTrip(src, value, valueEnd, out);
    } else if (field === 2) {
      expectWire(wire, LEN, "vehicle.position");
      decodePosition(src, value, valueEnd, out);
    } else if (field === 4) {
      out.current_status = STOP_STATUSES.get(readInt(wire, value, "vehicle.current_status")) ?? null;
    } else if (field === 5) {
      out.timestamp = readInt(wire, value, "vehicle.timestamp");
    } else if (field === 7) {
      expectWire(wire, LEN, "vehicle.stop_id");
      out.stop_id = readString(src, value, valueEnd);
    } else if (field === 8) {
      expectWire(wire, LEN, "vehicle.vehicle");
      decodeVehicleDescriptor(src, value, valueEnd, out);
    }
  });
}

/** Returns the event's absolute time; one given only as a delay is null. */
function decodeStopTimeEvent(src, start, end, what) {
  let time = null;
  eachField(src, start, end, (field, wire, value) => {
    if (field === 2) time = readInt(wire, value, `${what}.time`);
  });
  return time;
}

function decodeStopTimeUpdate(src, start, end, out) {
  eachField(src, start, end, (field, wire, value, valueEnd) => {
    if (field === 1) {
      out.stop_sequence = readInt(wire, value, "stop_time_update.stop_sequence");
    } else if (field === 4) {
      expectWire(wire, LEN, "stop_time_update.stop_id");
      out.stop_id = readString(src, value, valueEnd);
    } else if (field === 2) {
      expectWire(wire, LEN, "stop_time_update.arrival");
      out.arrival = decodeStopTimeEvent(src, value, valueEnd, "arrival") ?? out.arrival;
    } else if (field === 3) {
      expectWire(wire, LEN, "stop_time_update.departure");
      out.departure = decodeStopTimeEvent(src, value, valueEnd, "departure") ?? out.departure;
    } else if (field === 5) {
      const n = readInt(wire, value, "stop_time_update.schedule_relationship");
      out.schedule_relationship = STOP_RELATIONSHIPS.get(n) ?? null;
    }
  });
}

function decodeTripUpdate(src, start, end, out) {
  eachField(src, start, end, (field, wire, value, valueEnd) => {
    if (field === 1) {
      expectWire(wire, LEN, "trip_update.trip");
      decodeTrip(src, value, valueEnd, out);
    } else if (field === 2) {
      expectWire(wire, LEN, "trip_update.stop_time_update");
      const stop = { stop_sequence: null, stop_id: null, arrival: null, departure: null, schedule_relationship: "SCHEDULED" };
      decodeStopTimeUpdate(src, value, valueEnd, stop);
      out.stops.push(stop);
    } else if (field === 3) {
      expectWire(wire, LEN, "trip_update.vehicle");
      decodeVehicleDescriptor(src, value, valueEnd, out);
    } else if (field === 4) {
      out.timestamp = readInt(wire, value, "trip_update.timestamp");
    }
  });
}

/** One vehicle with every field absent; the field order is the output's. */
function emptyVehicle() {
  return {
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
}

/** One trip update with every field absent or at its spec default. */
function emptyTripUpdate() {
  return {
    route_id: null,
    trip_id: null,
    direction_id: null,
    schedule_relationship: "SCHEDULED",
    vehicle_id: null,
    timestamp: null,
    stops: [],
  };
}

/**
 * Returns the entity's body of the given kind (vehicle or trip update), or
 * null if it has none or is deleted.
 */
function decodeEntity(src, start, end, kind) {
  let item = null;
  let deleted = false;
  eachField(src, start, end, (field, wire, value, valueEnd) => {
    if (field === 2) {
      deleted = readInt(wire, value, "entity.is_deleted") !== 0;
    } else if (field === kind.field) {
      expectWire(wire, LEN, `entity.${kind.name}`);
      item ??= kind.empty();
      kind.decode(src, value, valueEnd, item);
    }
  });
  return deleted ? null : item;
}

function decodeFeed(bytes, kind) {
  const src = { bytes, view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), pos: 0 };
  let header = null;
  const items = [];
  eachField(src, 0, bytes.length, (field, wire, value, valueEnd) => {
    if (field === 1) {
      expectWire(wire, LEN, "header");
      header ??= { version: null, incrementality: FULL_DATASET, timestamp: null };
      decodeHeader(src, value, valueEnd, header);
    } else if (field === 2) {
      expectWire(wire, LEN, "entity");
      const item = decodeEntity(src, value, valueEnd, kind);
      if (item) items.push(item);
    }
  });
  if (header === null || header.version === null) {
    throw new DecodeError("feed has no header or no gtfs_realtime_version");
  }
  if (header.incrementality !== FULL_DATASET) {
    throw new DecodeError(`incrementality ${header.incrementality} is not FULL_DATASET`);
  }
  return { header: { version: header.version, timestamp: header.timestamp }, items };
}

const VEHICLE = { field: 4, name: "vehicle", empty: emptyVehicle, decode: decodeVehiclePosition };
const TRIP_UPDATE = { field: 3, name: "trip_update", empty: emptyTripUpdate, decode: decodeTripUpdate };

/**
 * Decode a VehiclePositions FeedMessage.
 *
 * @param {Uint8Array} bytes the feed, as served.
 * @returns {{header: {version: string, timestamp: number|null},
 *   vehicles: Array<{route_id, trip_id, direction_id, lon, lat, bearing,
 *   timestamp, stop_id, current_status, vehicle_id}>}} Any field the feed
 *   leaves out is null; a vehicle with no trip has null route_id, trip_id
 *   and direction_id. `current_status` ("INCOMING_AT", "STOPPED_AT" or
 *   "IN_TRANSIT_TO") is about `stop_id`; it is null when the feed leaves
 *   it out or sends a value the spec doesn't name, though the spec reads
 *   a missing one as IN_TRANSIT_TO.
 *   Entities that hold no vehicle (trip updates, alerts) and deleted ones
 *   are left out. Timestamps are POSIX seconds.
 * @throws {DecodeError} on malformed protobuf, a missing header, a
 *   DIFFERENTIAL feed, or a kept integer of 2^53 or more (which includes
 *   a negative time).
 */
export function decodeVehiclePositions(bytes) {
  const { header, items } = decodeFeed(bytes, VEHICLE);
  return { header, vehicles: items };
}

/**
 * Decode a TripUpdates FeedMessage.
 *
 * @param {Uint8Array} bytes the feed, as served.
 * @returns {{header: {version: string, timestamp: number|null},
 *   trips: Array<{route_id, trip_id, direction_id, schedule_relationship,
 *   vehicle_id, timestamp, stops: Array<{stop_sequence, stop_id, arrival,
 *   departure, schedule_relationship}>}>}} Any field the feed leaves out is
 *   null, except `schedule_relationship`, which takes the spec's default
 *   "SCHEDULED"; an enum value the spec doesn't define is null.
 *   `arrival` and `departure` are POSIX seconds; one the feed gives only as
 *   a delay is null, since turning it into a time needs the schedule.
 *   `stops` keeps the feed's order. Entities that hold no trip update and
 *   deleted ones are left out.
 * @throws {DecodeError} as `decodeVehiclePositions` does.
 */
export function decodeTripUpdates(bytes) {
  const { header, items } = decodeFeed(bytes, TRIP_UPDATE);
  return { header, trips: items };
}
