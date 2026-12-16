# Backlog

Open work: known gaps, things not yet checked, and ideas. Finished work
is in `git log`; the design rules are in [design.md](design.md). Within a
section, items are in no particular order.

## Next: choosing a stop ahead in the vehicle panel

Opened other than from a stop (the map, a route's diagram, a link to the
vehicle alone), the vehicle panel pins nothing. A tap on a stop ahead in
its diagram would make that the rider's stop, and the panel would then
act as if opened from it ([design.md](design.md), "The vehicle panel":
the pinned row, the stops after it faded, the map framed on the vehicle
and the stop, the keyed stops to count, "Passed").

What is there already:

- "Opened from a stop" is `state.stopId` set while `state.vehicleId` is:
  the address holds both (`?stop=` and `&vehicle=`), and the stop's
  panel is open under the vehicle's. Setting `state.stopId` from the
  vehicle panel so opens the stop's panel under it too; pinning without
  that would need a rider's stop of its own in `web/app/state.js`.
- The pure side already takes the rider's stop: `vehicleDiagram`,
  `tripStops` and `riderPin` in `web/lib/vehicle.js` (a stop the current
  trip doesn't list is looked for on the next trip), and
  `vehicleLines`, `stopsToRider` and `vehicleFrame` in
  `web/lib/vehiclemap.js`.
- `web/app/vehicle.js` frames and follows on `followedStop()`, and
  tracks "Passed" in `riderSeen` and `state.riderPassed`, each keyed on
  the vehicle and the stop. A stop under the vehicle not yet framed
  (`state.stopFramed`) frames itself through `showStopLive`.
- Each diagram row is an `li.stop` with `data-stop` (`tripStop` in
  `web/ui/vehicle.js`), classed `bypassed` when skipped and `after` past
  the rider's stop. It answers no tap. The panel's clicks go through one
  listener in `setUpVehiclePanel`, whose callbacks `web/main.js` passes.
- History: `openVehicle` pushes an entry, and `vehicleBack` goes back in
  history when it did. A stop pushed after the vehicle would make the
  vehicle's back chevron undo the pick instead of closing the vehicle;
  replacing the entry avoids that, but then Back can't undo the pick.

To settle first, then write into design.md's "The vehicle panel" (its
"Opened any other way ... nothing is pinned" changes):

1. Does the tap open the stop's panel under the vehicle's, so the back
   chevron lands on it, or only pin the stop?
2. Does the pick go in the address as a new history entry (Back undoes
   it) or in place?
3. Can the next trip's stops, after the turn row, be chosen, or only this
   trip's? Stops behind the vehicle and skipped stops can't be.
4. Can a panel opened from a stop move its pin to another stop, and how
   is a pick cleared?
5. How do the rows show they can be tapped?

Then build it in the three layers: which rows can be chosen as a pure
function in `web/lib/vehicle.js`, tested in `tests/web/vehicle.test.js`
against the fixtures; the tap as a new callback in `web/ui/vehicle.js`;
the pick in `web/app/vehicle.js`, wired in `web/main.js`. Check by eye: a
pick after opening from the map, from a route's diagram and from a link;
Back and the chevron after a pick; a pick on the next trip; the vehicle
passing the picked stop.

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
  stop's or route's lines).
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
- **The back chevron picked from the keyboard** closes its panel and the
  focus falls to the page. Esc moves it to what is left on top
  (`focusLeftOnTop`); the chevron could too.
- **While a new location fix is taken,** Near you keeps the last list
  with no sign of the wait.
- **The stop panel's map** draws vehicles on the street's centre, so
  where routes run side by side one is a few pixels off its line.
- **MapLibre warns "Unable to perform style diff"** when a second style
  is set before the first has loaded; it rebuilds the style, so nothing
  is lost, but the restyle could wait for the first load.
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

## Scheduled times

The page shows only the live feed's times ("No timetable" in
[architecture.md](architecture.md#decisions)). Reading SEPTA's static
timetable would reverse that decision, and the README's "no timetables".

- **A data source:** phldetours.fyi reads SEPTA's static GTFS but
  publishes no times. Either it adds a timetable to its data, or a
  scheduled job here downloads the GTFS and publishes a file per route
  and service day beside the page. The copy must be the one the live
  feed's `trip_id`s come from: a trip that doesn't join has no schedule,
  and a copy that joins few trips is refused, as a schema other than 12
  is.

With a timetable:

- **Times past the live feed's reach** (about 100 minutes ahead): a
  stop's later times, the night's last trip and the morning's first,
  each marked "sched.".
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
  bodies today ([api.md](api.md)). How often the feed does this isn't
  checked.
- **The metro's schedule:** lines in neither live feed (`NO_LIVE_DATA`)
  say "No times", with no link. Scheduled times, or a link to SEPTA's
  schedule once its address is confirmed, need this data source.

## Hosting, security and load

- **Polling while hidden:** the polls every 15 s and the redraw every
  second carry on in a hidden tab; browsers slow them but don't stop
  them. Pausing both on `visibilitychange`, and polling at once on
  return, saves the Worker's requests and the rider's battery and data:
  `/bus/vehicles` is about 36 KB compressed, so an open tab takes about
  9 MB an hour.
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
