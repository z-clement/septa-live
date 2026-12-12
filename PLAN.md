# septa-live: kickoff plan

A live SEPTA bus map: where the buses are, the stops, and when buses
arrive at a selected stop, drawn over the detours that
[phldetours.fyi](https://phldetours.fyi/) publishes. It's a separate
project from `~/Projects/septa-detours` (the detours site). That repo is
a reference only: this project doesn't edit it or import it.

## Decisions already made

- **Goal:** a live bus map in the spirit of rider apps such as Transit,
  with fewer features and no trip planning. The features are listed in
  "Features" below.
- **Our own design.** septa-live has its own visual style, design
  guidelines, name and logo. It doesn't copy Transit's (or any other
  app's) look: no copied icons, colours, card layouts, real-time
  indicators or wording. Common map conventions (a map with a list of
  arrivals below it) are fine; distinctive ones are not. The guidelines
  are a step of their own, before the page.
- **Hosting:** `live.phldetours.fyi`, the page on septa-live's own
  GitHub Pages site. phldetours.fyi's DNS is at the registrar (A/AAAA
  records to GitHub Pages for `septa-detours`), so the subdomain is one
  more DNS record there, and nothing changes in septa-detours. The page
  calls the Worker cross-origin.
- **Home-screen icon:** a unique logo, distinct from phldetours.fyi's,
  with a web app manifest so the page installs to a phone's home screen
  with that icon.
- **Coupling:** septa-live reads phldetours.fyi's published data like any
  other client does. It doesn't import the `septa_detours` package, and
  nothing in septa-detours changes.
- **Scope:** the bus feed only (`septa-pa-us`). That includes its
  trolleys, trackless trolleys and M1. Regional Rail (`septarail-pa-us`)
  comes later.
- **Vehicles with no trip** are drawn greyed out, with a note on the page
  that they may be hidden later.
- **Cost:** Cloudflare Workers Paid ($5 a month: 10 million requests and
  30 million CPU ms a month, 30 s CPU per request). The free plan's 10 ms
  CPU per request is too little: decoding the 710 KB trip updates feed
  takes about 13-45 ms on a desktop (vehicles: about 1 ms). Decoding once
  per 15 s cache period costs about 5 million CPU ms a month for each
  place the cache lives. The user is open to cheap paid options that
  allow more frequent updates or more visitors: weigh those at each step
  rather than assuming free only.
- **Feed:** GTFS-realtime, not TransitView. Its `trip_id`/`route_id` join
  to static GTFS, the same IDs septa-detours' data uses. The decoder is
  hand-written (`worker/gtfsrt.js`), with no dependencies.

## Features (first version)

| Feature | Data it needs | Source |
|---|---|---|
| Live buses on a map: route colour and number, direction arrow when a bearing exists, the age of each position, greyed vehicles with no trip | vehicle positions | GTFS-RT Vehicle (decoded now) |
| Detours underneath | detour geometry | phldetours.fyi `/data/` |
| Pick a route: its line, its stops, its buses | route shapes, the route's stops in order, stop locations and names | phldetours.fyi (shapes); static GTFS `stops.txt` and `route_stops.txt` |
| Tap a stop: upcoming arrivals by route, as live countdowns, with skipped stops and cancelled trips marked | arrival times per stop, trip and stop status | GTFS-RT Trip updates |
| Tap a bus: route, direction, last update, its next stops with times | the trip's arrival times | GTFS-RT Trip updates (same data) |
| Nearby: from the phone's location, the closest stops and their next arrivals | stop locations, arrivals | static GTFS stops and Trip updates; geolocation in the browser |
| Installable, with its own icon | logo, web app manifest | made in this repo |

**Not in this version:** trip planning, alerts and notifications, and
scheduled-only times (these would need `stop_times.txt`, which is huge).
A stop with no prediction says so, rather than showing a schedule.
Cheap to add later: crowding (`occupancy_status`, on 428 of 920
vehicles).

## Facts checked

- **SEPTA's live feeds send no CORS headers.** This applies to both
  `https://www3.septa.org/gtfsrt/septa-pa-us/Vehicle/rtVehiclePosition.pb`
  (about 70 KB, `Last-Modified` a few seconds old) and
  `https://www3.septa.org/api/TransitViewAll/index.php` (JSON). A browser
  can't read either one directly, so a proxy is needed.
- **phldetours.fyi's data is readable from any origin.** GitHub Pages
  sends `access-control-allow-origin: *` with `cache-control: max-age=600`.
  The septa-live page can fetch it directly.
- **What the feeds hold.** This comes from the snapshots in
  `tests/fixtures/` (Saturday 2026-12-12, 16:08 Philadelphia time), read
  with `protoc --decode_raw`, and from HEAD requests for the other URLs.
  - `septa-pa-us/Vehicle/rtVehiclePosition.pb`: 920 entities, all
    vehicle positions (no trip updates or alerts mixed in). 515 have a
    trip, and 405 have none (no route, so they can't be joined). It
    covers buses (route_type 3, including `M1_BUS` and `BLVDDIR`), the
    T1-T5 and G1 trolleys (0), trackless trolleys 59, 66 and 75 (11),
    and M1 (1).
  - **Its `route_id`s match bus GTFS exactly**: all 119 are in
    `routes.txt` under the new names (`T1`, `M1`, `124`, `K`); none are
    old names.
  - **L1, B1, D1 and D2 appear in neither feed**, though they run on a
    Saturday afternoon. No live data for them has been found.
  - Fields present per vehicle: position lat/lon (all), speed (895 of
    920), **bearing (only 323 of 920)**, timestamp (all), vehicle
    id/label (all), occupancy (428). A trip carries trip_id, start
    time/date, schedule_relationship (always 0), route_id and
    direction_id.
  - TransitView: 425 vehicles on 116 routes, all of them also in
    GTFS-RT (which has 3 more: 98, 131, 139). Every vehicle has a trip
    and a heading. It adds no routes.
  - The same host serves `septa-pa-us/Trip/rtTripUpdates.pb` (~700 KB)
    and `septa-pa-us/Service/rtServiceAlerts.pb` (~70 KB).
    `Alert/rtServiceAlerts.pb` returns 404.
  - **Trip updates** (a snapshot to temp, 16:21, not yet a fixture),
    decoded with `protoc --decode`: 1,349 trips (828 with a vehicle id),
    29,035 stop-time updates. Each has `stop_id`, `stop_sequence` and an
    **absolute** `arrival.time` (28,960; a few have only `departure`), and
    3,458 carry `uncertainty`. Statuses: 1,190 `SKIPPED` stops and 165
    `CANCELED`. Only upcoming stops of each trip are listed. Arrivals at a
    stop therefore need no static schedule.
  - **Stops are not in phldetours.fyi's data** (its contract has none).
    Static GTFS from [septadev/GTFS](https://github.com/septadev/GTFS)
    releases has `stops.txt` (14,054 stops: id, code, name, lat, lon,
    wheelchair_boarding) and SEPTA's own `route_stops.txt` (21,026 rows:
    route_id, direction_id, stop_id, sort order).
  - **Regional Rail has its own feeds** under `septarail-pa-us/` (the
    same Vehicle, Trip and Service paths). Its vehicle feed held 36
    trains on 12 route_ids, all in rail GTFS (`AIR`, `TRE`...). Its trips
    carry only trip_id, route_id and direction_id. Not saved as a
    fixture.

## The data septa-live reads (phldetours.fyi, contract v11)

The source of truth is `septa-detours/src/septa_detours/export/contract.py`.
Under `https://phldetours.fyi/data/`:

| File | Contents |
|---|---|
| `status.json` | Build info and totals. Read it first, and check `schema_version` (11). |
| `routes.json` | `RouteEntry[]`: `key` (`<feed>-<route_id>`, e.g. `bus-21`), `feed`, `route_id`, `short_name`, `mode`, `color`, `bounds`, detour counts. |
| `network.geojson` | Every route's lines (`key`, `direction_id`, `mode`, `color`). |
| `starts.geojson` | One Point per placed detour (`key`, `source_key`, `kind`, `color`, `start`, `end`, `hours_*`). |
| `skipped.geojson` | The skipped stretch of each detour (same properties). |
| `paths.geojson` | Each detour's path (same properties). |
| `routes/<key>.json` | `RouteDetail`: directions, shapes, and the route's detours. |

A GTFS-RT vehicle joins to these by `feed` + `route_id` → `key`. Treat a
`schema_version` other than 11 as an error, not something to guess
around: the contract changes on purpose.

## Proposed shape

1. **Live data: a Cloudflare Worker.** It fetches the vehicle and trip
   updates feeds, caches them for about 10-15 s (so many visitors cause
   one upstream fetch), decodes them, and serves trimmed JSON with CORS:
   all vehicles, arrivals for one stop, and the upcoming stops for one
   trip. The endpoints follow from the features above. septa-detours
   deploys its Worker by pasting one `worker.js` into the Cloudflare
   dashboard, with no `wrangler` (see its `docs/operating.md`). Here the
   decoder is a separate module, so that needs deciding.
   - **Protobuf decoder:** hand-written, for just the fields needed
     (`worker/gtfsrt.js`). It needs no npm packages, no vendored code
     and no build step.
2. **Static data: stops.** A script turns a septadev/GTFS release into
   small JSON files (each route's stops in order; all stops for
   "nearby"), published with the page. It runs when SEPTA publishes a
   new release, not live.
3. **Page:** static MapLibre GL JS 5 with plain ES modules and no build,
   matching septa-detours. It is hosted at `live.phldetours.fyi` and
   installable with its own icon. Pure modules are tested with
   `node --test`.
4. **Later:** flag vehicles that are off their route's shape near a
   detour, and stops the feed marks `SKIPPED`, as evidence that a detour
   is running (or has ended).

## Steps (one commit each; stop for review after each)

Steps 1-5 are done (repo setup, the snapshot script, the vehicle
decoder, the trip updates snapshot, the trip updates decoder): see
`git log`. **Start with step 6.**

`node ingest/snapshot.js` must run outside Claude Code's sandbox: Node
20's `fetch` ignores the sandbox's proxy variables, so DNS fails
(`EAI_AGAIN`). `curl` works inside the sandbox.

`tools/mutate-gtfsrt.mjs` (local, gitignored) applies a list of
mutations to `worker/gtfsrt.js` and runs its tests:
`node tools/mutate-gtfsrt.mjs .`. Add to it when the decoder changes.

6. `worker:` the Worker itself: fetching, caching, the endpoints, CORS,
   and errors (for example, an upstream failure says so rather than
   serving old data as current). Runs on the paid plan (see Cost above).
   - **First:** ask the user how it's deployed (see Open questions); the
     answer decides whether `worker/` stays as ES modules or gets merged
     into one file.
   - **Inputs:** `decodeVehiclePositions` and `decodeTripUpdates` in
     `worker/gtfsrt.js`; their doc comments give the output shapes, and
     both throw `DecodeError` on a bad feed. The feed URLs are in
     `ingest/snapshot.js` (`SOURCES`).
   - **Shape:** keep the request handling pure (decoded feeds and a
     request in, a response body and status out), tested with the
     fixtures (`vehicle-positions/20261212T213011Z` and
     `trip-updates/20261212T213011Z` were fetched together, so they
     join); keep `fetch`, the cache and `Date.now()` at the edge.
   - Likely several commits: the pure joins and endpoint bodies first,
     then the fetch/cache edge, then the deploy setup.
7. `stops:` the static stops script and its output format (ask where it
   runs: by hand, or a scheduled GitHub Action).
8. `design:` the design guidelines, the name and the logo, worked out
   with the user.
9. `web:` the page, one feature at a time, in the order of the Features
   table.

## Open questions for the user

- How the Worker is deployed: pasted into the dashboard (the decoder
  merged in by a small script), or with `wrangler` (handles modules, has
  a local dev server, adds an npm tool). Settle before step 6.
- Where the stops script runs. Settle before step 7.
- Design guidelines, name and logo (step 8).
- The DNS record for `live.phldetours.fyi` is the user's to add at the
  registrar, when the page is ready.
