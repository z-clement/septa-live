# Backlog

Open work: known gaps, things not yet checked, and ideas. Finished work
is in `git log`; the design rules are in [design.md](design.md). Within a
section, items are in no particular order.

## Next: five steps

Daily riders come first, and detours are what sets Curbside apart. The
steps are approved in this order, **one session each: take the first one
listed here, delete each item as it is committed, and stop at the end of
the step.** Steps 3 and 4 start with questions and rough sketches for the
user. `tools/audit/` and `tools/feed-record/` (gitignored, on the user's
machine) hold the scripts, live snapshot and screenshots named below; run
them from the repo's root.

### Step 1: show the right information

1. **Read the feed's recording:** `node tools/feed-record/read.mjs`
   reports on what `record.mjs` has saved so far (ten routes every 5
   minutes for a day; `record.log` says when it is done). It answers two
   questions: whether the feed lists a trip from about 45 minutes before
   its start at every hour, and whether a trip it doesn't list by then
   ever runs. The next item can be built first and checked against it.
   Then put the finding in [data.md](data.md), whose "only so far ahead"
   gives no figure.
2. **Fill the stop panel's gaps.** A row can leave out a trip between the
   times it shows: 466 of 1,409 rows on ten routes in one weekday-morning
   snapshot, 211 of them leaving out a trip already running with a real
   vehicle. One G1 stop showed 6, 22 and 201 minutes and left out a trip
   scheduled in 61. The feed's times end about 45 minutes ahead, but
   `feedReach` (`web/lib/timetable.js`) takes its reach at a stop to be
   the latest time it gives there, and one trip listed early sets that
   hours ahead; `timesPastFeed` then adds nothing before it. In
   `stopRows` (`web/lib/stop.js`), add the timetable's time, marked
   "sched.", for:
   - a running trip whose last live time is before its scheduled time at
     this stop;
   - a trip the feed doesn't list that starts 45 minutes or more from
     now.

   Still left out: a trip due to start within 45 minutes, or already
   started, that the feed doesn't list, since it may not be running; one
   listed with no times; one with live times past this stop but none at
   it. `ROW_TIMES` then limits only the times after the row's last live
   one, so a gap is always filled. `refreshNotRunning`
   (`web/app/stop.js`) already fetches each route's trips, and has to
   keep their last times and starts as well as the cancelled ones. Test
   on route 53's `20261216T221628Z` fixtures: Clarissa & Wayne shows
   5:19, 5:39 and 6:20 sched. and should gain 5:59. Checks:
   `node tools/audit/holes.mjs` (fixtures; 65 left out before the fix)
   and `node tools/audit/rule.mjs 2026-12-22 v202612200 3 17 21 23 47 52
   53 56 66 G1` (the live snapshot).
3. **One request for a stop's trips.** `/bus/arrivals` takes
   `&routes=<route_id>,<route_id>` and adds `trips`: each of those
   routes' trips without its stops (`trip_id`, `route_id`,
   `schedule_relationship`, `vehicle_id`, its last time). It replaces
   `refreshNotRunning`'s request per route on each poll (14 requests a
   poll at Frankford Transit Center). It only adds to the body, so the
   page now live keeps working. **The user pastes the Worker's bundle in
   before the page that needs it goes live** ([operating.md](operating.md)):
   say so when it is ready. Update [api.md](api.md).
4. **A stop's map draws only its own routes' detours.** `detourKey`
   (`web/app/style.js`) is null with a stop open and no route, so every
   route's detours are drawn (magenta lines at Erie & Broad for routes
   that don't stop there). Check a place's map for the same.
5. **Detours refresh.** phldetours.fyi publishes every 15 minutes; the
   page reads its files once (`loadDetours` in `web/main.js`;
   `checkedStatus` in `web/app/data.js`; `web/app/routefiles.js` holds
   each route's detours). Every 15 minutes while shown, and when a hidden
   tab returns, fetch `status.json`, and when its `generated_at` has
   changed, reload the starts, the paths, `routes.json` and the route
   files in use. Say how old the detours are once `generated_at` is over
   an hour old. The same reread gives `timetables.js` its new dates, which
   a page left open past a day lacks today.

By eye, once these are in: a route 53 stop with one or two live times
(`16398`), a metro station (69th St, `20845`), and any stop late at night.

### Step 2: make it reliable

1. **A browser test,** first, so the fixes below are seen to fail and
   then pass. `tools/audit/clicks.mjs` is the starting point: a server
   over the fixtures, headless Firefox driven over WebDriver BiDi with
   Node's own `WebSocket`, and a stand-in for the map library (headless
   Firefox has no WebGL2 in the sandbox). No dependency. Name it so
   `node --test` doesn't collect it (`tests/browser/smoke.mjs`), with its
   own npm script and CI job. Cover opening a stop, a route, a vehicle,
   search and Near you with no error logged. CI is on Node 20, past its
   end of life, which has `WebSocket` only behind
   `--experimental-websocket`: move it to a supported LTS.
