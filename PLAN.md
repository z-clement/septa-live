# septa-live: plan

Open work first, then the decisions and checked facts the code relies on.
Finished work is in `git log`; design rules are in `DESIGN.md`.

## Next: the backlog down to zero

Every part of the page works end to end, on a phone, a tablet and a
wide screen. Next is polishing what is built before any new feature;
new features wait for 1.1 (the backlog's last group).

Next: the remaining backlog, in this order unless the user picks
otherwise.

1. **The open questions, asked together** (one round of questions, a
   recommendation first): the vehicle panel's "Waiting on the user's
   review" and "Open" items; "Search while a route is on view" and
   whether a click on the map closes search on a wide screen; "Search's
   open questions". Build what the answers settle, one commit each.
2. **Checks Claude can make against the live Worker** (`shoot-live.mjs`,
   `shoot-buttons.mjs`, under "Tools and checks"): vehicles gliding,
   the map's follow glide, the stops before the rider's dropping off,
   "Passed", a vehicle gone from the feed. A still shot can't show
   motion: a check reads positions from the page over time.
3. **Checks only the user can make** (a real phone or tablet, a real
   mouse, installing): gathered from the "Not yet seen" items into one
   short list for the user, with what to look for in each.
4. Then "Still to design" (the look, revisited), "Data", and last 1.1.

Design work: discovery questions with a recommendation. A bigger change
then gets a rough board checked by eye (`look.mjs`); a minor one (a
button, an icon, a state) goes straight to code, checked by eye in the
page.

## Backlog

Smaller work and ideas, for after the draft. Not in priority order
within a group, except that 1.1 comes last.

### The vehicle panel

Built: the panel from a stop's time, from a tap on the map (the capsule
under the finger, else the nearest within 44 px) and from a route's
diagram; the next trip joined on, "Later stops", the rider's stop
pinned under the sign (`riderPin`), and the map (`web/vehicle.js`,
`web/vehiclemap.js`). Following looks unlike a route's
view (Sketch 10, option A): the ringed capsule on the map and leading
the sign, the route's other vehicles as dots with small noses on the
route's other direction (faded), and the 250 ms take-over
(`takeoverSize`, `startTakeover`).

- **A vehicle gone from the feed** (`keptVehicle`): the follow button
  hides, since it follows only a vehicle in the feed, and the trip's
  line stays drawn from the last position. Not yet seen against the
  live Worker, only with `tools/shoot-vehicle-panel.mjs`'s `drop:` step.
- **Waiting on the user's review** (built without a sketch): within 60 px (`FOLLOW_EDGE`) of the map's
  clear area the glide recentres on the vehicle, or, with a stop open
  under it, refits the two (`glideTo`); only a drag stops following;
  the ringed mark's nose is the usual size and reads small; the dots'
  noses at 0.6 (`DOT_NOSE_SCALE`); the other direction faded the same as
  the way behind; the diagram's touch area (12 px above and below the
  capsule, 4 px beside).
- **Open:** whether the diagram's top capsule wears the ring too.
- **Not yet seen by eye:** the take-over's motion (shots show only its
  end); the stops before the rider's (`stopsToRider`) dropping off as
  the vehicle passes them (check against the live Worker); a tap on the map on a phone; two capsules close together on the
  map; the glide (the fixtures don't
  move: check against the live Worker); a turn row with no destination;
  a next trip whose route file can't be read; a vehicle whose trips fail to load (the map falls
  back to the stop's or route's lines); the pinned stop's "Passed" (the
  fixtures don't move: check against the live Worker, opening a vehicle
  a minute or two from the stop).
- **Ideas:** the detour branch beside skipped stops in the panel's
  diagram (now hollow stops on a dashed line, no magenta branch); the
  age in minutes, and capsules' words for screen readers; check the
  2-minute old-position threshold against more snapshots; a near-black
  route's diagram line is hard to see in dark mode.

### The map's buttons, motion and the sheet

- **The sheet's drag, not yet seen on a real phone** (`setUpDrag` in
  `web/sheet.js`, `web/snap.js`; headless Brave's emulated touches come
  too slowly to show a short flick): a flick's feel and `FLICK`'s speed,
  the list coasting after a drag down that only scrolled it, the map
  keeping its top as it resizes (`resizeKeepingTop`), and a drag while
  the map glides to a followed vehicle.
- **The locate and follow buttons, not yet seen by eye:** on the tablet
  layout, where the map's bottom-right corner stands on the sheet; the
  locate button's first tap on a real phone, with the browser's prompt;
  a locate tap with the location denied (Near you says so, the map
  stays).
