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
| Tap a stop: upcoming arrivals by route, as live countdowns, with skipped stops marked | arrival times per stop, trip and stop status | GTFS-RT Trip updates |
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
  - **Trip updates lag vehicle positions** (21:30 fixtures): 49 of the
    505 vehicles with a trip had already passed the first stop their trip
    lists, by their position; each of those stops was predicted 3 to 110
    seconds before the feed's time.
  - **The feed marks a detour's stops SKIPPED** (route 47 southbound,
    21:30): every upcoming trip skips the three stops phldetours.fyi
    lists as bypassed, and also 6th St & Glenwood Av, where the detour
    rejoins, which it doesn't list.
  - **A direction's stops in `routes/<key>.json` merge its shapes:**
    route 47 southbound lists Luzerne St & 2nd St, which only a shape
    with 1 of its 377 trips serves, and nothing says which stops a shape
    serves.
  - **Regional Rail has its own feeds** under `septarail-pa-us/` (the
    same Vehicle, Trip and Service paths). Its vehicle feed held 36
    trains on 12 route_ids, all in rail GTFS (`AIR`, `TRE`...). Its trips
    carry only trip_id, route_id and direction_id. Not saved as a
    fixture.
  - **Some trips' vehicles are placeholders** (21:30 fixtures): 72 trips
    with times carry a `vehicle_id` of the form
    `block_<n>_schedBasedVehicle`, which no vehicle position has. Their
    first upcoming times run 0 to 104 minutes ahead (median 46), against
    0 to 44 for the 748 trips with a positioned vehicle, so they are
    taken to be trips not yet started, timed by the schedule. 532 trips
    have no vehicle and no times, only skipped stops. Two trips carry a
    real-looking vehicle id that has no position (route 56's `3819`).
  - **A vehicle's next trip is often listed** (21:30 fixtures): 257 of
    the 561 vehicles named on trips are on two, 4 on three: the trip it
    is running, then the next. Route 56's `3794` ends its westbound trip
    at Bakers Centre in a minute, and its eastbound trip leaves there 15
    minutes later, reaching Erie & Broad in 25.
  - **Positions are fresh:** median age 3 s; 2 of the 506 vehicles with
    a trip are more than 2 minutes old (a T1 at 33rd St, in the tunnel,
    6 minutes), and 14 of the 400 without one.
  - **A trip update can name a vehicle whose position has no trip:** 1
    of 400 (`7468`, named by a route 4 trip whose next stop is 1.7 km
    from it).
  - **How far ahead times reach** (21:30 trip updates, upcoming visits
    with a time): median 24 minutes, 90% within 45, 99% within 91,
    the furthest 111.
  - **A stop closure names no stop:** `routes/<key>.json` gives a
    direction, SEPTA's location text (`location_start`, "Germantown &
    Erie") and a point 12 to 26 m from the route's nearest stops at
    Broad & Erie; `bypassed_stops` is null.
  - **`wheelchair` in `stops.geojson`:** true for 13,114 of its 13,580
    stops, false for 454 (the B1's Erie station among them), missing
    for 12.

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
3. **Page:** static MapLibre GL JS 6 with plain ES modules and no build,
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
check is left with the user (see step 6). Step 8 has settled what the
first features need. Step 9's first four features are done (see step 9
and below).

**Next: the fifth feature, the vehicle panel** (Features table, "Tap a
bus"; DESIGN.md, "The vehicle panel"; Sketch 8,
`tools/design-sketches/sketch8-vehicle.png`, made by the local
`prepare-vehicle.mjs` and `board8.mjs`, the worked reference for its
data path). Steps agreed with the user: (1) the panel from a way in;
(2) the next trip joined on, and "Later stops: no live times yet";
(3) the map, framed and following; (4) old positions, a vehicle
leaving the feed, a vehicle with no trip, then the other ways in.

- **Step (1) is done,** checked by eye (`tools/shoot-vehicle-panel.mjs`,
  local, like the stop panel's; it runs outside the sandbox). A time
  with a dot in the stop panel is a button that opens the panel; the
  address gains `?vehicle=<vehicle_id>` (`history.pushState`) beside
  the stop, and the back chevron goes back to the stop panel. The page
  fetches `/bus/vehicles/<vehicle_id>/trips` (the Worker serves every
  trip naming the vehicle, on any route) and shows the trip the
  position names (`currentTrip` in `web/vehicle.js`): 7 vehicles in
  the fixture have another trip listed first that starts earlier. The
  panel's map is still the stop's, and a direct link keeps the map
  where it was.
- **Step (2) is done,** checked by eye. The next trip is the running
  one that starts soonest at or after the current trip's last time
  (`nextTrip`); the 7 trips above end as the current one begins, so
  they are the trips before, not next. Only one next trip is joined
  (4 vehicles have three; the third starts about 43 minutes out). The
  "Later stops" rule (DESIGN.md) is the user's: short of the
  direction's last stop and 40 minutes or more ahead. Route files hold
  one stop list per direction, so a short trip can't be told from one
  cut off except by time; in the fixture, cut-off trips end 43.5 to 45
  minutes out (a few at 49 and 60), and two G1 trips turn back at
  Frankford Av & Delaware Av at 26 and 35 minutes. A T1 trip ending at
  37 minutes says nothing; check more snapshots if that matters.
- **Step (3) is built** (below); next, once the user has reviewed it,
  step (4). The map: framed on the vehicle and the rider's
  stop when opened from one, else on the vehicle at street scale; the
  trip's way ahead in the route's colour and cased, the way behind
  faded; it glides only when the vehicle nears the frame's edge, a pan
  by the rider stops following, and a button resumes it. Sketch 8's
  `prepare-vehicle.mjs` splits a direction's shapes into ahead and
  behind by the nearest stop, which a line doubling back defeats, so
  the page cuts by where the stops lie along the line instead.
  Commits agreed, all done: (a) the cut, a pure module (`wayAhead` and
  `tripLines` in `web/vehiclemap.js`, cutting each piece by where the
  direction's stops lie along it; on the route fixtures every usual
  piece takes its stops in order within 40 m); (b) drawing it
  (`vehicleLines`, `vehicleLineLayers`; `leadingLayers` in
  `web/route.js` is shared with the route's view), the way behind like
  the direction not on view (60%, uncased, under); (c) the framing
  (`vehicleFrame`); (d) following (`nearEdge`). Checked by eye with
  `tools/shoot-vehicle-panel.mjs`, which gained "pan" and "resume"
  steps.
- **Waiting on the user's review** (built without a sketch, at their
  word): the follow button, "Follow bus 8601" on a sheet-coloured plate
  with an ink keyline, above the attribution (a MapLibre control, so
  `fitPadding` counts it while shown); the map glides, recentring on the
  vehicle, once it is within 60 px (`FOLLOW_EDGE`) of the map's clear
  area; only a drag stops following, a zoom keeps it; closing the panel
  eases back to the view from before it opened, as the stop panel does.
- **Not yet seen by eye:** the glide itself (the fixtures' positions
  don't move; check against the live Worker), and the map of a vehicle
  whose trips fail to load (it falls back to the stop's or route's
  lines).
- **Settled in step (3):** the way ahead starts at the vehicle on
  `placeVehicle`'s stretch, where a detour rejoins when it is on the
  branch, else at the trip's next stop; with the trip's next or last
  stop not listed once, the direction's line is drawn whole as ahead. A
  piece holding no stop of the direction is behind. A detour's skipped
  stretch isn't dashed on any map yet; that comes with the detour
  branch.
- **Steps (1) and (2) have been used in a real browser** against the
  live Worker with no problems found. Still seen only in the code: a
  turn row with no destination ("Then northbound"), a next trip whose
  route file can't be read ("Then on its next trip"), a vehicle that
  leaves the feed while open, a vehicle with no trip (notes for now,
  step (4) designs them), and the sheet's fit on a wide screen.
- `tools/shoot-stop-panel.mjs` kills its static server only when a run
  succeeds, so a failed run leaves `http.server` on port 8765;
  `shoot-vehicle-panel.mjs` (port 8766) kills it on every exit.
- **Left for later steps:** the detour branch beside skipped stops
  (the diagram shows them hollow on a dashed line, without the magenta
  branch); a vehicle with no trip or out of the feed says so in a note
  for now; a near-black route's line in the diagram is hard to see in
  dark mode (the route's view has the same).
- **Still to build on:** the stop panel's map pieces in
  `web/stopmap.js` (`stopLines`, the key, `stopFrame`); `fitSheet` fits
  whichever panel is on top; `placeVehicle` and `diagramSpans` for the
  detour branch.
- Also waiting on this panel: the age in minutes of a position (step
  9), capsules' words for screen readers, and tapping a vehicle on a
  route's diagram (below).

**The fourth feature, the stop panel, is done** (Features table, "Tap a
stop"; DESIGN.md, "The stop panel" and "Live times"; Sketch 7,
`tools/design-sketches/sketch7-stop.png`), checked by eye.

- Screenshots: `tools/shoot-stop-panel.mjs` (local, gitignored) drives
  headless Brave over `--remote-debugging-pipe` (Node 20 has no
  WebSocket and the project has no library for one) and answers the
  Worker's `/bus/arrivals` from the trip updates fixture moved to the
  present; everything else is live. Its usage is in its head comment.
  It runs outside the sandbox.

- **The way in, for now:** a stop's name on a route's diagram (a button
  in `li.stop`, in `web/sheet.js`); the stop list and search come with
  later features.
- **What exists to build on:**
  - Times: the Worker's `/bus/arrivals?stops=<id>` (README, "The
    Worker's API"): each visit of a trip to the stop, with `route_id`,
    `direction_id`, `trip_id`, `trip_status`, `vehicle_id`, `status`, by
    time. `web/times.js` has `isRunning`, `timeLabel` and `ageLabel`;
    the panel shows only live times (a trip with a vehicle behind it).
  - Vehicles: `vehicles` in `web/main.js` (`/bus/vehicles`, every
    15 s); a time's dot needs its `vehicle_id` to have a position there.
    `capsuleSpec` and `paintCanvas` (`web/capsule.js`, `web/draw.js`)
    draw a capsule on the page.
  - A stop's routes: `stops.geojson`'s `routes` (route keys joined with
    commas; see "The data septa-live reads"), plus any route in its
    arrivals, since two stops' lists leave a route out (see Facts
    checked). Each row's direction name and destination, and the
    detours that bypass the stop, are in that route's
    `routes/<key>.json` (`routeDirections`, `detourInEffect` in
    `web/detours.js`; `detourLabel` there is not exported yet).
  - Closures: `starts.geojson` features of kind `stop_closure`, already
    loaded as `detours.starts` in `web/main.js`; check what they say
    about route and direction before relying on them.
  - The sketch's own data path: the local `tools/design-sketches/
    prepare-stop.mjs` builds each stop's rows from the fixtures (every
    route and direction listing the stop, live times, skips, detours,
    closures, main shapes) and is a worked reference.
- **Settled with the user:**
  - `stops.geojson` is loaded the first time a panel opens, and kept: a
    stop's rows are its `routes` plus any route in its arrivals.
  - The panel is `?stop=<stop_id>` added to the address it was opened
    from (`?route=bus-47&dir=1&stop=<id>`), with `history.pushState`;
    Back drops `stop`, and a reload keeps the back chevron's target.
  - Placeholder vehicles (`block_<n>_schedBasedVehicle`) count as no
    vehicle, in the page (`hasVehicle` in `web/times.js`): their times
    are left out of the panel and of a route's diagram, though their
    skips still count. The Worker passes them through unchanged.
  - A time whose vehicle is still on an earlier trip is shown like any
    other.
  - Trips that skip the stop while others serve it aren't mentioned.
  - The routes with "No live data" are a fixed list in the page, tested
    against the fixtures: a quiet route at night looks the same in the
    feeds as one never in them.
- **Steps,** each visible in the page and checked by eye: (1) the panel
  from a diagram stop: sign, back chevron, a row per route and direction
  with live times (done: `web/stop.js` builds the rows, `showStopPanel`
  in `web/sheet.js` draws them, `web/main.js` loads `stops.geojson`, the
  stop's route files and `/bus/arrivals` every 15 s); (2) detours and
  closures under their rows (done: `stopDetourLabels` and
  `stopClosurePlaces` in `web/detours.js`); (3) the map (done:
  `web/stopmap.js`, the key painted in `web/draw.js`, `fitSheet`
  in `web/sheet.js`): the stop with its key and the
  vehicles with a time there, framed; (4) the stop's routes leading the
  map, the rest faint (done: `stopLines` and `stopLineLayers` in
  `web/stopmap.js`, the faint web in `networkLayers`).
- **Settled in step (4):**
  - Routes sharing a street overlap at one width; the route the panel
    was opened from sorts on top (`line-sort-key`). Every casing goes
    under every line, so routes of one colour read as one line.
  - Rare pieces show, as on a route's view.
  - In dark mode a route on view and the stop's routes are cased in
    cream (`mapKeyStroke`), since SEPTA's near-black routes vanished on
    the dark land; the overview's metro and trolley lines keep the land
    casing (DESIGN.md, "Lines").
  - The route on view's line is drawn until the stop's rows are ready,
    then the stop's routes replace it; a route whose file can't be read
    draws no line. The map is redrawn only when the rows' routes and
    directions change, not on every tick.
- **Settled in step (3):**
  - The map frames once, when the rows, the stop's arrivals (or their
    failure) and the first vehicle answer are in; a rider who moved the
    map first keeps their view. It doesn't follow the vehicles.
  - Closing the panel eases back to the view from before it opened;
    under an open stop, a route's fit becomes that view instead of
    moving the map.
  - The key sits up and to the right of the stop on a fixed 45-degree
    leader, drawn under the vehicles so one at the stop stays seen.
  - With a stop open the map draws only the vehicles with a live time
    there, at any zoom, none until the rows are ready.
  - Fitting leaves room for the attribution at the bottom, for a
    route's view too.
  - The sheet fits the panel only once its rows (or a note) are shown,
    so it doesn't shrink to the head and grow again.
- **Settled in step (2):**
  - A detour counts at a stop as it does on the diagram (in effect,
    its direction, its bypassed stops running once through the
    direction's list); only the detours whose own stretch holds the stop
    are named under the row.
  - A bypassed row keeps any live times the feed gives, with the detour
    under them; with none it says "Not served". A route with no live
    data says so as soon as the panel opens, since no times can come.
  - A closure is near a stop within 40 m (`CLOSURE_NEAR_METRES`), in
    the row's direction only; one with no `start_point` is left off. A
    closure leaves the row's state as it is.
  - Detours and closures are checked on the panel's every-second redraw.
- **Settled in step (1)** (reviewed by the user):
  - The star is left off the sign until Saved exists, and the distance
    until the rider's location is known. Tapping a time's dot does
    nothing until the vehicle panel exists.
  - Until the stop's arrivals come, or after a failed fetch, a row shows
    no reason ("No live time", "Not served" would be claims the page
    can't make); "No live data" still shows, and the shared notice says
    live times are unavailable.
  - Rows wait until every route's file is settled, so a row doesn't
    change direction as they come; a route whose file can't be read
    gets one row, "Directions unavailable right now".
  - A stop `stops.geojson` doesn't list closes the panel and leaves the
    address; when `stops.geojson` can't be read, the panel says "This
    stop's details are unavailable right now."
  - A row opens the route's view in its direction with the stop centred
    in the diagram, as a new history entry without `stop`.
  - The back chevron goes back in history when the page opened the
    panel; opened from a link, it closes the panel in place.
  - The route's view keeps polling under the panel, so Back finds its
    times current.
  - The sheet stays at its resting height: DESIGN.md's fitted height
    ("never taller than half the screen") comes with the map, step (3).
- **Still open in a route's view,** to take up when convenient: a stop's
  time reads "Now" when a vehicle is at the stop (DESIGN.md, "A stop's
  time"); tapping a vehicle on the diagram does nothing until the
  vehicle panel exists.

**The third feature, picking a route, is done** (Features table: its
line, its stops, its buses; DESIGN.md, "A route's view"; Sketch 5,
`tools/design-sketches/sketch5-route.png`). Settled with the user:

- The way in is the overview sheet's routes list, as DESIGN.md has it:
  every route as a plain badge, grouped by mode and in number order.
  Saved stops and the offer of nearby stops come with their features.
- The route on view is in the address as `?route=bus-47`, set with
  `history.pushState`, so a link opens it and Back returns to the
  overview. The map's `#zoom/lat/lon` hash is unchanged.
- The sheet has no drag yet: on a phone it sits at one height, and its
  handle toggles it to nearly full; on a laptop it is the left panel.
- The steps, one or more commits each, each visible in the page:
  1. the sheet, holding the routes list (done: `web/routes.js` groups
     the routes, `web/sheet.js` draws them; a badge does nothing yet);
  2. the map draws the picked route: both directions, its vehicles at
     every zoom, other metro and trolley lines faint, other buses off
     (done: `web/route.js` reads `routes/<key>.json` and builds its
     lines; the routes list stays in the sheet until step 3);
  3. the direction switch and the direction's stops as a line diagram,
     with no times (done: `web/directions.js` reads the directions and
     names the stops, `web/sheet.js` draws them, `?dir=` holds the
     direction);
  4. the Worker endpoint for one route's trips, and the next time at
     each stop: the diagram needs about 100 stops a direction, and
     `/bus/arrivals` takes at most 20 (step 9) (done:
     `/bus/routes/<route_id>`, and `web/times.js`; the page fetches it
     every 15 s while a route is open);
  5. a detour on the diagram: its branch, and the bypassed stops faded
     and hollow (done: `diagramSpans` in `web/detours.js`, drawn by
     `showDetours` in `web/sheet.js`, rechecked every minute);
  6. the vehicles placed on the diagram (done: `placeVehicle` in
     `web/placement.js`, drawn by `showDiagramVehicles` in
     `web/sheet.js`, rechecked every second).

  Steps 2 to 6 read `routes/<key>.json` from phldetours.fyi (directions
  and their stops, shapes, detours with `bypassed_stops`);
  `ingest/snapshot.js detours` saves routes 47, G1 and D1_BUS's.

- **Choices made in step 6, settled with the user:**
  - A stretch or a detour's path matches within 50 m of the position
    (the straight line between two stops, and the path's own line).
  - A branch takes the vehicle only when its path is nearer than every
    stretch: where the detour shares the route's street, the stretch
    wins.
  - An old position is placed like any other, drawn hollow.
  - A vehicle is drawn on the line between two rows; on a branch,
    halfway along the stops it skips. Vehicles in one place sit side by
    side, the first centred on the line.
  - The trip's next stop, for ruling stretches out, is its first listed
    stop, even one it skips: route 47's vehicle on the detour lists the
    first bypassed stop first, and the next stop it serves is past the
    branch.
  - "Clearly matches": no other candidate within 50 m unless it shares a
    stop with the nearest; a detour's path counts as a candidate too.
  - "Hasn't started its trip": its next stop is the direction's first
    and it is more than 50 m from it. A trip starting partway along the
    direction can't be told from one under way, since the feed lists
    only the stops ahead.
  - On the map only, besides DESIGN.md's cases: a vehicle with no trip
    in the route's trips (or one listed twice, or not running), a next
    stop the direction lists other than once, and a next stop a detour
    bypasses with nothing matching (just before it would be on the
    dashed line, where no vehicle runs).
  - The diagram's capsule is the map's, edged in the sheet's colour, with
    no nose: a compass bearing means nothing on the diagram. Capsules
    are hidden from screen readers for now; the vehicle panel will give
    them words.
  - Fixtures: the vehicle positions and trip updates saved together
    share all ten route 47 vehicles' trips; `tests/web/placement.test.js`
    places them on route 47's file saved two days later (its stop ids
    and detour match).
- **Choices made in step 5, for the user's review** (the first three
  settled with the user):
  - A stop that `bypassed_stops` leaves out stays on the line, even
    where the feed skips it (route 47's rejoin corner): the times say
    "Not served" there.
  - Only detours in effect now are drawn, and none whose `direction_id`
    is null.
  - A detour whose `bypassed_stops` is empty, null, or doesn't run
    unbroken through the direction's stops exactly once is left off the
    diagram (still on the map).
  - Detours whose stretches overlap or touch draw as one branch, with a
    row for each.
  - The row's text drops a first `via` step (the route's own street)
    and a last step back onto it, and shortens "Ave" to "Av" as SEPTA's
    stop names do; with no street left it says "Detour".
  - Live route 47 data now differs from the fixture: the detour runs via
    Allegheny Av and bypasses 6th St & Glenwood Av too.
- **Screenshots:** the Worker serves `/bus/routes/<route_id>`, so the
  times are live. For repeatable times, the screenshot script can
  answer that path from the trip updates fixture, its times moved to
  the present, through the DevTools `Fetch` domain (`Fetch.enable`,
  then `Fetch.fulfillRequest` on `Fetch.requestPaused`).
- **Choices made in step 4, for the user's review:**
  - A route with no shapes, or outside the bus feed, isn't fetched.
  - A route the feed has no trips for gives every stop "No live time";
    DESIGN.md's words for a route with no live data, and for one with
    no vehicles running, are still to come.
  - A trip whose status the feed sends but the decoder can't read is
    left out, as are cancelled and deleted trips; a stop visit marked
    NO_DATA gives no time.
  - The age and countdowns are recounted every second, writing only
    what changed.
  - SEPTA names some neighbouring stops the same apart from a code
    (route 47 northbound: `5th St & Roosevelt Blvd` and `5th St &
    Roosevelt Blvd - FS`), so the diagram lists that name twice in a
    row.
- **Choices made in step 3, for the user's review:**
  - A route with no shapes (D1_BUS) keeps only its note: its file isn't
    loaded, so "Pick a direction" doesn't show. "No stops listed for
    this direction." shows only on a route with a line but an empty
    direction.
  - A direction's stop list that can't be read says "This direction's
    stops are unavailable right now."; a route listing no directions
    says "SEPTA lists no directions for this route."; a direction with
    no destination is titled by its name alone, else "Unnamed
    direction"; a stop with no name is "Unnamed stop", in grey.
  - Two stops differing only by FS and NS (`X - 1 FS`, `X - 1 NS`)
    share a name; none were found in one direction.
  - The diagram's line is plain, with no casing, so G1's yellow is
    faint on the light sheet.
- **Choices made in steps 1 and 2, for the user's review** (raised in
  the session, not yet answered):
  - Clearing the route pushes a history entry, so Back after clearing
    reopens the route.
  - A key in the address that `routes.json` doesn't list opens the
    overview, and is dropped from the address.
  - A route file that can't be read shows its own notice ("This route's
    line is unavailable right now."), cleared when the route changes.
  - With a route on view, other routes' detour marks and paths are left
    off too, not only their lines (DESIGN.md records it).
  - Rare is measured within a direction (5% of its busiest piece).
  - A badge whose colours can't be read is the grey of a vehicle with
    no trip; three-digit badges are a few pixels wider than the rest,
    as Sketch 4's sizing gives.

`node ingest/snapshot.js` (SEPTA's feeds) and `node ingest/snapshot.js
detours` (phldetours.fyi's `status.json`, `routes.json`,
`starts.geojson`, `paths.geojson` and three `routes/<key>.json`) must run
outside Claude Code's sandbox: Node
20's `fetch` ignores the sandbox's proxy variables, so DNS fails
(`EAI_AGAIN`). `curl` works inside the sandbox.

`tools/mutate-<module>.mjs` (local, gitignored: `gtfsrt`, `api`,
`feeds`, `index`, `bundle` for `worker/`; `vehicles`, `status`,
`network`, `capsule`, `detours`, `routes`, `route`, `directions`, `times`,
`placement`, `stop` for `web/`) each apply a list of mutations to the
module and run its tests: `node tools/mutate-api.mjs .`. Add to them
when the code changes.

The page is checked by eye from screenshots: a local script
(`tools/shoot-stop-panel.mjs` for the stop panel) serves `web/` with `python -m http.server`,
drives a throwaway headless Brave profile over the DevTools protocol and
captures light and dark at phone size, at a view given as `#zoom/lat/lon`.
Brave can't start inside Claude Code's sandbox (no Unix sockets), so
that runs outside it. `--host-resolver-rules` blocking phldetours.fyi or
the Worker shows the failure notices. Brave's own `--screenshot` with
`--virtual-time-budget` hangs on this page (its polling never lets the
budget run out), and `--disable-gpu` leaves MapLibre without WebGL2:
use `--use-angle=swiftshader --enable-unsafe-swiftshader`, one Brave for
all the shots, and a hard time limit. Navigate to `about:blank` between
shots: going to the same address again doesn't reload the page, so its
state carries over. Taps and Back go through `Runtime.evaluate`
(`.click()`, `history.back()`); a new `location.hash` moves the map
after a route has fitted itself. If the user already serves `web/`
on port 8765, use another port. `python -m http.server` sends no cache
headers, so after a change a browser may run new modules against cached
old ones and draw no map: reload with Ctrl+Shift+R. Node here is 20,
whose `WebSocket` needs `--experimental-websocket`; Brave is
`/usr/bin/brave`. To show the diagram, click `#sheet-handle` to expand
the sheet and `scrollIntoView` the row wanted.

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
   with the user. What is settled is in `DESIGN.md`; what is open is
   below. The look is settled: `tools/design-sketches/sketch3-settled.png`
   draws the home screen in it, as the base for the next sketches (its
   lines are all neutral; metro and trolley lines are now coloured),
   `sketch5-route.png` draws a route's view, `sketch6-search.png` the
   search results, `sketch7-stop.png` the stop panel,
   `sketch8-vehicle.png` the vehicle panel, and `sketch9-decisions.png`
   the vehicle capsule, live times and G1's casing.
   - **What the first features need is settled;** step 9 can start. The
     rest is settled when its feature comes up: the laptop and desktop
     layout, wheelchair access on the sign, the name, logo and icon (the
     last feature), and the small open points under the stop panel,
     search and the vehicle panel below. Design each the same way:
     discovery questions with a recommendation (AskUserQuestion), then a
     rough board from `look.mjs` with real data, checked by eye before
     showing; a quick decision needs no board.
   - **Vehicle panel, still open** (the rest is in `DESIGN.md`, "The
     vehicle panel"), from Sketch 8:
     - "Later stops: no live times yet" needs to know the trip goes on:
       compare its last listed stop with the direction's last in
       `routes/<key>.json`. Not drawn in the sketch.
     - The 2-minute threshold for an old position is a guess from one
       snapshot; check it against more.
   - **Stop panel, still open** (the rest is in `DESIGN.md`, "The stop
     panel"), from Sketch 7:
     - Vehicles sit on the street's centre, so where routes run side by
       side a vehicle is a few pixels off its own line; unnoticeable in
       the sketch's zooms.
   - **Search results, still open** (the rest is in `DESIGN.md`,
     "Search"), from Sketch 6:
     - A metro station is named after its cross street alone ("Erie" on
       the B1), so "broad & erie" doesn't find it. The recommendation:
       a station within 150 m of a corner joins that place.
     - A picked corner's signs repeat names (two "Erie Av & Broad St",
       two "Broad St & Erie Av"): are the keys enough, or does a sign at
       a corner name the direction it serves?
     - A number also matches street names: "23" finds route 23, then 33
       and 56, whose names hold "23rd". The recommendation: keep them,
       below the exact match.
     - Leaving search: the sketch has a back chevron beside the field,
       with the × clearing the text.
     - Real-data counts behind the place rule: 13,424 bus-feed stops,
       about 9,000 names without codes, 4,163 names shared by 2 or more
       stops, 3,775 of those groups within 100 m and 116 spread over
       300 m; 8,217 places once merged. "Erie Av & Broad St -  FS" has
       two spaces, so code stripping must allow loose spacing.
   - **Still to design:** the laptop and desktop layout; the age of the
     feed (`feed_timestamp`) outside the panels; wheelchair access on
     the sign; the name, the logo and the home-screen icon. Sketches 5
     to 8 predate the capsule and still draw discs and "0 min".
   - **Left to the page (step 9), set by eye on the real map:** the
     zoom at which vehicles appear, and the exact frame of the first view
     without a location (Sketch 4 uses zoom 12, centred on lon -75.16,
     lat 39.966).
   - **Sketch tools** (local, in the gitignored `tools/design-sketches/`):
     `prepare.mjs` gathers one place's base map (decoded from the
     OpenFreeMap tiles in `tiles/`), stops, arrivals, vehicles and
     detours into `sketch-data.json`. `board3.mjs` draws one Sketch 3
     board as SVG: `settled` (the settled look), `spruce` (the same with
     front-view vehicles), `umber`, `oxblood`, or `vehicles` (the vehicle
     marker study). `board2.mjs` draws Sketch 2 (round vehicles) and `board.mjs`
     Sketch 1. `render-boards3.sh` (or `render-boards2.sh`) draws the
     boards and renders them to PNG with `rsvg-convert` and the fonts in
     `fonts/`. `get-tiles.sh` and `get-fonts.sh` fetch the downloads
     again.
     Sketch 4 (the network overview): `get-overview.sh` downloads zoom 9
     and 12 tiles into `tiles-overview/` and phldetours.fyi's
     `status.json`, `routes.json`, `network.geojson` and `starts.geojson`
     into `detours-data/`; `prepare-overview.mjs` gathers them into
     `overview-data.json`, with the detours in effect at the fixtures'
     time; `render-board4.sh` draws `board4.mjs` to
     `sketch4-overview.png`.
     Sketch 5 (a route's view): `get-route.sh` downloads `stops.geojson`,
     `paths.geojson`, `skipped.geojson` and the `routes/<key>.json` it is
     given into `detours-data/` (the board uses `bus-47` and `bus-L1`),
     and `get-route-tiles.sh` the zoom 14 tiles around route 47's detour
     into `tiles-route/`; `prepare-route.mjs` gathers them, with the
     fixtures, into `route-data.json`, placing each vehicle on the
     diagram, and prints what the sketch should know; `render-board5.sh`
     draws `board5.mjs` to `sketch5-route.png`.
     Sketch 6 (search results): `board6.mjs` reads `detours-data/` and
     `sketch-data.json` directly, holds the sketch's matcher and place
     rule, and prints each query's matches; `render-board6.sh` draws it
     to `sketch6-search.png`.
     Sketch 7 (the stop panel): `get-stop-routes.sh` downloads the
     `routes/<key>.json` of the board's routes into `stop-routes/`,
     leaving `detours-data/` as it is; `prepare-stop.mjs` gathers each
     stop's rows (every route and direction, live times with their
     vehicles, shapes, closures and detours) into `stop-data.json` and
     prints them; `render-board7.sh` runs it and draws `board7.mjs` to
     `sketch7-stop.png`. `horizon.mjs` prints how far ahead the trip
     updates fixture's times reach.
     Sketch 8 (the vehicle panel): `prepare-vehicle.mjs` gathers each
     vehicle's position, every trip naming it, their stops and times,
     and each trip's path split into the way ahead and behind, into
     `vehicle-data.json`; `render-board8.sh` runs it and draws
     `board8.mjs` to `sketch8-vehicle.png` (it needs `bus-56` and
     `bus-T1` from `get-stop-routes.sh`).
     Sketch 9 (capsule, live times, G1's casing): `render-board9.sh`
     draws `board9.mjs` to `sketch9-decisions.png` from the fixtures and
     the sketch data (it needs `bus-G1` from `get-stop-routes.sh`);
     `capsule` and `levelCapsule` there draw the two marker variants.
     `cancelled.mjs` counts a trip updates snapshot's cancelled trips by
     route and direction. New boards build on `look.mjs` (the settled
     look's themes, marks and list parts) and `mvt.mjs` (the tile
     decoder).
9. `web:` the page, one feature at a time, in the order of the Features
   table. A route's view needs a Worker endpoint for one route's trips:
   its diagram shows the next time at every stop (about 100 a
   direction), and `/bus/arrivals` takes at most 20 stops.
   - **The first feature, live vehicles on the map, is done**, the
     hollow capsule's look included: the base map
     (`web/basemap.js`), the network lines (`web/network.js`) and the
     vehicles as level capsules (`web/capsule.js`, painted by
     `web/draw.js`), put together in `web/main.js`. The page lives in
     `web/`, its tests in `tests/web/`; `README.md` says how to run it.
     Settled with the user:
     - Third-party files are vendored under `web/vendor/` (MapLibre GL
       JS 6.22.0, not 5; Barlow 500, 600 and 700 and Barlow Condensed 700 as
       WOFF2), with their sources and hashes in its README. Street names
       are drawn in Barlow SemiBold from glyph PBFs in `web/glyphs/`,
       built with fontnik (its README); more weights are built the same
       way with the local `tools/glyphs/build.mjs <font.ttf> <out-dir>`.
     - The page is checked by eye with `python -m http.server 8765 -d
       web`, run outside the sandbox so the browser can reach it.
     - When phldetours.fyi can't be reached or its schema is refused,
       the page shows the base map, every vehicle as a grey capsule, no
       network lines, and one notice that route data is unavailable.
       phldetours.fyi serves its data with `access-control-allow-origin:
       *` and `max-age=600`, so the page fetches it directly.
   - **Choices made while building it, for the user's review:**
     - Zooms are MapLibre's (512 px tiles): the sketches' zooms are one
       higher. The first view is zoom 11 at lon -75.16, lat 39.966
       (Sketch 4's frame); vehicles show from zoom 13.5 (Sketch 9 is
       13.7). Both set by eye.
     - Below zoom 13 the base map draws only tertiary roads and up, with
       no rail or land use, as Sketch 4 does; roads go from Sketch 4's
       widths at zoom 11 to Sketch 3's at zoom 15. Place names
       (neighbourhoods and up) show below zoom 14, street names from 14,
       only on the roads the map draws (not paths or indoor corridors).
     - The bus web is the theme's `network` colour laid over the land
       once, as an opaque colour: MapLibre draws each route on its own,
       so a translucent web darkened where routes share a street.
     - Map rotation is off, so north stays up: capsules stay level and
       their noses point by compass bearing.
     - When the Worker fails, the vehicles are cleared and a second
       notice says live vehicles are unavailable; they return with the
       next good answer.
     - The map's view is kept in the address (`#zoom/lat/lon`).
   - **Settled in review:**
     - Street names stay OpenStreetMap's in full ("North Broad Street");
       shortening them ("Broad St") would need another tile source or a
       processing step, since a MapLibre style can't rewrite text.
       Revisit later if wanted.
     - The notices' wording and look stay as built.
     - Long labels (`L1 OWL`, `D1 Bus`) widen the capsule to fit.
     - A position's age shows on the map only as hollow or not (2
       minutes or more, or no time, is hollow, with no nose; DESIGN.md,
       "An old position"), measured on the device's clock so a stalled
       feed turns hollow too. The age in minutes waits for the vehicle
       panel; the feed's age (`feed_timestamp`) waits for "Still to
       design".
   - **The second feature, detours underneath, is done** (DESIGN.md,
     "The network overview"), checked by eye; tapping a mark does
     nothing until a route's view and the stop panel exist.
     `web/detours.js` decides what is in effect, merges the marks and
     builds the layers; `web/draw.js` paints the marks. A path carries
     the same timing as its start, and isn't always paired with one, so
     paths and marks are each filtered on their own. Settled with the
     user:
     - The diamond spans 8 px at zoom 11, growing to 12 px at zoom 15;
       the closure square is 11 px at street scale. Edges are the land
       colour (diamond) and ink (closure) in light mode, cream in dark.
     - The path is magenta, 3 to 5 px, on a land casing 2 px wider,
       above every line, from zoom 13.5.
     - The marks draw over the names, which step aside for them.
   - **Choices made while building it, for the user's review:**
     - When `starts.geojson` or `paths.geojson` can't be read, the page
       shows the same notice as for the routes ("Route data is
       unavailable right now."), since a map without its detours would
       read as having none.
     - The page checks the detours against the clock every minute, so
       daily hours start and end while it is open.
   - The Worker's endpoints are in `README.md` ("The Worker's API");
     `/bus/vehicles` serves `{feed_timestamp, vehicles}`.

## Open questions for the user

- Cancelled trips are held back until snapshots show what the feed's
  `CANCELED` means. A cancelled trip lists no stops and no start time
  (see Facts checked), so the most a page could show is a count per
  route and direction on a route's view ("2 trips cancelled"). The
  21:30 fixture lists 176, up to 12 for one direction of route 52, which
  looks like a whole day rather than the hour ahead, and the user has
  seen SEPTA list trips as cancelled that ran. To check, across
  snapshots taken through a day: whether a trip listed as cancelled
  later appears in the vehicle positions with a vehicle, and whether a
  cancelled trip leaves the list once its time has passed (the count
  falling through the day). Then decide whether the count is shown.
- The DNS record for `live.phldetours.fyi` is the user's to add at the
  registrar, when the page is ready.
