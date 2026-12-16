// Fetching and caching the live feeds. `fetch` and the clock are passed in,
// so this runs under `node --test` with no network.

import { DecodeError, decodeTripUpdates, decodeVehiclePositions } from "./gtfsrt.js";

export const FEEDS = {
  vehicles: {
    url: "https://www3.septa.org/gtfsrt/septa-pa-us/Vehicle/rtVehiclePosition.pb",
    decode: decodeVehiclePositions,
  },
  trips: {
    url: "https://www3.septa.org/gtfsrt/septa-pa-us/Trip/rtTripUpdates.pb",
    decode: decodeTripUpdates,
  },
};

/** How long a decoded feed is served before it is fetched again, from when its fetch settles. */
export const TTL_MS = 15_000;
/** How long a failed fetch is remembered, so a struggling feed isn't asked again by every request. */
export const ERROR_TTL_MS = 5_000;
/** How long a fetch from SEPTA may take before it counts as failed. */
export const UPSTREAM_TIMEOUT_MS = 8_000;

/** A feed that couldn't be fetched or decoded. */
export class UpstreamError extends Error {
  name = "UpstreamError";
}

/**
 * Make a cache of decoded feeds.
 *
 * @param {{fetchFn: typeof fetch, now: () => number, feeds?: typeof FEEDS}}
 *   deps `now` in ms; `feeds` defaults to `FEEDS`.
 * @returns {(name: string) => Promise<object>} Resolves to the
 *   decoded feed. A feed is fetched at most once per `TTL_MS`, and callers
 *   that ask while a fetch is under way share it. A failed fetch, a non-2xx
 *   status or a `DecodeError` rejects with `UpstreamError`; any other error
 *   is rethrown as is. Failures are kept for `ERROR_TTL_MS`, and an older
 *   good copy is never served in their place.
 */
export function createFeedCache({ fetchFn, now, feeds = FEEDS }) {
  const entries = new Map();
  return function getFeed(name) {
    const entry = entries.get(name);
    if (entry && now() < entry.expires) return entry.promise;
    const promise = load(feeds[name], name, fetchFn);
    const fresh = { promise, expires: Infinity };
    entries.set(name, fresh);
    // Dated from when the fetch settles, so a slow fetch still gets its
    // full lifetime.
    promise.then(
      () => (fresh.expires = now() + TTL_MS),
      () => (fresh.expires = now() + ERROR_TTL_MS),
    );
    return promise;
  };
}

async function load(feed, name, fetchFn) {
  let bytes;
  try {
    const response = await fetchFn(feed.url, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
    if (!response.ok) throw new UpstreamError(`the ${name} feed returned HTTP ${response.status}`);
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch (err) {
    if (err instanceof UpstreamError) throw err;
    throw new UpstreamError(`the ${name} feed could not be fetched: ${err.message}`);
  }
  try {
    return feed.decode(bytes);
  } catch (err) {
    if (!(err instanceof DecodeError)) throw err;
    throw new UpstreamError(`the ${name} feed could not be decoded: ${err.message}`);
  }
}