2. **Lost clicks.** `showStopPanel` (`web/ui/stop.js`) and
   `showPlacePanel` (`web/ui/place.js`) rebuild the whole panel every
   second, since the age line is in the key they compare: 12 of 100
   mouse presses of 120 ms on a row were lost, and none with the rebuilds
   blocked (`tools/audit/control.mjs`). `web/ui/vehicle.js` leaves `age`
   out of its key and writes it with `setText`: do the same. Correct the
   doc comment in `ui/stop.js` on when it touches the page, and the one
   in `ui/sheet.js` ("Near you's, every second"). Touch is untested.
3. **Failed loads retry.** A failed first load is kept for the life of
   the page: `checkedStatus` and `loadStops` (`web/app/data.js`),
   `routefiles.js`, `timetables.js`, and `loadRoutes` and `loadDetours`
   in `web/main.js`. Forget the failure and try again on a later poll,
   waiting longer each time, and clear the notice once it loads.
4. **Vehicles start without the font.** At the end of `web/main.js`,
   `poll` starts only if `document.fonts.load(CAPSULE_FONT)` resolves; if
   it fails there are no vehicles and no notice.
5. **Data stays for 2 minutes after a failed request,** visibly aging,
   rather than clearing at once: vehicles (`web/app/live.js`) and each
   panel's times (`refreshArrivals` and its like). Then it clears, with
   the notice, as today. This changes the "Old data isn't kept" rule in
   [data.md](data.md) and the matching paragraph in
   [architecture.md](architecture.md); the Worker still never answers
   with an older feed.
6. **A message without WebGL2.** `createMap` (`web/app/map.js`) throws,
   which stops `main.js` and leaves the page blank.
7. **Near you redraws only on a change.** `showNearbyLive`
   (`web/app/nearby.js`) calls `setData` on the plates every second
   though nothing has changed.

### Step 3: detours to explore

1. **"Detours now" on the opening sheet,** with a key to the diamond, the
   striped square and the magenta line. The overview shows about 30
   diamonds and never says what they are
   (`tools/audit/shots/light-overview.png`).
2. **A list of the detours in effect, by route,** saying which aren't on
   the map. `routes.json`'s `detours.windows` gives every matched
   detour's dates and hours, placed or not, and `status.json`'s
   `unmatched` the ones whose route isn't in GTFS, so it needs no new
   file: in one snapshot 104 on 46 routes and 7 unmatched were in effect,
   82 of them on the map (`tools/audit/now-list.mjs`). A route's words
   come from its file (`detourNotices`), fetched when it is opened.
3. **Tappable diamonds and closed stops** (`web/app/controls.js`), opening
   the streets, hours, end and SEPTA's own words.

### Step 4: saved stops and routes

