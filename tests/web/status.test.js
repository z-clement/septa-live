import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { SCHEMA_VERSION, SchemaError, checkStatus } from "../../web/lib/status.js";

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

test("a status that isn't an object is refused", () => {
  for (const status of [null, undefined, 12, "12", [STATUS]]) {
    assert.throws(() => checkStatus(status), { name: "SchemaError", message: "status.json is not an object" });
  }
});
