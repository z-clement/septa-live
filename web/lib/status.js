// Checking phldetours.fyi's status.json before its other files are read.

/** The version of phldetours.fyi's data contract septa-live reads. */
export const SCHEMA_VERSION = 12;

export class SchemaError extends Error {
  constructor(message) {
    super(message);
    this.name = "SchemaError";
  }
}

/**
 * Check that phldetours.fyi publishes the contract septa-live reads.
 *
 * @param status the parsed `status.json`.
 * @throws {SchemaError} unless `status` is an object whose
 *   `schema_version` is exactly SCHEMA_VERSION. Another version, even a
 *   newer one, is refused, since a file's shape may have changed with it.
 */
export function checkStatus(status) {
  if (typeof status !== "object" || status === null || Array.isArray(status)) {
    throw new SchemaError("status.json is not an object");
  }
  const found = status.schema_version;
  if (found !== SCHEMA_VERSION) {
    throw new SchemaError(`status.json has schema_version ${JSON.stringify(found)}, not ${SCHEMA_VERSION}`);
  }
}
