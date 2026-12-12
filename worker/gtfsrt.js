// Decode a GTFS-realtime VehiclePositions feed into plain objects.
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

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** Read a varint at `pos`; returns `[value, nextPos]`. */
function readVarint(bytes, pos, end) {
  let value = 0;
  let scale = 1;
  for (let i = 0; i < 10; i++) {
    if (pos >= end) throw new DecodeError(`truncated varint at byte ${pos}`);
    const b = bytes[pos++];
    value += (b & 0x7f) * scale;
    if (b < 0x80) {
      if (!Number.isSafeInteger(value)) {
        throw new DecodeError(`varint ending at byte ${pos} is beyond 2^53`);
      }
      return [value, pos];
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
  const { bytes } = src;
  let pos = start;
  while (pos < end) {
    const at = pos;
    const [tag, afterTag] = readVarint(bytes, pos, end);
    const field = Math.floor(tag / 8);
    const wire = tag % 8;
    if (field === 0) throw new DecodeError(`field number 0 at byte ${at}`);
    let value = afterTag;
    let valueEnd;
    switch (wire) {
      case VARINT:
        [value, pos] = readVarint(bytes, afterTag, end);
        break;
      case I64:
        pos = afterTag + 8;
        break;
      case LEN: {
        const [len, afterLen] = readVarint(bytes, afterTag, end);
        value = afterLen;
        pos = valueEnd = afterLen + len;
        break;
      }
      case I32:
        pos = afterTag + 4;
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
      expectWire(wire, VARINT, "header.incrementality");
      header.incrementality = value;
    } else if (field === 3) {
      expectWire(wire, VARINT, "header.timestamp");
      header.timestamp = value;
    }
  });
}

function decodeTrip(src, start, end, trip) {
  eachField(src, start, end, (field, wire, value, valueEnd) => {
    if (field === 1) {
      expectWire(wire, LEN, "trip.trip_id");
      trip.trip_id = readString(src, value, valueEnd);
    } else if (field === 5) {
      expectWire(wire, LEN, "trip.route_id");
      trip.route_id = readString(src, value, valueEnd);
    } else if (field === 6) {
      expectWire(wire, VARINT, "trip.direction_id");
      trip.direction_id = value;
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
    } else if (field === 5) {
      expectWire(wire, VARINT, "vehicle.timestamp");
      out.timestamp = value;
    } else if (field === 8) {
      expectWire(wire, LEN, "vehicle.vehicle");
      decodeVehicleDescriptor(src, value, valueEnd, out);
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
    vehicle_id: null,
  };
}

/** Returns the entity's vehicle, or null if it has none or is deleted. */
function decodeEntity(src, start, end) {
  let vehicle = null;
  let deleted = false;
  eachField(src, start, end, (field, wire, value, valueEnd) => {
    if (field === 2) {
      expectWire(wire, VARINT, "entity.is_deleted");
      deleted = value !== 0;
    } else if (field === 4) {
      expectWire(wire, LEN, "entity.vehicle");
      vehicle ??= emptyVehicle();
      decodeVehiclePosition(src, value, valueEnd, vehicle);
    }
  });
  return deleted ? null : vehicle;
}

/**
 * Decode a VehiclePositions FeedMessage.
 *
 * @param {Uint8Array} bytes the feed, as served.
 * @returns {{header: {version: string, timestamp: number|null},
 *   vehicles: Array<{route_id, trip_id, direction_id, lon, lat, bearing,
 *   timestamp, vehicle_id}>}} Any field the feed leaves out is null; a
 *   vehicle with no trip has null route_id, trip_id and direction_id.
 *   Entities that hold no vehicle (trip updates, alerts) and deleted ones
 *   are left out. Timestamps are POSIX seconds.
 * @throws {DecodeError} on malformed protobuf, a missing header, or a
 *   DIFFERENTIAL feed.
 */
export function decodeVehiclePositions(bytes) {
  const src = { bytes, view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
  let header = null;
  const vehicles = [];
  eachField(src, 0, bytes.length, (field, wire, value, valueEnd) => {
    if (field === 1) {
      expectWire(wire, LEN, "header");
      header ??= { version: null, incrementality: FULL_DATASET, timestamp: null };
      decodeHeader(src, value, valueEnd, header);
    } else if (field === 2) {
      expectWire(wire, LEN, "entity");
      const vehicle = decodeEntity(src, value, valueEnd);
      if (vehicle) vehicles.push(vehicle);
    }
  });
  if (header === null || header.version === null) {
    throw new DecodeError("feed has no header or no gtfs_realtime_version");
  }
  if (header.incrementality !== FULL_DATASET) {
    throw new DecodeError(`incrementality ${header.incrementality} is not FULL_DATASET`);
  }
  return { header: { version: header.version, timestamp: header.timestamp }, vehicles };
}
