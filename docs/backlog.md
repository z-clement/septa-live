# Backlog

Open work: known gaps, things not yet checked, and ideas. Finished work
is in `git log`; the design rules are in [design.md](design.md). Within a
section, items are in no particular order.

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

## Routes, stops and maps

- **The metro's schedule:** lines in neither live feed (`NO_LIVE_DATA`)
  say "No times", with no link. Scheduled times, or a link to SEPTA's
  schedule once its address is confirmed, need a data source.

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

## Next features

After the items above, once what is built is polished:

- **Saved routes** ([design.md](design.md): Near you, the network
  overview, a route's view, search): listed first in Near you, the
  overview's sheet and search before anything is typed; saved and
  unsaved by a star in the route's field.