1. **A star on a stop and on a route,** kept in `localStorage`, on the
   device only; the page still works when storage is refused.
   [design.md](design.md) designs saved routes (Near you, the network
   overview, a route's view, search); saved stops are new.
2. **Saved ones come first** on the opening sheet, in Near you, and in
   search before anything is typed.
3. **The README's "Privacy"** says nothing is kept between visits: it
   becomes "saved only on your device", with how to remove them.

### Step 5: the map and the finish

1. **Tappable stops** at street zoom, from `stops.geojson`; today only
   vehicles, the rider's ring and Near you's plates can be tapped.
2. **Search order without a location:** `matchPlaces` (`web/lib/search.js`)
   sorts by name, so "broad" lists 12 routes, then a stop 21 miles away.
3. **A link keeps its map position with a route open:** `showFocus`
   (`web/app/route.js`) always fits the route, so `#zoom/lat/lon` is lost.
4. **Clutter on a phone:** the credits cover three lines of the map until
   the first drag; the age shows on both the map's chip and the stop and
   route views; vehicles at a diagram's first stop hide the start of its
   name (route 47 southbound at 5th-Godfrey Loop in the fixtures); Near
   you's plates and vehicles overlap at Erie & Broad.
5. **A black route's live dot in dark mode** (53, 16) looks hollow, which
   elsewhere means old data.
6. **A page title for each view,** a meta description and link preview
   tags (`web/index.html` has only "Curbside").
7. **Scheduled times in Near you,** for the opened route only: a timetable
   file is up to 172 KB gzipped, and City Hall has 30 routes.

**Alongside, in any step:** 12 of the 18 modules in `web/app/` are in one
import cycle around a state object of 53 fields (`tools/audit/graph.mjs`).
Untangle each as it is touched, not as a task of its own.

## The timetable

Open choices, each a constant in `web/lib/timetable.js`: `LOOKAHEAD` (8
hours), and `MIN_JOIN` (0.9 of the feed's `SCHEDULED` visits at the stop
must match the timetable, or the route adds none; at one stop that is
often only two or three visits).

**Yesterday's file is read until noon:** a service day's trip running past
noon the next day would be missed. None in the fixtures run past 2:14 am.

Still to build with the timetable:

- **A stop with no times says why:** not scheduled until a given time,
  or scheduled with no live times. The live feed alone can't tell a
  route that isn't running from one it has no data for.
- **Early or late** on the vehicle panel, for a trip that joins the
  timetable.
- **How often a route runs,** on a route's view, beside the live gaps
  between its vehicles.
- **Scheduled trips with no vehicle tracked,** which bear on the
  cancelled trips (under Data).
- **Stop times the feed gives only as a delay,** null in the Worker's
  bodies today ([api.md](api.md)). One snapshot has none; worth
  checking in others before building it.
- **The metro's schedule on its route view:** the stop panel shows a
  line in neither live feed (`NO_LIVE_DATA`) its scheduled times, but
  its route view still says "No times" at every stop.

## Not yet checked by eye

Each of these is built, but hasn't been seen in a real browser in every
state. Worth a look when working nearby.

- **Detours zoomed out:** a route, a stop or a vehicle opened at the
  zoom it frames to shows its detours' magenta paths and the route's
  dashed skipped stretch; the overview still draws them only at street
  scale.
- **Detour notices:** in the wide layout; several on one route or stop;
  one with no streets ("Southbound is on detour" over its hours); a
  place's panel naming a detour under its row.
- **Search and the stop panel:** the open search field's spruce edge
  with its keyline inside; a lettered key (A, B...) on the stop panel's
  solid plate, opened from a place picked in search, with the place's
  tinted signs beside it; the faint keyline on the fields and map
  buttons in dark mode.
- **The vehicle panel:** a vehicle that leaves the feed while open (it
  stays at its last position, and the follow button hides); the
  follow take-over's motion; two capsules close together on the map; a
  turn row with no destination; a next trip whose route file can't be
  read; a vehicle whose trips fail to load (the map falls back to the
  stop's or route's lines); a picked stop the vehicle then passes
  ("Passed", and the map following the vehicle alone); a pick on a touch
  screen, where the focus should stay put rather than ring the pinned
  row.
- **A hidden tab shown again** (`everyWhileShown`): no requests in the
  network panel while hidden; on return, fresh times and positions at
  once; a vehicle's "Passed" across the gap, for a picked stop it passed
  while the tab was hidden.
- **The focus after a back chevron** (`closeKeepingFocus`) in Firefox
  and Safari: seen in Chromium only, where the keyboard rings what is
  now on top and a mouse or touch rings nothing.
- **Near you at a busy corner:** the plates' sides chosen again after a
  zoom, and the long leader on the tablet and wide layouts, where
  `PLATE_ROOM` may not hold a plate whole.
- **Near you's frames** (`frameOpenedItem`, `PLATE_ROOM`'s 64 px around
  each stop) on the tablet and wide layouts: a plate of two or three
  badges can still lose a little at the edge.
- **The sheet's resting height** over a map framed on Near you's stops,
  with route items listed.

An installed home-screen app keeps its old icon until it is removed and
added again.

## Known issues

- **`tests/web/vehicle.test.js` loads `times.js` before setting TZ:** its
  static import of `web/lib/stop.js` pulls in `times.js`, whose clock
  format is made on load, before `process.env.TZ = "Asia/Tokyo"` runs, so
  the file's time-zone guard doesn't hold for it. Importing `stop.js`
  after TZ is set, as `vehicle.js` is, fixes it.
- **A route's fit, or a panel's frame, moves a few pixels** depending on
  whether the map's attribution has filled in when it is made:
  `fitPadding`'s bottom is the attribution's height at that moment.
- **While a new location fix is taken,** Near you keeps the last list
  with no sign of the wait.
- **The stop panel's map** draws vehicles on the street's centre, so
  where routes run side by side one is a few pixels off its line.
- **MapLibre warns "Unable to perform style diff"** when a second style
  is set before the first has loaded; it rebuilds the style, so nothing
  is lost, but the restyle could wait for the first load.
