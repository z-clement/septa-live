# septa-live: kickoff plan

Live SEPTA bus positions drawn over the detours that
[phldetours.fyi](https://phldetours.fyi/) publishes, so you can see
whether buses are actually running a detour. It's a separate project from
`~/Projects/septa-detours` (the detours site). That repo is a reference
only: this project doesn't edit it or import it.

## Decisions already made

- **Goal:** live buses on a map, together with the published detours.
- **Coupling:** septa-live reads phldetours.fyi's published data like any
  other client does. It doesn't import the `septa_detours` package, and
  nothing in septa-detours changes. Putting live buses on phldetours.fyi
  itself would be a later change in that repo; its `docs/backlog.md` has
  a "New layers" item and a "TypeScript + Vite" item that cover it.
- **Scope:** the bus feed only (`septa-pa-us`). That includes its
  trolleys, trackless trolleys and M1. Regional Rail (`septarail-pa-us`)
  comes later.
- **Vehicles with no trip** are drawn greyed out, with a note on the page
  that they may be hidden later.
- **Cost:** start on Cloudflare's free plan (100,000 Worker requests a
  day, 10 ms CPU per request). The user is open to cheap paid options
  that allow more frequent updates or more visitors: weigh those at each
  step rather than assuming free only.
- **Feed:** GTFS-realtime, not TransitView. Its `trip_id`/`route_id` join
  to static GTFS, the same IDs septa-detours' data uses. Decoding
  protobuf needs a dependency, so ask the user before adding one.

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

1. **Proxy:** a Cloudflare Worker. It fetches the vehicle-positions
   feed, caches it for about 10-15 s (so many visitors cause one upstream
   fetch), decodes it, and serves trimmed JSON with CORS. Each vehicle
   gets `route_id`, `trip_id`, `direction_id`, `lon`, `lat`, `bearing`,
   `timestamp` and `vehicle_id`. septa-detours deploys its Worker by
   pasting `worker.js` into the Cloudflare dashboard, with no `wrangler`
   (see its `docs/operating.md`). Decide whether to do the same here.
   - **Protobuf decoder:** hand-written, for just the `VehiclePosition`
     fields needed (`worker/gtfsrt.js`). It needs no npm packages, no
     vendored code and no build step.
2. **Page:** static MapLibre GL JS 5 with plain ES modules and no build,
   matching septa-detours. It draws the detours from phldetours.fyi and
   the live vehicles on top, refreshing every 15-30 s, with a route
   filter. Pure modules are tested with `node --test`.
3. **Later:** flag vehicles that are off their route's shape near a
   detour, as evidence that a detour is running (or has ended).

## First steps (one commit each; stop for review after each)

1. `repo:` git init, README, `.gitignore`, and a `CLAUDE.md` adapted
   from septa-detours': the same working rules (small steps, `area:
   summary` commits, never push, never guess, real fixtures drive tests,
   no history in code). Leave out its pipeline-specific parts.
2. `ingest:` a script that saves one real snapshot of the
   vehicle-positions feed (raw `.pb`, untouched) and of TransitView (for
   comparison) into `tests/fixtures/`. Answer the open questions above
   from those snapshots.
3. Decide on the protobuf decoder (ask first), then decode the saved
   fixture in a pure, tested function. Done: a hand-written decoder,
   `worker/gtfsrt.js`, with no dependencies. It matches `protoc --decode`
   on all 920 vehicles and takes about 1 ms on the fixture.
4. Write the Worker around that function, then the page.

## Open questions for the user

- Hosting the page: GitHub Pages like phldetours.fyi, or the Worker
  serving it too?
