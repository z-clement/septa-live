// The Worker's entry point: HTTP in and out, around the request handling
// in api.js and the feed cache in feeds.js.

import { buildBody, parseRequest } from "./api.js";
import { UpstreamError, createFeedCache } from "./feeds.js";

/** How long a browser may reuse a response built from a feed, in seconds. */
export const BROWSER_MAX_AGE = 5;

/**
 * Answer one request.
 *
 * @param {Request} request
 * @param {(name: string) => Promise<object>} getFeed as `createFeedCache`
 *   returns.
 * @returns {Promise<Response>} JSON, readable from any origin. A response
 *   built from a feed may be cached briefly; errors may not. A feed that
 *   can't be had is a 502, and any other failure a 500.
 */
export async function handle(request, getFeed) {
  try {
    const parsed = parseRequest(request.method, new URL(request.url));
    if ("error" in parsed) {
      const extra = parsed.status === 405 ? { allow: "GET, HEAD" } : {};
      return respond(request, parsed.status, { error: parsed.error }, false, extra);
    }
    let feed;
    try {
      feed = await getFeed(parsed.feed);
    } catch (err) {
      if (!(err instanceof UpstreamError)) throw err;
      return respond(request, 502, { error: err.message }, false);
    }
    const { status, body } = buildBody(parsed, feed);
    return respond(request, status, body, true);
  } catch (err) {
    console.error(err);
    return respond(request, 500, { error: "internal error" }, false);
  }
}

function respond(request, status, body, cacheable, extra = {}) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "cache-control": cacheable ? `public, max-age=${BROWSER_MAX_AGE}` : "no-store",
    ...extra,
  };
  return new Response(request.method === "HEAD" ? null : JSON.stringify(body), { status, headers });
}

// One cache per isolate, so it outlives a single request.
const getFeed = createFeedCache({ fetchFn: (url, init) => fetch(url, init), now: () => Date.now() });

export default {
  fetch(request, env, ctx) {
    return handle(request, (name) => {
      const feed = getFeed(name);
      // A fetch shared with later requests must outlive this one, even if
      // its client goes away.
      ctx.waitUntil(feed.catch(() => {}));
      return feed;
    });
  },
};
