# septa-live

A live SEPTA bus map: where the buses are, the stops, and when buses
arrive at a selected stop or at the stops nearby, drawn over the detours
that [phldetours.fyi](https://phldetours.fyi/) publishes. It is planned
to live at `live.phldetours.fyi`.

It has three parts:

- **A Worker** (Cloudflare). SEPTA's GTFS-realtime feeds send no CORS
  headers, so a browser can't read them directly. The Worker fetches the
  vehicle and trip updates feeds, caches them for a few seconds, decodes
  them and serves trimmed JSON with CORS.
- **Static stop data**, built from SEPTA's published GTFS.
- **A page** (static MapLibre GL JS, plain ES modules, no build step). It
  reads phldetours.fyi's published data directly (`/data/`, schema
  version 11) and draws the live data from the Worker on top.

septa-live is a separate project from the detours site. It reads
phldetours.fyi's published data like any other client does.

## The Worker's API

At `https://septa-live.zclement.workers.dev`. All GET (or HEAD), all
JSON, readable from any origin. Every body has
`feed_timestamp`: the feed header's time, in POSIX seconds.

| Path | Body |
|---|---|
| `/bus/vehicles` | `{feed_timestamp, vehicles}`: every vehicle in the feed (`route_id`, `trip_id`, `direction_id`, `lon`, `lat`, `bearing`, `timestamp`, `vehicle_id`; any of them may be null). |
| `/bus/arrivals?stops=<id>,<id>` | `{feed_timestamp, arrivals}`: each visit of a trip to one of up to 20 stops (`stop_id`, `arrival`, `departure`, `status`, `route_id`, `direction_id`, `trip_id`, `trip_status`, `vehicle_id`, `stop_sequence`), by time; visits with no time, such as skipped stops, last. |
| `/bus/trips/<trip_id>` | `{feed_timestamp, trip}`: the trip's upcoming stops; 404 if the feed has no update for it. |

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

Status: early. `PLAN.md` lists the features, the next steps and open
questions.