- **Vehicles glide, not yet seen by eye** (`web/glide.js`,
  `refreshVehicles` in `web/main.js`; the fixtures don't move: check
  against the live Worker): the glide itself, the followed vehicle's
  glide with the map's, a redraw mid-glide (it ends the glide where it
  is headed), and reduced motion.

### The laptop, desktop and tablet layout

Built (DESIGN.md, "Layout"): the side panel from 1024 px (`WIDE` in
`web/sheet.js`, the last block of `web/page.css`), the tablet's 480 px
sheet over the map from 600 px (`sheetCover`, `clearOfSheet` in
`web/main.js`), search in the panel's head, `WIDE_ZOOM_OUT`, `/` and
Esc (`escape`), and hover.

- **Search while a route is on view:** on a wide screen the route takes
  the head's place, so search is reached only with `/` or by closing the
  route. Open: whether the route field needs a way into search.
- **Not yet seen:** a real tablet (the sheet's drag, the keyboard over
  it, the rider's location); a real mouse (headless Brave reports no
  fine pointer, so the tint was seen only with its rules lifted out of
  the media query: the `forcehover` step); the window resized across
  1024 px or 600 px with a panel open; Esc with the focus inside a
  closing panel (the focus falls to the page).
- **Open:** whether a click on the map closes search on a wide screen
  (today search stays open beside the map).

### Near you

- **Not yet seen on a phone** (`web/nearby.js`; in `web/main.js`
  `locate`, `showNearbyLive`, `refreshNearbyArrivals`; the sheet's
  `showNearby`): the browser's location prompt, the remembered
  permission on a later visit, a tap on the rider's ring, and the map
  refitting as a followed vehicle moves. Check again after the redesign.
- **Marks at a busy corner, not yet seen by eye:** the sides chosen
  again after a zoom (`zoomend` in `web/main.js`), and the long leader
  (`PLATE_LEADER_LONG`) on the tablet and wide layouts, where
  `PLATE_ROOM` may not hold its plate whole.
- **An opened item's frame** (`frameOpenedItem` in `web/main.js`) and
  `PLATE_ROOM`'s even 64 px around each stop: seen only on a phone. Not
  yet seen on the tablet or wide layout; a plate of two or three badges
  can still lose a little at the edge.
- **The sheet's resting height** showed about one and a half signs over
  a map framed on the stops; check it again with route items.
- **While a new fix is taken** the old list stays with no sign of the
  wait.

### Routes, stops and maps

- **Search's open questions** (DESIGN.md, "Search"; `web/search.js`,
  `web/searchpanel.js`, `web/place.js`): a metro station named after
  its cross street alone ("Erie" on the B1, listed apart from Erie Av &
  Broad St): join a station within 150 m of a corner to that place?; a
  corner's signs repeat names (do the keys suffice?); same-named places
  with no location to tell them apart ("broad st" lists Broad St & Main
  St three times, in three towns); the place's title takes its street
  order from its first stop, not from what the rider typed; the place's
  map draws only its keys, no lines of its own.
- **The metro's schedule:** the lines in neither live feed
  (`NO_LIVE_DATA`) say "No times", with no link; scheduled times, or a
  link to SEPTA's schedule once its address is checked, wait for a
  data source.
- **The stop panel's map:** vehicles sit on the street's centre, so
  where routes run side by side one is a few pixels off its line.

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
- **Installing, not yet seen on a phone** (`web/manifest.webmanifest`,
  `web/icons/`): the install prompt on Android, Add to Home Screen on
  iOS, the icon under each launcher's mask, and the page opening
  standalone with the bars in the land's colour, light and dark.

### Still to design

- **The look, revisited:** colours, fonts and the rest of DESIGN.md's
  "Foundations". As it stands the page reads as generic, made by
  default choices, and isn't distinct enough to stand out. A design
  pass for an identity of its own: discovery questions, then rough
  boards compared by eye, before any change to `web/theme.js` or
  `web/page.css`. Includes the name ("septa-live" is a working title,
  also in `web/manifest.webmanifest`) and the icon: `web/icons/` holds
  a placeholder, a vehicle's capsule on cream.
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

### 1.1: new features

After the rest of the backlog, once what is built is polished.

- **Saved routes** (DESIGN.md, "Near you", "The network overview",
  "A route's view"): listed first in Near you, the overview's sheet and
  search before anything is typed; saved and unsaved by a star in the
  route's view field.

## Decisions

- A live bus map with fewer features than rider apps and no trip
  planning or alerts. Its own design (DESIGN.md). Scheduled times come
  only from the live feed's trips not yet started, marked as such, in
  time order among the live ones; there is no static timetable.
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
  (`block_<n>_schedBasedVehicle`) count as no vehicle in the page;
  their trips' times show as scheduled.
- **Failures:** data that can't be fetched is cleared, not kept, with a
  notice (routes, vehicles, live times each have their own).
