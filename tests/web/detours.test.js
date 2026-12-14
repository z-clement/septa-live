process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { inEffect } from "../../web/detours.js";

const STARTS = JSON.parse(
  readFileSync(new URL("../fixtures/detours-starts/20261214T034112Z.geojson", import.meta.url), "utf8"),
).features;

/** The fixture's marks not in effect at `now`, as "key kind start". */
function leftOff(now) {
  return STARTS.filter((f) => !inEffect(f.properties, now)).map(
    ({ properties: p }) => `${p.key} ${p.kind} ${p.start}`,
  );
}

/** A detour in effect through 2027 every day, all day; `changes` override it. */
function detour(changes = {}) {
  return {
    key: "bus-47",
    kind: "detour",
    start: "2026-11-28T01:32:00-05:00",
    end: "2027-12-31T23:59:00-05:00",
    hours_days: null,
    hours_start: null,
    hours_end: null,
    ...changes,
  };
}

test("on a Sunday night the real weekday-only detours, and those not begun, are left off", () => {
  assert.deepEqual(leftOff(new Date("2026-12-14T03:41:12Z")), [
    "bus-2 detour 2026-12-02T06:55:00-05:00",
    "bus-4 detour 2026-11-30T08:17:00-05:00",
    "bus-25 detour 2026-12-09T15:49:00-05:00",
    "bus-30 detour 2026-11-23T11:06:00-05:00",
    "bus-38 detour 2026-12-14T09:00:00-05:00",
    "bus-40 detour 2026-12-03T09:00:00-05:00",
    "bus-40 detour 2026-12-14T07:00:00-05:00",
    "bus-56 detour 2026-12-07T10:07:00-05:00",
    "bus-65 detour 2026-11-20T16:00:00-05:00",
    "bus-73 detour 2026-12-01T19:17:00-05:00",
    "bus-97 detour 2026-09-04T09:41:00-04:00",
    "bus-97 detour 2026-09-04T09:42:00-04:00",
    "bus-108 detour 2026-12-14T07:00:00-05:00",
    "bus-108 detour 2026-12-14T07:00:00-05:00",
    "bus-114 detour 2026-09-14T16:21:00-04:00",
    "bus-128 detour 2026-10-27T08:16:00-04:00",
    "bus-128 detour 2026-10-27T08:18:00-04:00",
  ]);
});

test("at Monday noon only the real evening detours are left off", () => {
  assert.deepEqual(leftOff(new Date("2026-12-14T17:00:00Z")), [
    "bus-29 detour 2026-12-05T18:09:00-05:00",
    "bus-29 detour 2026-12-05T18:34:00-05:00",
    "bus-73 detour 2026-12-01T19:17:00-05:00",
  ]);
});

test("a detour is in effect from its start through its end", () => {
  const p = detour({ start: "2026-12-14T07:00:00-05:00", end: "2026-12-15T15:00:00-05:00" });
  assert.equal(inEffect(p, new Date("2026-12-14T11:59:59Z")), false);
  assert.equal(inEffect(p, new Date("2026-12-14T12:00:00Z")), true);
  assert.equal(inEffect(p, new Date("2026-12-15T20:00:00Z")), true);
  assert.equal(inEffect(p, new Date("2026-12-15T20:00:01Z")), false);
});

test("daily hours run from their start up to their end, on their weekdays, in Philadelphia", () => {
  const p = detour({ hours_days: "01234", hours_start: "07:00", hours_end: "16:00" });
  const cases = [
    ["2026-12-14T11:59:00Z", false], // Monday 06:59 in Philadelphia, Monday 20:59 in Tokyo
    ["2026-12-14T12:00:00Z", true], // Monday 07:00
    ["2026-12-14T20:59:00Z", true], // Monday 15:59
    ["2026-12-14T21:00:00Z", false], // Monday 16:00
    ["2026-12-18T15:00:00Z", true], // Friday 10:00, Saturday in Tokyo
    ["2026-12-19T15:00:00Z", false], // Saturday 10:00
    ["2027-07-12T11:00:00Z", true], // Monday 07:00 in summer time
    ["2027-07-12T10:59:00Z", false], // Monday 06:59 in summer time
  ];
  for (const [at, expected] of cases) assert.equal(inEffect(p, new Date(at)), expected, at);
});

test("overnight hours count on the day they start, through the next morning", () => {
  const p = detour({ hours_days: "01234", hours_start: "19:00", hours_end: "06:00" });
  const cases = [
    ["2026-12-14T23:59:00Z", false], // Monday 18:59
    ["2026-12-15T00:00:00Z", true], // Monday 19:00
    ["2026-12-15T10:59:00Z", true], // Tuesday 05:59, from Monday
    ["2026-12-15T11:00:00Z", false], // Tuesday 06:00
    ["2026-12-19T10:00:00Z", true], // Saturday 05:00, from Friday
    ["2026-12-20T00:00:00Z", false], // Saturday 19:00
    ["2026-12-15T05:00:00Z", true], // Tuesday 00:00, from Monday
    ["2026-12-14T10:00:00Z", false], // Monday 05:00: Sunday night isn't listed
  ];
  for (const [at, expected] of cases) assert.equal(inEffect(p, new Date(at)), expected, at);
});

test("hours ending at 00:00 run until midnight", () => {
  const p = detour({ hours_days: "01234", hours_start: "08:00", hours_end: "00:00" });
  assert.equal(inEffect(p, new Date("2026-12-15T04:59:00Z")), true); // Monday 23:59
  assert.equal(inEffect(p, new Date("2026-12-15T05:00:00Z")), false); // Tuesday 00:00
  assert.equal(inEffect(p, new Date("2026-12-15T12:59:00Z")), false); // Tuesday 07:59
});

test("a detour whose dates can't be read is left off", () => {
  const now = new Date("2026-12-14T17:00:00Z");
  const cases = [
    { start: null },
    { end: null },
    { start: undefined },
    { start: "2026-11-28" },
    { start: "2026-11-28Z" },
    { start: "2026-11-28T01:32:00" },
    { end: "Dec 31, 2027" },
    { end: 1830315540000 },
    { start: "2026-12-14T12:00:00-05:00", end: "2026-12-14T11:00:00-05:00" },
  ];
  assert.equal(inEffect(detour(), now), true);
  for (const changes of cases) assert.equal(inEffect(detour(changes), now), false, JSON.stringify(changes));
});

test("a detour whose daily hours can't be read is left off", () => {
  const now = new Date("2026-12-14T17:00:00Z"); // Monday 12:00
  const hours = { hours_days: "01234", hours_start: "07:00", hours_end: "16:00" };
  const cases = [
    { hours_days: null },
    { hours_start: null },
    { hours_end: null },
    { hours_days: "" },
    { hours_days: "0127" },
    { hours_days: [0, 1, 2] },
    { hours_start: "7:00" },
    { hours_start: "07:00:00" },
    { hours_end: "24:00" },
    { hours_end: "16:60" },
    { hours_start: "12:00", hours_end: "12:00" },
  ];
  assert.equal(inEffect(detour(hours), now), true);
  for (const changes of cases) {
    assert.equal(inEffect(detour({ ...hours, ...changes }), now), false, JSON.stringify(changes));
  }
});
