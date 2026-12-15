# septa-live: plan

Open work first, then the decisions and checked facts the code relies on.
Finished work is in `git log`; design rules are in `DESIGN.md`.

## Next: a draft of the whole page

Every part of the page working end to end, roughly, before any one part
is polished. The route's view, the stop panel and the vehicle panel are
good enough for the draft; their remaining work is in the backlog.
In order:

1. **Near you lists routes, not stops** (DESIGN.md, "Near you"; Sketch
   11, `tools/design-sketches/board11.mjs`). Replaces `nearbyStops` and
   the signs in the sheet. Built: the closed items (`nearbyRoutes`,
   `directionsNear`, `nearbyItems` in `web/nearby.js`; `showNearbyLive`
   in `web/main.js`; `nearbyRoute` in `web/sheet.js`). A route's badge
   shows alone while its file loads, with a note if it fails; the
   arrivals are fetched in one request once every listed file has
   settled, and the map is framed then. The opened item is built too
   (`nearbyDirection` in `web/sheet.js`; the open route's key is
   `nearbyOpen` in `web/main.js`, not in the address). For now the map
   has no stop marks: the A to H keys are gone, their code
   (`nearbyKeyCollection`, `nearbyKeyLayers`, `tappedStop`) left for the
   badge plates to replace or reuse. Next: the map's badge plates and a
   tap on one; then the opened route's line on the map, the others'
   marks faded. Seen by eye at Erie & Broad (`tools/shoot-nearby.mjs`): a
   badge wider than 44 px ("B1 OWL") pushes its lines right of the
   others'.
2. **The vehicle panel keeps the rider's stop in view.** Opened from a
   stop's time (a nearby stop, then the vehicle that's due), the panel
   scrolls its diagram to the vehicle's next stops, and the time at the
   rider's stop scrolls out of sight. Show that time fixed at the panel's
   top, under the sign, while the diagram scrolls. Needs a quick sketch
   first (wording, and what shows once the vehicle has passed the stop),
   then DESIGN.md's "The vehicle panel" updated.
3. **Scheduled times when there are no live ones.** The feed carries
   trips not yet started, with the schedule's times (placeholder
   vehicles, up to about 100 min ahead); `hasVehicle` (`web/times.js`)
   keeps their times out today. Where a stop has no live time, show the
   next of these, marked as scheduled so it never reads as live. No
   static timetable: past the feed's reach the stop still says it has
   no times. Needs the mark designed (DESIGN.md, "Live times").
4. **Search** (DESIGN.md, "Search"): routes, then places. The
   matching is in `web/search.js` (`matchRoutes`, `places`,
   `matchPlaces`): "23" lists 23, then 33 and 56 by their "23rd". Next:
   the search button, then the field and the results in the sheet.
   Where the button sits needs a quick sketch first. `places()` takes
   about 70 ms on the full stops file: build it once, when the stops
   load. Decide while building: a metro station named after its cross
   street alone ("Erie" on the B1, listed apart from Erie Av & Broad
   St): join a station within 150 m of a corner to that place?; a
   corner's signs repeat names (do the keys suffice?); two same-named
   places with no location to tell them apart (State Rd & Rhawn St);
   leaving search (a back chevron beside the field, × clears the text).
5. **Installable:** a manifest and a home-screen icon. The name, logo
   and icon need a design pass; a placeholder will do for the draft.
6. **Saved routes** (DESIGN.md, "Near you", "The network overview",
   "A route's view"): listed first in Near you, the overview's sheet and
   search before anything is typed; saved and unsaved by a star in the
   route's view field.
7. **The laptop and desktop layout** (DESIGN.md, "Layout": the panel on
   the left, the map on the right). The page is phone-first, so this
   comes last. Needs a quick design pass first.

Design work: discovery questions with a recommendation, then a rough
board checked by eye (`look.mjs`).

## Backlog

Smaller work and ideas, for after the draft. Not in priority order
within a group.

### The vehicle panel

