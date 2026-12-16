# septa-live

A live SEPTA bus map: where the buses are, the stops, and when buses
arrive at a selected stop or at the stops nearby, drawn over the detours
that [phldetours.fyi](https://phldetours.fyi/) publishes. It is planned
to live at `live.phldetours.fyi`. Riders see it as **Curbside**;
septa-live is the project's name. Curbside isn't SEPTA's, so its name
leaves SEPTA's out.

It has two parts:

- **A Worker** (Cloudflare). SEPTA's GTFS-realtime feeds send no CORS
  headers, so a browser can't read them directly. The Worker fetches the
  vehicle and trip updates feeds, caches them for a few seconds, decodes
  them and serves trimmed JSON with CORS.
- **A page** (static MapLibre GL JS, plain ES modules, no build step). It
  reads phldetours.fyi's published data directly (`/data/`, schema
  version 12: routes, detours and stops) and draws the live data from
  the Worker on top.

septa-live is a separate project from the detours site. It reads
phldetours.fyi's published data like any other client does.

## Running the page

The page is `web/`, served as static files; it has no build step. Locally:

    python -m http.server 8765 -d web

then open `http://localhost:8765/`. The map's position is kept in the
address (`#zoom/lat/lon`), so a view can be reopened or shared. Its
third-party files are vendored under `web/vendor/` and its map glyphs are
in `web/glyphs/`; each folder's README says where they came from.

`http.server` sends no `Cache-Control`, so after a change the browser
may keep an old copy of one module beside a new copy of another, and the
page fails in ways the code can't (a MapLibre validation error, say).
Reload with the cache bypassed, or tick DevTools' "Disable cache", before
debugging.

Tests: `node --test`.

## The Worker's API

At `https://septa-live.zclement.workers.dev`. All GET (or HEAD), all
JSON, readable from any origin. Every body has
`feed_timestamp`: the feed header's time, in POSIX seconds.

| Path | Body |
|---|---|
| `/bus/vehicles` | `{feed_timestamp, vehicles}`: every vehicle in the feed (`route_id`, `trip_id`, `direction_id`, `lon`, `lat`, `bearing`, `timestamp`, `stop_id`, `current_status` (`INCOMING_AT`, `STOPPED_AT` or `IN_TRANSIT_TO`, about `stop_id`), `vehicle_id`; any of them may be null). |
| `/bus/arrivals?stops=<id>,<id>` | `{feed_timestamp, arrivals}`: each visit of a trip to one of up to 20 stops (`stop_id`, `arrival`, `departure`, `status`, `route_id`, `direction_id`, `trip_id`, `trip_status`, `vehicle_id`, `stop_sequence`), by time; visits with no time, such as skipped stops, last. |
| `/bus/trips/<trip_id>` | `{feed_timestamp, trip}`: the trip's upcoming stops; 404 if the feed has no update for it. |
| `/bus/routes/<route_id>` | `{feed_timestamp, trips}`: every trip update of the route, each as `/bus/trips` gives it, in the feed's order; empty when the feed has none for it. |
| `/bus/vehicles/<vehicle_id>/trips` | `{feed_timestamp, trips}`: every trip update naming the vehicle, on any route (its trip now and the next ones), each as `/bus/trips` gives it, in the feed's order; empty when the feed has none for it. |

A response built from a feed may be cached for 5 s. A bad request is a
4xx, a feed SEPTA didn't serve or that doesn't decode is a 502, and
neither is cached: the Worker never answers with older data in place of
a failed fetch. Each Worker instance fetches a feed at most every 15 s.

## Deploying the Worker

The Worker runs on the Workers Paid plan: decoding the trip updates feed
takes more than the free plan's 10 ms of CPU.

1. `node worker/bundle.js` writes `dist/worker.js`, the modules in
   `worker/` merged into one file.
2. In the Cloudflare dashboard, open the Worker, choose **Edit code**,
   replace the whole file with `dist/worker.js` and deploy.

`node --test` runs every test, including one of the merged file.

## Publishing the page

The page is `web/` as it is, with no build. A push to `main` runs the
tests and, when they pass, publishes `web/` to GitHub Pages
(`.github/workflows/pages.yml`). Set up once:

1. In the repository's **Settings → Pages**, set **Source** to
   **GitHub Actions**, and **Custom domain** to `live.phldetours.fyi`.
2. At phldetours.fyi's DNS provider, add a `CNAME` record from `live`
   to `z-clement.github.io`. If the provider proxies records (Cloudflare's
   orange cloud), set this one to **DNS only**, so GitHub can issue the
   certificate.
3. Once the certificate is issued, tick **Enforce HTTPS** in the same
   settings.

Status: early. `PLAN.md` lists the features, the next steps and open
questions.
