# Backlog

Open work: known gaps, things not yet checked, and ideas. Finished work
is in `git log`; the design rules are in [design.md](design.md). Within a
section, items are in no particular order.

## Next: six steps

Daily riders come first, and detours are what sets Curbside apart. The
steps are approved in this order, **one session each: take the first one
listed here, delete each item as it is committed, and stop at the end of
the step.** `tools/audit/` and `tools/feed-record/` (gitignored, on the
user's machine) hold the scripts, live snapshot and screenshots named
below; run them from the repo's root. `tools/checks/` holds quicker ways
to check a change, each explained at its top: `checks.mjs` (every test,
in about 15 seconds), `case.mjs` (only the browser cases named),
`mutate.mjs` (break the code, see a test fail), `shoot.mjs` (screenshots
of the panels), `real.sh` (screenshots of the real map, outside the
sandbox only), `sheets.sh` (those side by side), `repeat.mjs` and
`slow.mjs` (find a browser case that fails now and then).

### Left of step 1: show the right information

Its code is done. What is left is **by eye, the user's to do** on the
live page: a route 53 stop with one or two live times (`16398`), a metro
station (69th St, `20845`), any stop late at night, and the detours on
the map at Erie & Broad (`21260`), from the overview and from a route:
only those of routes that stop there.

### Left of step 6: a design crit

The agreed faults are fixed: one head for every view, two edges in every
list, tinted plates only on real signs, the credits on one line. What is
left:

- **A heading above the saved stops** on the overview's sheet, first.
  The user finds the sheet a little off without one: the saved routes and
  Near you each have a small spaced label ("Saved routes"), and the saved
  stops have none, so the sheet starts at a bare tinted sign.
  `showSavedItems()` in `web/ui/saved.js` puts the stops straight into
  `#saved`; `routesGroup()` there is the pattern to follow, and
  `web/css/saved.css` holds the spacing. To settle with the user: "Saved
  stops" over the stops and "Saved routes" over the routes, or one "Saved"
  over both. Then look at the sheet with one stop, with several (the fold
  row says "3 more saved stops"), and with only routes saved, since a
  heading makes the sheet's resting height grow; and put the rule in
  [design.md](design.md), "Saved stops and routes".
- **The stop the rider came from isn't marked** on a route's diagram,
  which opens at it; [design.md](design.md) gives it a tinted plate with
  its key.

Seen, and left as they are unless riders trip on them:

- **Near you's map is crowded at Erie & Broad on a phone.** A vehicle
  covers a plate's badge, since vehicles pass over plates and never move
  them; and a station's two directions each have a plate, with the same
  badges on both.
- **A near-black route in dark mode** is two thin light lines on the map,
  unlike any other route.
- **The 47's vehicles in both directions pile up** in one column at the
  zoom its view opens to.
- **The wide layout's side column is mostly empty** under a stop.

`real.sh` draws every view over the real map, `real.sh <name part>` only
the views so named, and `sheets.sh` lays them side by side in
`tools/checks/real/`: `sheet-light.png`, `sheet-dark.png` and
`sheet-wide.png`. "Couldn't load this route's stops" on them is a route
with no fixture, not a fault. `web/icons/preview.png`, a shared link's
picture, is the `city` card of `cards.mjs` in 256 colours; `make-real.mjs`,
then `make-cards.mjs`, write that script.

**Alongside, in any step:** 15 of the 23 modules in `web/app/` are in one
import cycle around a state object of 62 fields (`tools/audit/graph.mjs`).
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
- **The metro's schedule at a saved stop:** a saved metro station says "No
  live time" on the opening sheet, though its panel has scheduled times:
  the opening sheet doesn't read the timetable.

## Not yet checked by eye

Each of these is built, but hasn't been seen in a real browser in every
state. Worth a look when working nearby.

- **A shared link's preview:** paste the page's address in a chat app once
  the picture is live.
- **The credits' line on a phone,** folding to ⓘ at the first drag by
  finger, and opening again at a tap.
- **Saved stops and routes** on a phone and on the real map: the stars
  under a finger, the plates at the sheet's resting height, and Near
  you's map with a saved route far from the rider, whose stops have
  plates outside the frame.
- **Taps on the map's stops, by finger:** at zoom 15, where a corner's
  stops are closest together, and beside vehicles; and the first zoom to
  street scale on a slow connection, before the stops are in.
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
- **Search:** the open search field's spruce edge; the faint edge of the
  fields and map buttons in dark mode.
- **A view's head, by finger:** the back chevron and the × beside the
  sheet's handle, which drags the sheet from its middle.
- **The vehicle panel:** a vehicle that leaves the feed while open (it
  stays at its last position, and the follow button hides); the
  follow take-over's motion; two capsules close together on the map; a
  turn row with no destination; a next trip whose route file can't be
  read; a vehicle whose trips fail to load (the map falls back to the
  stop's or route's lines); a picked stop the vehicle then passes
  ("Passed", and the map following the vehicle alone); by finger, the
  rider's stop sticking to the sheet's foot and head as the list scrolls,
  and a pick on a touch screen, which shouldn't ring the row.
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

- **The D1 and D2 are said to have no live data, and on weekdays they
  have** ([data.md](data.md)). `NO_LIVE_DATA` (`web/lib/stop.js`) holds
  both, so a route's view says SEPTA's feeds don't include the line and
  never asks for its trips, though nothing in the code keeps its vehicles
  off the map; and a stop takes every trip in the timetable to run, even
  one the feed has cancelled. Taking the two out of the set is the likely
  fix. First settle what they say when the feed has none of their trips,
  as on a Saturday: "No live time" is true then too. The B2
  had one trip not yet started in one snapshot, so the metro needs a look
  as well. `design.md` (three places), `architecture.md` ("Scope") and
  the comment on the set say the same and change with it.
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
- **Two saved stops of one name** (the two sides of a street) read alike
  in search until the location is known, which gives each its distance.
  The overview's sheet gives their directions.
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

## Still to design

- Wheelchair access on a stop's sign.

## Data

- **Cancelled trips** are left out. A cancelled trip lists no stops and
  no start time, so at most a route's view could count them per
  direction. One snapshot lists 176, which looks like a whole day's, and
  trips marked cancelled have been seen running. Check across a day's
  snapshots whether a cancelled trip later shows a vehicle, and whether
  the count falls as times pass; then decide. The feed's recording
  (`tools/feed-record/data/trips.jsonl`, its format at the top of
  `record.mjs`) has a day of ten routes' trips to check both in.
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

After the six steps:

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
