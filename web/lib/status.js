// Checking phldetours.fyi's status.json before its other files are read.

/** The version of phldetours.fyi's data contract septa-live reads. */
export const SCHEMA_VERSION = 12;

export class SchemaError extends Error {
  constructor(message) {
    super(message);
    this.name = "SchemaError";
  }
}

const HOUR_MS = 60 * 60 * 1000;
/** `generated_at` with its offset, without which its moment would be a guess. */
const MOMENT = /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$/;

/** How long before `now` (ms since the epoch) the data was made, in ms, or NaN when `generatedAt` can't be read. */
const ageOf = (generatedAt, now) => (typeof generatedAt === "string" && MOMENT.test(generatedAt) ? now - Date.parse(generatedAt) : NaN);

/**
 * The age of data phldetours.fyi made in the last hour, in whole minutes.
 *
 * @returns "Updated 12 min ago"; or null for older data, which has
 *   oldDataNotice()'s notice, or data whose age can't be read.
 */
export function newDataAge(generatedAt, now) {
  const age = ageOf(generatedAt, now);
  return age <= HOUR_MS ? `Updated ${Math.max(0, Math.floor(age / 60_000))} min ago` : null;
}

/**
 * What the page says of data phldetours.fyi made more than an hour ago,
 * four times as long as it takes to publish again.
 *
 * @param generatedAt `status.json`'s `generated_at`.
 * @param {number} now ms since the epoch.
 * @returns the notice, its age rounded down to hours, then days; or null
 *   for newer data, or data whose age can't be read.
 */
export function oldDataNotice(generatedAt, now) {
  const age = ageOf(generatedAt, now);
  if (!(age > HOUR_MS)) return null;
  const hours = Math.floor(age / HOUR_MS);
  const [count, unit] = hours < 24 ? [hours, "hour"] : [Math.floor(hours / 24), "day"];
  return `Detours were last updated ${count} ${unit}${count === 1 ? "" : "s"} ago.`;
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