- **Installable, not offline:** a manifest and icons, no service worker.
  Without a signal the installed page fails as it does in a browser;
  nothing is cached, so nothing old can show as current.

## Facts checked

From the fixtures in `tests/fixtures/` (Saturday 2026-12-12, 16:08 and
21:30 Philadelphia time) unless noted.

- SEPTA's feeds send no CORS headers, so the Worker proxies them;
  phldetours.fyi sends `access-control-allow-origin: *` and
  `max-age=600`, so the page reads it directly.
- **Vehicle positions:** 920 vehicles, 515 with a trip. `route_id`s match
  bus GTFS's current names (`T1`, `M1`, `124`). **L1, B1, D1 and D2 are
  in neither feed.** Bearing on only 323 of 920. Positions are fresh
  (median 3 s; a T1 in the tunnel was 6 min old). 506 name a stop:
  319 `STOPPED_AT` it (median 20 m from it, 274 within 50 m, one 5 km
  off) and 187 `IN_TRANSIT_TO` it (median 132 m, 7 within 50 m).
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
  `tools/shoot-vehicle-panel.mjs`, `tools/shoot-times.mjs` (any page
  address, a route's view included, with a script run before the shot
  and an optional wait after it, long enough for search to load the
  stops; it prints only the page's text, so a check writes what it
  found into the page)
  and `tools/shoot-nearby.mjs` (which
  fakes the location and its permission, and drags a finger over the
  sheet with `touch:`; usage in their head comments; quote
  arguments holding `?`). `SHOOT_SIZE=1280x800` makes `shoot-nearby.mjs`
  and `shoot-vehicle-panel.mjs` shoot a desktop window at 1x;
  `shoot-vehicle-panel.mjs` also takes `key:<name>`, `hover:<x>:<y>`
  (printing the map's cursor) and `forcehover`. They drive headless `/usr/bin/brave` over
  `--remote-debugging-pipe` with `--use-angle=swiftshader
  --enable-unsafe-swiftshader`, answer the Worker from the fixtures moved
  to the present (`Fetch.fulfillRequest`), and navigate to `about:blank`
  between shots. A failed stop-panel run can leave `http.server` on port
  8765. A browser may run new modules against cached old ones: reload
  with Ctrl+Shift+R.
- **Against the live Worker** (same setup, no fixtures; the vehicles
  move, so the glide, "Passed" and "Now" can be checked):
  `tools/shoot-live.mjs` (shots `name|scheme|?query|script`, the script
  run after load, such as `location.hash='#15.6/39.9885/-75.1482'` to
  zoom in); `tools/shoot-buttons.mjs` (location faked at Erie & Broad:
  load, locate, drag, a vehicle, drag, follow, locate, printing both
  buttons' state); `tools/shoot-open-item.mjs` (location faked near 6th
  & Mercy: opens the 47 in Near you, a time, then back, printing the
  map's hash each half second).
- **A screen recording** from the user: `ffmpeg -i <file> -vf
  "fps=2,scale=294:-1,tile=9x3" -frames:v 1 <out>.png` tiles it into one
  image to read.
- **Mutation checks:** the local `tools/mutate-<module>.mjs` apply a list
  of mutations and run the module's tests (`node tools/mutate-api.mjs
  .`); extend them as the code changes, or mutate by hand for new
  modules. A pattern the code no longer holds prints SKIP: four in
  `mutate-stop.mjs` (the row states and reasons) are stale. "street zoom"
  in `mutate-stopmap.mjs` survives, since the tests import the constant.
- **Design sketches** (local, `tools/design-sketches/`): Sketch N is
  `boardN.mjs`, drawn by `render-boardN.sh` to `sketchN-*.png`, with its
  data from `prepare-*.mjs` and the `get-*.sh` downloads. New boards
  build on `look.mjs` (the settled look) and `mvt.mjs` (tile decoder).
  Sketches 5-8 predate the capsule. Sketch 10 is board8's pieces with
  its own board on the end (`board10-tail.mjs`, joined by
  `render-board10.sh assemble`). Sketch 12 (the rider's stop pinned in
  the vehicle panel) is built the same way by `render-board12.sh`, and
  Sketch 13 (scheduled times) on board7's pieces by `render-board13.sh`,
  after `get-stop-routes.sh stop-routes bus-6 bus-51 bus-55 bus-25`.
  Sketch 14 (the search button) is board13's pieces with its own board
  on the end, by `render-board14.sh` after `render-board13.sh`; Sketch
  15 (the locate and follow buttons) on board14's, by
  `render-board15.sh` after `render-board14.sh`; Sketch 16 (the sheet's
  three heights) on board15's, by `render-board16.sh`.
