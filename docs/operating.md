# Operating Curbside

Curbside has two deployed parts: the **Worker**, on Cloudflare, and the
**page**, on GitHub Pages. They are deployed separately. The page calls
the Worker cross-origin, so either can be redeployed without the other,
as long as the Worker's API ([api.md](api.md)) doesn't change. When the
API gains something the page uses, deploy the Worker first.

## The Worker

The Worker runs on Cloudflare's Workers Paid plan
([architecture.md](architecture.md#decisions) says why). It needs no
bindings, secrets or environment variables.

### Deploying

The Worker is a handful of ES modules in `worker/`, deployed as one file
pasted into the Cloudflare dashboard, so no Cloudflare tooling is needed:

1. `npm run bundle` (or `node worker/bundle.js`) writes `dist/worker.js`:
   the modules in `worker/` merged into one file, in dependency order.
2. In the Cloudflare dashboard, open the Worker (or create one), choose
   **Edit code**, replace the whole file with `dist/worker.js`, and
   deploy.
3. Check it: `curl -s https://<worker>/bus/vehicles | head -c 300` shows
   a `feed_timestamp` a few seconds old.

`node --test` checks the merged file too (`tests/worker/bundle.test.js`),
so a bundle built from a passing tree is safe to paste.

### Watching it

In the dashboard's **Logs**, look for:

- 502s: SEPTA's feed was down or didn't decode. They pass on their own;
  meanwhile the page keeps its last answer until it is 2 minutes old,
  then says "Live vehicles are unavailable right now" (the vehicle
  positions feed) or "Live times are unavailable right now" (the trip
  updates feed).
- 500s: a bug. The log holds the stack trace.
- "different request context" warnings or hung requests: a feed fetch
  shared between requests outlived the one that started it. Each shared
  fetch is already handed to `ctx.waitUntil` (`worker/index.js`), so
  these shouldn't appear.

## The page

The page is `web/` as it is: static files, no build step. A push to
`main` runs the tests and the browser test
(`.github/workflows/tests.yml`) and, when both pass, publishes `web/` to
GitHub Pages (`.github/workflows/pages.yml`). A pull request runs the
same two and publishes nothing. If the browser test or the deploy fails
for a reason that isn't the page's, **Re-run failed jobs** on the run's
page tries it again.

### Setting up Pages (once)

1. In the repository's **Settings → Pages**, set **Source** to **GitHub
   Actions**, and **Custom domain** to the page's address
   (`live.phldetours.fyi`).
2. At the domain's DNS provider, add a `CNAME` record from the
   subdomain (`live`) to `<github-user>.github.io`. If the provider
   proxies records (Cloudflare's orange cloud), set this one to **DNS
   only**, so GitHub can issue the certificate.
3. Once the certificate is issued, tick **Enforce HTTPS** in the same
   settings.

### What the page depends on

| Service | Address | When it is down |
|---|---|---|
| The Worker | `WORKER` in `web/app/config.js` | No vehicles or times; a notice says so. |
| phldetours.fyi | `DETOURS_DATA` in `web/app/config.js` | No routes, stops or detours; a notice says so. |
| OpenFreeMap | `TILES` in `web/lib/basemap.js` | No base map. |

The page has no service worker and caches nothing itself: without a
connection the installed app fails as the page does in a browser, so
nothing old can show as current.

## Running your own copy

To run Curbside against your own Worker, or host the page elsewhere:

1. Deploy the Worker as above, under any name.
2. Set `WORKER` in `web/app/config.js` to its address.
3. Publish `web/` on any static host. It needs no server-side code; it
   must be served over HTTPS for the browser to offer the rider's
   location.
4. Point `homepage` in `package.json`, `og:image` in `web/index.html`,
   and the Pages workflow's comment at the new address.

phldetours.fyi's data is public and sent with
`access-control-allow-origin: *`, so a copy can read it as this one
does. Keep the map's credits (OpenFreeMap, OpenMapTiles and
OpenStreetMap: `TILES_CREDIT` in `web/lib/basemap.js`), and change them
with the tiles.