Built: the panel from a stop's time, from a tap on the map (the capsule
under the finger, else the nearest within 44 px) and from a route's
diagram; the next trip joined on, "Later stops", and the map
(`web/vehicle.js`, `web/vehiclemap.js`). Following looks unlike a route's
view (Sketch 10, option A): the ringed capsule on the map and leading
the sign, the route's other vehicles as dots with small noses on the
route's other direction (faded), and the 250 ms take-over
(`takeoverSize`, `startTakeover`).

- **A vehicle that leaves the feed while open** (DESIGN.md, "The vehicle
  panel"): keep its last position (hollow) on the map and in the sign,
  write "No longer in the live feed" under the sign, and drop its times.
  Today `showVehicleLive` (`web/main.js`) shows "This vehicle isn't in
  the live feed right now." First step: keep the last joined vehicle
  when `vehicles.find` misses it, and build the view with a pure
  function tested against a fixture vehicle removed from the feed.
  Open: whether following stops when the vehicle drops out.
- **A vehicle with no trip:** the short panel, with the grey capsule in
  its ring, "Vehicle 3813", "No trip listed" and the position's age; no
  diagram. Today it shows the note "No trip listed." Fixture: 3813 in
  `vehicle-positions/20261212T213011Z.pb`; Sketch 8
  (`tools/design-sketches/sketch8-vehicle.png`) shows it. Check both
  cases by eye with `tools/shoot-vehicle-panel.mjs`.
- **Waiting on the user's review** (built without a sketch): the follow
  button ("Follow bus 8601", a sheet-coloured plate with an ink keyline
  above the attribution); within 60 px (`FOLLOW_EDGE`) of the map's
  clear area the glide recentres on the vehicle, or, with a stop open
  under it, refits the two (`glideTo`); only a drag stops following;
  the ringed mark's nose is the usual size and reads small; the dots'
  noses at 0.6 (`DOT_NOSE_SCALE`); the other direction faded the same as
  the way behind; the diagram's touch area (12 px above and below the
  capsule, 4 px beside).
- **Open:** whether the diagram's top capsule wears the ring too; a
  pointer cursor over the map's capsules on a desktop.
- **Not yet seen by eye:** the take-over's motion (shots show only its
  end); a tap on the map on a phone; two capsules close together on the
  map; a grey ringed capsule (no trip); the glide (the fixtures don't
  move: check against the live Worker); a turn row with no destination;
  a next trip whose route file can't be read; the sheet on a wide
  screen; a vehicle whose trips fail to load (the map falls back to the
  stop's or route's lines).
- **Ideas:** the detour branch beside skipped stops in the panel's
  diagram (now hollow stops on a dashed line, no magenta branch); the
  age in minutes, and capsules' words for screen readers; check the
  2-minute old-position threshold against more snapshots; a near-black
  route's diagram line is hard to see in dark mode.

### Near you

- **Not yet seen on a phone** (`web/nearby.js`; in `web/main.js`
  `locate`, `showNearbyLive`, `refreshNearbyArrivals`; the sheet's
  `showNearby`): the browser's location prompt, the remembered
  permission on a later visit, a tap on the rider's ring, and the map
  refitting as a followed vehicle moves. Check again after the redesign.
- **Marks at a busy corner:** one badge plate per stop has fewer marks
  than A to H keys, but at Erie & Broad the plates can still overlap
  each other or the rider's ring. Place leaders in more than one
  direction.
- **The sheet's resting height** showed about one and a half signs over
  a map framed on the stops; check it again with route items.
- **While a new fix is taken** the old list stays with no sign of the
  wait.

### Routes, stops and maps

- **A route's view:** a stop's time reads "Now" when a vehicle is at the
  stop (DESIGN.md, "A stop's time").
- **The stop panel's map:** vehicles sit on the street's centre, so
  where routes run side by side one is a few pixels off its line.
- **A detour's skipped stretch** dashed on the maps (DESIGN.md, "At
  street scale").

### Publishing

