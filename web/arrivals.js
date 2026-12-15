// Asking the Worker for arrivals at more stops than one request may name.

/** The most stops one `/bus/arrivals` request may name: the Worker's `MAX_STOPS`. */
export const MAX_STOPS = 20;

/** `ids` without repeats, in runs of at most `size`, in order. */
export function chunked(ids, size = MAX_STOPS) {
  const unique = [...new Set(ids)];
  const out = [];
  for (let i = 0; i < unique.length; i += size) out.push(unique.slice(i, i + size));
  return out;
}

/**
 * One arrivals body from the bodies of several requests.
 *
 * @param bodies `{feed_timestamp, arrivals}` from each request.
 * @returns `{feed_timestamp, arrivals}`: the arrivals sorted by
 *   `arrival ?? departure`, untimed visits last, each request's order kept
 *   among ties; the oldest `feed_timestamp`, so the age shown is never
 *   fresher than the oldest data, or null when any is unknown.
 */
export function joinArrivals(bodies) {
  const stamps = bodies.map((b) => b.feed_timestamp);
  const feed_timestamp = stamps.every(Number.isFinite) && stamps.length ? Math.min(...stamps) : null;
  return { feed_timestamp, arrivals: bodies.flatMap((b) => b.arrivals).sort(byTime) };
}

function byTime(a, b) {
  const ta = a.arrival ?? a.departure;
  const tb = b.arrival ?? b.departure;
  if (ta === null || tb === null) return (ta === null) - (tb === null);
  return ta - tb;
}
