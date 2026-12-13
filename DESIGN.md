# septa-live: design

The design guidelines: what is settled. Open questions and the sketches
under review are in `PLAN.md` (step 8).

septa-live is a focused web page and phone web app that shows riders the
current state of SEPTA's bus network.

## Shared with phldetours.fyi

phldetours.fyi takes on this design language too: the user ports it
there by hand, and septa-live never edits septa-detours. The foundations
and the marks for routes, stops and detours must therefore also work on
a page with no live data. Vehicles, arrivals and the age of the live
data belong to septa-live alone. Each app keeps its own name and logo.

## Principles

- **Original, complete and cohesive.** Nothing is copied from Transit or
  any other app (see CLAUDE.md), and nothing looks generic or
  machine-made.
- **Readable, with personality.** Reading comes first, but the page is
  not subdued, corporate or minimalist. Its character comes from
  wayfinding: the signs of streets and transit.
- **Unknowns look unknown** (CLAUDE.md's "never guess"): the page never
  fills a gap in the data with something that looks like data.

## Riders and where they use it

- **Riders** use it on a phone at a stop, on a phone anywhere else, and
  on a laptop or desktop.
- **First view:** with the rider's location, their nearby stops come
  first, and the map shows what is around them. Without a location, the
  map shows the whole network.
- **Placeless:** no Philadelphia motifs or landmarks; the map and the
  data carry the place.

## Foundations

- **Type:** Barlow, a typeface in the road-sign tradition (SIL Open Font
  License).
- **Colour:** routes appear in SEPTA's colours (`routes.json` `color`,
  and `text_color` for their numbers).
- **Themes:** light and dark, following the device's setting.
- **Base map:** septa-live's own style, over OpenFreeMap's vector tiles.

## Layout

- **Phone:** the map above, and the list below in a sheet that drags up
  over the map.
- **Laptop and desktop:** the panel on the left, the map on the right.

## The stop list

- **Saved stops come first**, then the stops near the rider.
- **Each stop is a sign:** a bold bar with the stop's key (the same
  letter as its label on the map), its name and its distance. Under it,
  one row per route and direction: the route's badge, the destination,
  the direction, and the next times.
- **Destinations wrap** to a second line rather than being cut short.
- **Stop names leave out SEPTA's suffix codes** (such as "FS"), which
  riders don't know. Two stops can then share a name; their keys tell
  them apart.
- **Distances are in feet:** the straight-line distance is exact, where a
  walking time would be a guess.
- **A station with no live times** (such as Erie on the B1) is listed
  after the stops that have times.
- **A closure shows twice:** a mark on the map where the detour data
  places it, and a line under each route it affects. When the data
  doesn't name the closed stop, that line says only that a stop nearby
  is closed.

## The map

- **A vehicle never looks like a stop.**
- **A vehicle jumps to each reported position.** Sliding between readings
  would show places the feed never reported.
- **Following a vehicle,** the map glides to keep it in view, so its
  movement has a frame of reference.

## Words

- **Voice:** neutral and factual.
- **Language:** English, ready for Spanish: no words inside images, and
  room in every layout for longer text.