- **The bare domain:** `live.phldetours.fyi` redirected to the `www`
  address over http and had no certificate over https; the fix is Pages'
  custom domain set to `live.phldetours.fyi` (README, "Publishing the
  page"). Ask whether it was changed, then check both addresses with
  `curl -I`.
- **The Worker's logs** (Cloudflare dashboard, the user's to read):
  "different request context" warnings or hung requests.
  `createFeedCache` (`worker/feeds.js`) shares one fetch between
  requests; if the logs show either, hand the shared fetch to
  `ctx.waitUntil` so it outlives the request that started it.

### Still to design

- **The look, revisited:** colours, fonts and the rest of DESIGN.md's
  "Foundations". As it stands the page reads as generic, made by
  default choices, and isn't distinct enough to stand out. A design
  pass for an identity of its own: discovery questions, then rough
  boards compared by eye, before any change to `web/theme.js` or
  `web/page.css`. Fits with the name, logo and icon pass under
  "Installable".
- The feed's age outside the panels; wheelchair access on the sign.

### Data

- **Cancelled trips** are held back. A cancelled trip lists no stops and
  no start time, so at most a route's view could count them per
  direction. The 21:30 fixture lists 176 (12 for one direction of route
  52), which looks like a whole day, and the user has seen "cancelled"
  trips run. Check across a day's snapshots whether a cancelled trip
  later shows a vehicle, and whether the count falls as times pass; then
  decide.
- **Ideas:** flag vehicles off their route's shape near a detour, and
  the feed's `SKIPPED` stops, as evidence a detour is running or ended.
  Crowding (`occupancy_status`, 428 of 920 vehicles) is cheap to add.

## Decisions

- A live bus map with fewer features than rider apps and no trip
  planning or alerts. Its own design (DESIGN.md). Scheduled times come
  only from the live feed's trips not yet started, marked as such, and
  only where a stop has no live time; there is no static timetable.
- **Scope:** the bus feed (`septa-pa-us`), with its trolleys, trackless
  trolleys and M1. Regional Rail (`septarail-pa-us`, its own feeds)
  comes later.
- **Feed:** GTFS-realtime, not TransitView: its ids join static GTFS and
  phldetours.fyi. The decoder is hand-written (`worker/gtfsrt.js`).
- **Worker:** `https://septa-live.zclement.workers.dev`, on Cloudflare
  Workers Paid ($5 a month; decoding trip updates takes 13-45 ms, over
  the free plan's 10 ms). It caches each feed about 15 s. Deployed by
  pasting one merged `worker.js` (README). The user is open to cheap paid
  options for fresher data or more visitors.
- **Page:** static MapLibre GL JS 6.22.0 and plain ES modules, no build,
  third-party files vendored in `web/vendor/` (sources and hashes in its
  README); street-name glyphs in `web/glyphs/` (fontnik; more weights
  with the local `tools/glyphs/build.mjs`). Hosted at
  `live.phldetours.fyi` (GitHub Pages), calling the Worker cross-origin.
- **Address:** `?route=bus-47&dir=1&stop=<id>&vehicle=<id>`, each set
  with `history.pushState`; the map's view is the `#zoom/lat/lon` hash.
  Zooms are MapLibre's (512 px tiles), one lower than the sketches'.
- **Vehicles with no trip** are grey capsules. Placeholder vehicles
  (`block_<n>_schedBasedVehicle`) count as no vehicle in the page.
- **Failures:** data that can't be fetched is cleared, not kept, with a
  notice (routes, vehicles, live times each have their own).

## Facts checked

From the fixtures in `tests/fixtures/` (Saturday 2026-12-12, 16:08 and
21:30 Philadelphia time) unless noted.

- SEPTA's feeds send no CORS headers, so the Worker proxies them;
  phldetours.fyi sends `access-control-allow-origin: *` and
  `max-age=600`, so the page reads it directly.
- **Vehicle positions:** 920 vehicles, 515 with a trip. `route_id`s match
  bus GTFS's current names (`T1`, `M1`, `124`). **L1, B1, D1 and D2 are
  in neither feed.** Bearing on only 323 of 920. Positions are fresh
  (median 3 s; a T1 in the tunnel was 6 min old).
- **Trip updates:** about 1,350 trips; only upcoming stops, with absolute
  times, so arrivals need no static schedule. Times reach a median 24
  min ahead, 90% within 45, the furthest 111. Cancelled trips list no
  stops. Some times are up to 53 min older than the feed; the Worker
  passes them through. 72 trips carry placeholder vehicles (times 0-104
  min ahead, so trips not yet started).
- **The feeds join:** `trip_id` is unique in trip updates; 505 of 506
  vehicles with a trip find it, same vehicle and route. Trip updates lag
  positions: 49 vehicles had passed their trip's first listed stop, by
  3-110 s. A vehicle's next trip is often listed too (257 of 561
  vehicles are on two trips). A trip update can name a vehicle whose
  position has no trip (1 of 400).
