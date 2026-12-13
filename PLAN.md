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
  (`DESIGN.md`) are a step of their own, before the page.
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
| Pick a route: its line, its stops, its buses | route shapes, the route's stops in order, stop locations and names | phldetours.fyi (`routes/<key>.json`: shapes, each direction's stops) |
| Tap a stop: upcoming arrivals by route, as live countdowns, with skipped stops and cancelled trips marked | arrival times per stop, trip and stop status | GTFS-RT Trip updates |
| Tap a bus: route, direction, last update, its next stops with times | the trip's arrival times | GTFS-RT Trip updates (same data) |
| Nearby: from the phone's location, the closest stops and their next arrivals | stop locations, arrivals | phldetours.fyi `stops.geojson` and Trip updates; geolocation in the browser |
| Saved stops: the rider's own stops, listed before the nearby ones, with their next arrivals | the saved stop IDs, arrivals | kept in the browser; Trip updates |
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
  - **Cancelled trips list no stops** (the 21:30 fixture: 176 `CANCELED`
    trips, none with a stop-time update), so a stop's arrivals can't show
    which cancelled trips would have served it without `stop_times.txt`.
    Some predicted times are up to 53 minutes older than the feed's own
    timestamp; the Worker passes them through.
  - **The two feeds join cleanly** (21:30 fixtures): `trip_id` is unique in
    trip updates, and 505 of the 506 vehicles with a trip find it there,
    with the same `vehicle_id` and `route_id`. Two trips loop back through
    a stop, so they arrive there twice.
  - **phldetours.fyi's stops join the live feed** (its 2026-12-13
    `stops.geojson` against the 21:30 trip updates fixture): all 11,065
    stop IDs in trip updates are bus stops there. Two stops leave out a
    route whose trips serve them (SEPTA's `route_stops.txt` omits it:
    route 81 at `31242`, route 95 at `21218`), so a stop's routes come
    from its arrivals as well as its `routes` list. `stops.geojson` is
    2.7 MB, 305 KB gzipped.
  - **Regional Rail has its own feeds** under `septarail-pa-us/` (the
    same Vehicle, Trip and Service paths). Its vehicle feed held 36
    trains on 12 route_ids, all in rail GTFS (`AIR`, `TRE`...). Its trips
    carry only trip_id, route_id and direction_id. Not saved as a
    fixture.

## The data septa-live reads (phldetours.fyi, contract v12)

The source of truth is `septa-detours/src/septa_detours/export/contract.py`.
Under `https://phldetours.fyi/data/`:

| File | Contents |
|---|---|
| `status.json` | Build info and totals. Read it first, and check `schema_version` (12). |
| `routes.json` | `RouteEntry[]`: `key` (`<feed>-<route_id>`, e.g. `bus-21`), `feed`, `route_id`, `short_name`, `mode`, `color`, `bounds`, detour counts. |
| `network.geojson` | Every route's lines (`key`, `direction_id`, `mode`, `color`). |
| `starts.geojson` | One Point per placed detour (`key`, `source_key`, `kind`, `color`, `start`, `end`, `hours_*`). |
| `skipped.geojson` | The skipped stretch of each detour (same properties). |
| `paths.geojson` | Each detour's path (same properties). |
| `stops.geojson` | One Point per served stop (`feed`, `stop_id`, `name`, `wheelchair`, `routes`: route keys joined with commas). |
| `routes/<key>.json` | `RouteDetail`: directions (each with its stops in SEPTA's order: an order, not a path), shapes, and the route's detours (with `bypassed_stops`). |

A GTFS-RT vehicle joins to these by `feed` + `route_id` → `key`, and a
trip update's `stop_id` to a stop by `feed` + `stop_id`. Treat a
`schema_version` other than 12 as an error, not something to guess
around: the contract changes on purpose.

## Proposed shape

1. **Live data: a Cloudflare Worker.** It fetches the vehicle and trip
   updates feeds, caches them for about 10-15 s (so many visitors cause
   one upstream fetch), decodes them, and serves trimmed JSON with CORS:
   all vehicles, arrivals for one stop, and the upcoming stops for one
   trip. The endpoints follow from the features above. septa-detours
   deploys its Worker by pasting one `worker.js` into the Cloudflare
   dashboard, with no `wrangler` (see its `docs/operating.md`).
   septa-live's Worker is deployed the same way: `worker/` stays as ES
   modules, and a small script merges them into one file to paste.
   - **Protobuf decoder:** hand-written, for just the fields needed
     (`worker/gtfsrt.js`). It needs no npm packages, no vendored code
     and no build step.
2. **Static data: stops.** Read from phldetours.fyi like the rest of its
   data: each route's stops in order from `routes/<key>.json`, all stops
   for "nearby" from `stops.geojson`.
3. **Page:** static MapLibre GL JS 5 with plain ES modules and no build,
   matching septa-detours. It is hosted at `live.phldetours.fyi` and
   installable with its own icon. Pure modules are tested with
   `node --test`.
4. **Later:** flag vehicles that are off their route's shape near a
   detour, and stops the feed marks `SKIPPED`, as evidence that a detour
   is running (or has ended).

## Steps (one commit each; stop for review after each)

Steps 1-7 are done (repo setup, the snapshot script, the vehicle
decoder, the trip updates snapshot, the trip updates decoder, the
Worker; stops need no step): see `git log`. The Worker is deployed; one
check is left with the user (see step 6). **Start with step 8.**

`node ingest/snapshot.js` must run outside Claude Code's sandbox: Node
20's `fetch` ignores the sandbox's proxy variables, so DNS fails
(`EAI_AGAIN`). `curl` works inside the sandbox.

`tools/mutate-<module>.mjs` (local, gitignored: `gtfsrt`, `api`,
`feeds`, `index`, `bundle`) each apply a list of mutations to
`worker/<module>.js` and run its tests: `node tools/mutate-api.mjs .`.
Add to them when the code changes.

6. `worker:` the Worker. Deployed at
   `https://septa-live.zclement.workers.dev`; README covers its API and
   how to deploy it. Every endpoint and error answered as tested against
   the live feeds. Left, with the user: check the Worker's logs show no
   warnings about promises shared between requests (a feed fetch started
   by one request is awaited by others; the starting request keeps it
   alive with `ctx.waitUntil`).
7. `stops:` not needed: phldetours.fyi publishes the stops (contract
   v12), and they join the live feed (see Facts checked).
8. `design:` the design guidelines, the name and the logo, worked out
   with the user, starting with the look. What is settled is in
   `DESIGN.md`; what is open is below.
   - **Start here: Sketch 2 waits for the user's answers.** Show the
     three boards (`tools/design-sketches/sketch2-*.png`) and ask the
     questions below. Record each settled answer in `DESIGN.md` and drop
     it from here.
   - **Sketch 2** puts the home screen at Broad & Erie (the 21:30
     fixtures, a Saturday at 4:30 pm) in three directions. Each board
     shows the home screen in light and in dark, and the list pulled up
     and scrolled.
     - *High-vis:* black sign bars; lime marks the rider and their stops;
       barricade stripes for closures; the bars turn lime in dark mode.
       Risk: lime means both "yours" and "closed".
     - *Enamel:* cobalt plates with a white keyline and rounded corners,
       on a cream map. Risks: the calmest of the three, so the nearest to
       the subdued, corporate look DESIGN.md rules out; cobalt is close
       to the L1's blue.
     - *Poster:* huge condensed numbers and headings, aqua signs in
       capitals, and a map with no buildings where bus streets are bold
       lines. Risk: capitals read slower than mixed case.
     - All three try one rule for DESIGN.md's "a vehicle never looks like
       a stop": places are square, vehicles are round. Stop keys (a
       letter, or a star for a saved stop) are square tags. A vehicle is
       a round marker in its route colour, with a nose toward its heading
       only when the feed gives a bearing; markers bunched at one spot
       fan out on leader lines.
   - **Questions on Sketch 2:**
     1. Which direction, or which parts of each?
     2. Do the round markers read as vehicles at a glance?
     3. Do the list's route badges go round too? Recommended: no; a badge
        names a route, and a round marker is one vehicle.
     4. Is magenta (`#D500F9`: phldetours.fyi's detour colour, used by no
        route) the one colour for detours and closures in both apps, so
        the accent means only the rider and their stops? Recommended:
        yes.
     5. Stop names in capitals or in mixed case?
     6. Is the energy right, and does anything still feel generic?
   - **Still to design**, after Sketch 2: the network overview without a
     location; the laptop and desktop layout; picking a route (every
     sketch has a "Find a route or stop" field, not yet discussed); the
     stop, vehicle and route panels; route colours across the modes (bus,
     trolley, trackless, metro); greyed vehicles with no trip; the age of
     a position and of the feed (`feed_timestamp`); live countdowns,
     skipped stops (no time) and cancelled trips; wheelchair access; the
     detour lines; the name, the logo and the home-screen icon.
   - **Sketch tools** (local, in the gitignored `tools/design-sketches/`):
     `prepare.mjs` gathers one place's base map (decoded from the
     OpenFreeMap tiles in `tiles/`), stops, arrivals, vehicles and
     detours into `sketch-data.json`; `board2.mjs` draws one Sketch 2
     board as SVG (`board.mjs`: Sketch 1); `render-boards2.sh` draws all
     three and renders them to PNG with `rsvg-convert` and the fonts in
     `fonts/`. `get-tiles.sh` and `get-fonts.sh` fetch the downloads
     again.
9. `web:` the page, one feature at a time, in the order of the Features
   table.

## Open questions for the user

- Cancelled trips at a stop: the Features table promises them, but the
  feed lists no stops for a cancelled trip (see Facts checked). Drop that
  part, or list a route's cancelled trips on the route instead. Settle
  before the stop arrivals feature in step 9.
- The DNS record for `live.phldetours.fyi` is the user's to add at the
  registrar, when the page is ready.
