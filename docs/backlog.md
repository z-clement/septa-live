# Backlog

Open work: known gaps, things not yet checked, and ideas. Finished work
is in `git log`; the design rules are in [design.md](design.md). Within a
section, items are in no particular order.

## Next: five steps

Daily riders come first, and detours are what sets Curbside apart. The
steps are approved in this order, **one session each: take the first one
listed here, delete each item as it is committed, and stop at the end of
the step.** Step 4 starts with questions and rough sketches for the user.
`tools/audit/` and `tools/feed-record/` (gitignored, on the user's
machine) hold the scripts, live snapshot and screenshots named below; run
them from the repo's root. `tools/checks/` holds quicker ways to check a
change, each explained at its top: `checks.mjs` (every test, in about 15
seconds), `mutate.mjs` (break the code, see a test fail), `shoot.mjs`
(screenshots of the panels), `real.sh` (screenshots of the real map,
outside the sandbox only), `repeat.mjs` and `slow.mjs` (find a browser
case that fails now and then).

### Left of step 1: show the right information

Its code is done. These two wait on the clock and on the user, so step 4
goes first; take item 1 in whichever session is open once it can be done.

1. **Read the feed's recording,** complete about 8:30 am on 2026-12-23:
   `node tools/feed-record/read.mjs`
   reports on what `record.mjs` has saved so far (ten routes every 5
   minutes for a day; `record.log` says when it is done). It answers two
   questions: whether the feed gives a trip times from about 45 minutes
   before its start at every hour, and whether a trip with none by then
   ever runs. The stop panel's rule rests on both: correct `FEED_LEAD`
   (`web/lib/timetable.js`) if the recording disagrees. Then put the
   finding in [data.md](data.md), whose "only so far ahead" gives no
   figure.
2. **By eye, the user's to do** on the live page: a route 53 stop with one
   or two live times (`16398`), a metro station (69th St, `20845`), any
   stop late at night, and the detours on the map at Erie & Broad
   (`21260`), from the overview and from a route: only those of routes
   that stop there.

### Step 4: saved stops and routes

Nothing of it is built, and the page stores nothing yet. **Start with the
questions below and a rough sketch** (the last board is
`tools/design-sketches/board19.mjs`, drawn by `render-board19.sh`), then
build the items in order.

1. **A star on a stop and on a route,** kept in `localStorage`, on the
   device only; the page still works when storage is refused, which
   throws on some browsers' first touch of `localStorage`.
   - [design.md](design.md) designs saved routes ("A route's view" puts
     the star on the plate at the map's top); saved stops are new.
   - The route's plate is `#route-field` (`web/index.html`), filled by
     `showRoute` (`web/ui/routes.js`). The stop's sign is made in
     `showStopPanel` (`web/ui/stop.js`), between the chevron and the ×.
   - What is saved and how it is read back is a pure module in `web/lib/`;
     the storage itself is touched in `web/app/` only. Keys: a route's is
     its `routes.json` key (`bus-21`), a stop's its `stop_id`.
   - The browser test's cases share one origin, so what one saves the next
     would find: `page.reset` (`tests/browser/page.mjs`) needs to clear it.
2. **Saved ones come first** on the opening sheet, in Near you, and in
   search before anything is typed.
   - The opening sheet is `#overview` (`web/index.html`), styled by
     `web/css/plates.css`; Near you's rows are `nearbyItems`
     (`web/lib/nearby.js`), drawn from `showNearbyLive`
     (`web/app/nearby.js`); search's untyped list is `searchView`'s
     `typed: false` (`web/lib/search.js`).
3. **The README's "Privacy"** says nothing is kept between visits: it
   becomes "saved only on your device", with how to remove them. If saved
   stops show live times on the opening sheet, the page asks the Worker
   for them on every visit, and "Privacy" says that too.
4. **The docs that say "not yet built":** the top of design.md and its
   four mentions of saved routes, and a section for saved stops.

Questions for the user first:

- **What a saved stop shows** on the opening sheet: its name and routes,
  or its next times too.
- **Where the stop's star goes,** since the panel's head already holds a
  chevron, the sign and a ×.
- **Whether a saved route remembers its direction.**
- **The order:** as saved, or nearest first once there is a location.
- **How the list grows:** design.md has every plate of the opening sheet
  show at its resting height on a phone, and saved ones push "Detours now"
  down.
- **One that SEPTA's data no longer has** (a renumbered stop, a dropped
  route): kept and said to be gone, or left off. It can't be matched to
  another on a guess.

### Step 5: the map and the finish

1. **Tappable stops** at street zoom, from `stops.geojson`; today only
   vehicles, the rider's ring, Near you's plates and detours' marks can be
   tapped. Their order is in `web/app/controls.js`, and `tapped`
   (`web/lib/tap.js`) picks among what is near.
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

**Alongside, in any step:** 15 of the 22 modules in `web/app/` are in one
import cycle around a state object of 61 fields (`tools/audit/graph.mjs`).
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

- **Taps on detours' marks, by finger:** a diamond and a striped square,
  zoomed out and at street scale, and where vehicles crowd them (Broad &
  Erie). Seen with a mouse only.
- **Detours zoomed out:** a route, a stop or a vehicle opened at the
  zoom it frames to shows its detours' magenta paths and the route's
  dashed skipped stretch; the overview still draws them only at street
  scale.
- **Failed requests, on the real map** (block the Worker, then
  `phldetours.fyi`, in DevTools' network panel): the vehicles and times
  fade and then clear at 2 minutes, and what failed comes back by itself
  once unblocked, without moving a map the rider has moved.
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

- **The browser case "a route's line, from a file that loads on a later
  try" can fail,** though rarely: once in a full run (route G1 opened in
  Near you: "0 lines without its file, 0 with it"), never in over 100
  repeats. The row may move as the list redraws, between the test's aim
  and its click. It can stop a deploy; running it again passes.
- **A press is lost when a time's label changes under it:** a panel is
  rebuilt whole when any of its times moves on a minute, so a row held at
  that moment never hears the click. Touch is untested.
- **`network.geojson` isn't tried again when it fails:** MapLibre fetches
  it, not `web/app/data.js`, so the routes' faint lines, and the notice
  that they are missing, stay as they are until the page is reloaded.
- **A request that hangs never clears old data:** whether the last answer
  is too old is checked only when a request fails (`staysShown`), and
  `getJson` (`web/app/data.js`) has no timeout. `AbortSignal.timeout`
  would make a hung request fail.
- **A route on view that `routes.json` drops** when phldetours.fyi
  publishes throws every second (`showTimes`, `web/app/route.js`), which
  stops the page's redraw. Closing it, as `loadFirstRoutes`
  (`web/main.js`) does a key the list doesn't have, fixes it.
- **A bus that has left can read "Due"** for about 2 minutes while
  requests fail: a time already past reads so (`timeLabel`), as the feed
  lags, and nothing newer comes to take it away.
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