- **phldetours.fyi joins the feed:** every trip updates `stop_id` is a
  bus stop in `stops.geojson` (2.7 MB, 305 KB gzipped). Two stops' lists
  omit a route that serves them (route 81 at `31242`, 95 at `21218`), so
  a stop's routes also come from its arrivals. `wheelchair` is false for
  454 of 13,580 stops, missing for 12.
- **The feed marks a detour's stops SKIPPED,** plus route 47's rejoin
  corner, which phldetours.fyi doesn't list as bypassed.
- **A direction's stop list merges its shapes** (route 47 southbound
  lists a stop only a 1-of-377-trips shape serves). On the 10 route
  fixtures, every usual piece of line takes its direction's stops in
  order within 40 m.
- **A stop closure names no stop:** a direction, SEPTA's location text
  and a point 12-26 m from the nearest stops; `bypassed_stops` is null.

## The data septa-live reads (phldetours.fyi, contract v12)

The contract is septa-detours' `src/septa_detours/export/contract.py`.
Under `https://phldetours.fyi/data/`: `status.json` (check
`schema_version` is 12, else refuse), `routes.json` (`key`, `feed`,
`route_id`, `short_name`, `mode`, `color`, `bounds`), `network.geojson`
(every route's lines), `starts.geojson` and `paths.geojson` (each
detour's start and path, with timing), `skipped.geojson`,
`stops.geojson` (`stop_id`, `name`, `wheelchair`, `routes`: keys joined
with commas), and `routes/<key>.json` (directions with their stops in
order, shapes as pieces with `trip_count`, detours with
`bypassed_stops`).

## Tools and checks

- `node ingest/snapshot.js` (SEPTA's feeds) and `node ingest/snapshot.js
  detours` (phldetours.fyi) run outside the sandbox: Node 20's `fetch`
  ignores its proxy. `curl` works inside.
- **Screenshots** (local, gitignored, run outside the sandbox since Brave
  can't start in it): `tools/shoot-stop-panel.mjs`,
  `tools/shoot-vehicle-panel.mjs` and `tools/shoot-nearby.mjs` (which
  fakes the location and its permission; usage in their head comments; quote
  arguments holding `?`). They drive headless `/usr/bin/brave` over
  `--remote-debugging-pipe` with `--use-angle=swiftshader
  --enable-unsafe-swiftshader`, answer the Worker from the fixtures moved
  to the present (`Fetch.fulfillRequest`), and navigate to `about:blank`
  between shots. A failed stop-panel run can leave `http.server` on port
  8765. A browser may run new modules against cached old ones: reload
  with Ctrl+Shift+R.
- **Mutation checks:** the local `tools/mutate-<module>.mjs` apply a list
  of mutations and run the module's tests (`node tools/mutate-api.mjs
  .`); extend them as the code changes, or mutate by hand for new
  modules.
- **Design sketches** (local, `tools/design-sketches/`): Sketch N is
  `boardN.mjs`, drawn by `render-boardN.sh` to `sketchN-*.png`, with its
  data from `prepare-*.mjs` and the `get-*.sh` downloads. New boards
  build on `look.mjs` (the settled look) and `mvt.mjs` (tile decoder).
  Sketches 5-8 predate the capsule. Sketch 10 is board8's pieces with
  its own board on the end (`board10-tail.mjs`, joined by
  `render-board10.sh assemble`).
