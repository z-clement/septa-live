process.env.TZ = "Asia/Tokyo";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { SCHEMA_VERSION, SchemaError, checkStatus, newDataAge, oldDataNotice } from "../../web/lib/status.js";

const STATUS = JSON.parse(
  readFileSync(new URL("../fixtures/detours-status/20261213T144844Z.json", import.meta.url), "utf8"),
);

test("the real status.json is the version septa-live reads", () => {
  assert.equal(SCHEMA_VERSION, 12);
  assert.doesNotThrow(() => checkStatus(STATUS));
});

test("any other version is refused, newer or older", () => {
  for (const version of [11, 13, 120]) {
    assert.throws(
      () => checkStatus({ ...STATUS, schema_version: version }),
      (e) => e instanceof SchemaError && e.message === `status.json has schema_version ${version}, not 12`,
    );
  }
});

test("a version that isn't the number itself is refused", () => {
  const cases = [
    ["12", 'status.json has schema_version "12", not 12'],
    [null, "status.json has schema_version null, not 12"],
    [[12], "status.json has schema_version [12], not 12"],
  ];
  for (const [version, message] of cases) {
    assert.throws(() => checkStatus({ ...STATUS, schema_version: version }), { name: "SchemaError", message });
  }
  const { schema_version, ...missing } = STATUS;
  assert.throws(() => checkStatus(missing), {
    name: "SchemaError",
    message: "status.json has schema_version undefined, not 12",
  });
});

test("data over an hour old says its age in whole hours, then days, rounded down", () => {
  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;
  const at = (ms) => oldDataNotice(STATUS.generated_at, Date.parse(STATUS.generated_at) + ms);
  assert.equal(at(0), null);
  assert.equal(at(15 * MINUTE), null);
  assert.equal(at(HOUR), null);
  assert.equal(at(HOUR + 1), "Detours were last updated 1 hour ago.");
  assert.equal(at(2 * HOUR - 1), "Detours were last updated 1 hour ago.");
  assert.equal(at(2 * HOUR), "Detours were last updated 2 hours ago.");
  assert.equal(at(24 * HOUR - 1), "Detours were last updated 23 hours ago.");
  assert.equal(at(24 * HOUR), "Detours were last updated 1 day ago.");
  assert.equal(at(50 * HOUR), "Detours were last updated 2 days ago.");
  // A clock behind the data's.
  assert.equal(at(-3 * HOUR), null);
});

test("an age that can't be read isn't guessed, even from a time with no offset", () => {
  const now = Date.parse("2026-12-22T18:00:00Z");
  assert.equal(oldDataNotice("2026-12-22T08:16:26-05:00", now), "Detours were last updated 4 hours ago.");
  for (const generatedAt of ["2026-12-22T08:16:26", "2026-12-22", "yesterday", "", null, undefined, 1797945386]) {
    assert.equal(oldDataNotice(generatedAt, now), null, String(generatedAt));
  }
});

test("data from the last hour has an age in whole minutes, where older data has its notice", () => {
  const [MINUTE, HOUR] = [60_000, 3_600_000];
  const at = (ms) => newDataAge(STATUS.generated_at, Date.parse(STATUS.generated_at) + ms);
  assert.equal(at(12 * MINUTE + 59_000), "Updated 12 min ago");
  assert.equal(at(HOUR), "Updated 60 min ago");
  assert.equal(at(HOUR + 1), null);
  // A device whose clock is behind.
  assert.equal(at(-5 * MINUTE), "Updated 0 min ago");
  assert.equal(newDataAge("2026-12-22T08:16:26", Date.parse("2026-12-22T13:20:00Z")), null);
  assert.equal(newDataAge(undefined, Date.now()), null);
});

test("a status that isn't an object is refused", () => {
  for (const status of [null, undefined, 12, "12", [STATUS]]) {
    assert.throws(() => checkStatus(status), { name: "SchemaError", message: "status.json is not an object" });
  }
});
