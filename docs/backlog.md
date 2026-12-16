# Backlog

Open work: known gaps, things not yet checked, and ideas. Finished work
is in `git log`; the design rules are in [design.md](design.md). Within a
section, items are in no particular order.

## Next: scheduled stop times

The page shows only the live feed's times ("No timetable" in
[architecture.md](architecture.md#decisions)). Reading SEPTA's static
timetable reverses that decision, and the README's "no timetables";
both change once the design below is settled.

What the page has today: the trip updates feed reaches a median 24
minutes ahead, 90% within 45 ([data.md](data.md)). Trips not yet
started carry placeholder vehicles (`PLACEHOLDER` in
`web/lib/times.js`) and show as "sched." (`scheduledLabel`). Lines in
neither live feed (`NO_LIVE_DATA` in `web/lib/stop.js`) say "No times".

**The data source is phldetours.fyi:** it already reads SEPTA's static
GTFS, and adds the timetable to its published data, a contract change
made in septa-detours, not here. The join is measured
([data.md](data.md), "What the feeds hold"): the release in effect on a
trip's date joins fully; the latest can't be used before its date. Its
requirements, as asked of septa-detours:

- A file per route key and service date, for every bus-feed route
  (metro and trolleys included; not rail), from at least the previous
  service day through the next, America/New_York.
- The release chosen per service date from its `feed_info.txt` range
  and calendar; a date no release covers has no file, never one filled
  from a neighbouring release.
- Each trip: `trip_id`, `direction_id`, `trip_headsign`, service date,
  `feed_version`. Each stop time: `stop_id`, `stop_sequence`, arrival and
  departure as POSIX seconds (converted by GTFS's noon-minus-12-hours
  rule), `pickup_type`, `drop_off_type`, and `timepoint`. A missing
  field is `null`.
- `status.json` names each published date's `feed_version`.
- A new `schema_version`, released together with Curbside's change, since
  Curbside refuses any version but 12; a sample file (a busy bus route
  and a metro line) to keep as a fixture.

**Next step, once septa-detours publishes it:** read the new contract
(`src/septa_detours/export/contract.py` there) and its sample files, and
compare them with the requirements above. Then settle with the user the
first feature from the list below (the suggestion is times past the live
feed's reach, whose stop-route-day lookup the others reuse) and its
wording in [design.md](design.md); then update the decisions in
architecture.md and the README, and `SCHEMA_VERSION` in
`web/lib/status.js`. Curbside checks the join itself: `stop_id` at each
`stop_sequence`, and a timetable that joins few trips is refused.

With a timetable:

- **Times past the live feed's reach:** a stop's later times, the
  night's last trip and the morning's first, each marked "sched.".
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
- **The metro's schedule:** lines in neither live feed (`NO_LIVE_DATA`)
  say "No times", with no link. Scheduled times, or a link to SEPTA's
  schedule once its address is confirmed, need this data source.

## Not yet checked by eye

Each of these is built, but hasn't been seen in a real browser in every
state. Worth a look when working nearby.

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
- **Two vehicles at a diagram's first stop** sit side by side over the
  start of its name and hide it: route 47 southbound at 5th-Godfrey Loop,
  with the vehicles in `tests/fixtures/`.

## The vehicle panel

- The detour branch beside skipped stops in the panel's diagram (now
  hollow stops on a dashed line, with no magenta branch).
- The position's age in minutes, and the capsules' words for screen
  readers.
- Check the 2-minute threshold for an old position against more
  snapshots.
- A near-black route's diagram line is hard to see in dark mode.

## Still to design

- The feed's age outside the panels.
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

After the items above, once what is built is polished:

- **Saved routes** ([design.md](design.md): Near you, the network
  overview, a route's view, search): listed first in Near you, the
  overview's sheet and search before anything is typed; saved and
  unsaved by a star in the route's field.
- **Detours in words on a route's view:** a banner at the head of the
  sheet for each detour or closure in effect on the route, read at a
  glance without finding it on the map or the diagram. Today a detour
  shows only on the diagram of the direction on view (its branch and
  "Detour via ..." row), so one in the other direction, or below the
  fold, goes unseen. Each banner could say the direction, the streets
  it takes, the stops it bypasses and until when (its dates and daily
  hours), and tapping it could pick that direction and scroll to the
  branch. Its wording and look are to settle in
  [design.md](design.md) (A route's view) first.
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