- **On the wide layout, a panel under open search stays in the Tab
  order:** search covers the side column, yet Tab past its results
  reaches the covered panel's buttons unseen. Its back chevron then
  closes search, the history step before it, and the panel stays open.
  Making the covered panel `inert` while search is open would keep the
  keyboard in what shows.

## The vehicle panel

- The detour branch beside skipped stops in the panel's diagram (now
  hollow stops on a dashed line, with no magenta branch).
- The position's age in minutes, and the capsules' words for screen
  readers.
- Check the 2-minute threshold for an old position against more
  snapshots.
- A near-black route's diagram line is hard to see in dark mode.

## Still to design

- Wheelchair access on a stop's sign.

## Data

- **Cancelled trips** are left out. A cancelled trip lists no stops and
  no start time, so at most a route's view could count them per
  direction. One snapshot lists 176, which looks like a whole day's, and
  trips marked cancelled have been seen running. Check across a day's
  snapshots whether a cancelled trip later shows a vehicle, and whether
  the count falls as times pass; then decide.
- **Detour evidence:** vehicles off their route's shape near a detour,
  and the feed's `SKIPPED` stops, could show a detour is running or has
  ended.
- **Crowding:** `occupancy_status` is in the vehicle positions feed for
  about half the vehicles, and cheap to add.
- **Regional Rail** has its own feeds (`septarail-pa-us`) and is out of
  scope for now.

## Hosting, security and load

- **The Worker's bill:** anyone can call the Worker, and Workers Paid
  charges per request with no cap. A usage notification in Cloudflare's
  dashboard is the first guard. A rate-limiting rule needs the Worker on
  a custom domain in a Cloudflare zone, since `workers.dev` takes no
  rules; `workers.dev` can then be turned off. Cloudflare's rate
  limiting binding for Workers is another way, to check against a
  Worker pasted into the dashboard.
- **A Content Security Policy:** GitHub Pages sends no custom headers,
  but a `<meta http-equiv="Content-Security-Policy">` in `index.html`
  can limit scripts to the page's own origin and connections to the
  Worker, phldetours.fyi and OpenFreeMap. MapLibre's worker, tiles,
  glyphs and canvas images need checking under it in the browser's
  console. `frame-ancestors` has no effect in a meta tag.
- **`x-content-type-options: nosniff`** on the Worker's responses: its
  404 repeats the path asked for. The body is JSON with its content
  type, so a browser shouldn't render it as a page; the header makes
  sure.
- **The custom domain:** `live` is a CNAME to GitHub Pages. If Pages is
  turned off with the record left, another account could claim the
  address; verifying the domain in GitHub's Pages settings prevents it.
- **Which Worker is deployed:** it is pasted by hand, so it can differ
  from `main`. The bundle could carry the commit it was built from in a
  response header.
- **OpenFreeMap** is the one source outside the project: free, with no
  key or account. A Philadelphia-area extract (PMTiles) served as a
  static file would remove it, at the cost of a vendored library.
- **SEPTA's feeds at scale:** each Worker instance fetches each feed at
  most every 15 s, so more instances mean more fetches. A cache shared
  within a Cloudflare location (the Cache API), or one fetcher for all (a
  Durable Object), would bound them.
- **phldetours.fyi's bandwidth:** `network.geojson` and `stops.geojson`
  (about 440 KB compressed together) come from phldetours.fyi's own
  Pages site, so Curbside's visits count against its soft limit (100 GB
  a month) as well as this site's.

## Next features

After the five steps:

- **Gaps on a route's view:** the minutes between each vehicle and the
  next in a direction, from the live feed alone, so bunching shows.
- **A vehicle's trail:** the positions seen since the page opened, faint
  behind its capsule, showing a vehicle off its route (see detour
  evidence, under Data).
- **A stop's board:** the stop's times in large type for a screen in a
  shop or at home (`?stop=<id>&board`). Each board polls all day.
- **An alert while the page is open** when a vehicle nears the rider's
  stop (a vibration or a notification). With the page closed it needs
  push, so a service worker and a server, against two decisions in
  [architecture.md](architecture.md#decisions).
- **Spanish** for the page's words.
- **Share features,** and with them the map's view in a shared link:
  the address keeps `#zoom/lat/lon`, so a link copied after Near you is
  centred near the rider (the README's "Privacy"). A share button could
  build its link from what is open and leave the view out, or keep it
  only once the rider has moved the map.
- **SEPTA's service alerts and elevator outages:** the README rules out
  alerts; listed in case that changes.
