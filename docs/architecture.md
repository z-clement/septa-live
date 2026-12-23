# Architecture

Curbside has two parts: a **Worker** that makes SEPTA's live feeds
readable from a browser, and a **page** that draws them, with
phldetours.fyi's routes, stops and detours, on a map.

```
                   every 15 s per Worker instance
SEPTA GTFS-realtime ────────────────► Worker (Cloudflare) ── JSON, CORS ──┐
  vehicle positions, trip updates     decode, cache, trim                 │ every 15 s
                                                                          ▼
phldetours.fyi/data/ ── routes, lines, stops, detours (CORS) ──────► the page (browser)
                                                                          ▲
OpenFreeMap ── vector tiles ──────────────────────────────────────────────┘
```

Only the rider's saved stops and routes are stored between visits, by the
browser (`app/saved.js`): the page has no back end of its own and no
service worker, and the Worker keeps only a few seconds of each feed in
memory.

## The Worker (`worker/`)

| Module | Does |
|---|---|
| `gtfsrt.js` | Decodes GTFS-realtime protobuf, the vehicle positions and trip updates feeds, by hand: no protobuf library. Every field the feed leaves out is `null`, except `schedule_relationship`, which takes the spec's default. |
| `api.js` | Parses a request (`parseRequest`) and builds its JSON body from a decoded feed (`buildBody`). Pure. |
| `feeds.js` | Fetches and caches the decoded feeds (`createFeedCache`): one fetch per feed at a time, kept 15 s; failures kept 5 s. `fetch` and the clock are passed in, so it is tested without a network. |
| `index.js` | The Worker's entry: HTTP in, JSON out with CORS and cache headers, status codes for failures. |
| `bundle.js` | Merges the modules into one file to paste into Cloudflare's dashboard. |

A request flows `index.js` → `parseRequest` → the feed cache → `buildBody`
→ a response. The endpoints are in [api.md](api.md).

## The page (`web/`)

```
web/
  index.html            the page's skeleton: the map, the search screen, the sheet and its panels
  main.js               starts everything, in order
  app/                  state and behaviour: what is open, what is loaded, when to draw
  ui/                   the DOM: builds each panel from a view object; paints the map's images
  lib/                  pure logic: decoding phldetours.fyi's files, working out what to show
  css/                  the stylesheets, one per area, linked in order
  vendor/               MapLibre GL JS and the Barlow fonts, unchanged
  glyphs/               the map labels' glyphs
  icons/, manifest.webmanifest   the home-screen app, and a shared link's picture
```

There is no build step: the browser loads `main.js` as an ES module, and
it imports the rest.

### Three layers, one name per feature

Each feature has a module of the same name in each layer:

| Feature | `lib/` works out | `app/` decides | `ui/` draws |
|---|---|---|---|
| a route's view | `route.js`, `directions.js`, `placement.js` | `route.js` | `route.js` |
| the stop panel | `stop.js`, `stopmap.js` | `stop.js` | `stop.js` |
| a place (search) | `place.js` | `place.js` | `place.js` |
| the vehicle panel | `vehicle.js`, `vehiclemap.js` | `vehicle.js` | `vehicle.js` |
| Near you | `nearby.js` | `nearby.js` | `nearby.js` |
| Detours now | `detourlist.js` | `detourlist.js` | `detourlist.js` |
| a detour's place | `detourplace.js` | `detourplace.js` | `detourplace.js` |
| the stops on the map | `stopmarks.js` | `stopmarks.js` | |
| search | `search.js` | `search.js` | `search.js` |
| what is saved | `saved.js` | `saved.js` | `saved.js`, `star.js` |

- **`lib/`** modules are pure functions of their arguments: phldetours.fyi's
  files, the Worker's bodies, a time. They return plain data (rows, labels,
  GeoJSON, MapLibre layers) and never touch the DOM, the network or a
  clock of their own. They are what `node --test` covers.
- **`app/`** modules hold the page's state and behaviour: they load data,
  keep the address and history, move the map, and call `lib/` and `ui/`.
- **`ui/`** modules take a view object (plain data, already worked out) and
  build the DOM from it. They report clicks through callbacks that
  `app/` passes in; they don't decide what happens.

Shared pieces have their own modules: `lib/times.js` (how times read),
`lib/timetable.js` (reading the timetable files and joining them to the
feed), `lib/retry.js` (keeping what has loaded, and when to try again what
failed),
`lib/capsule.js` (a vehicle's mark, and the feed's age the map's chip
gives, drawn by `ui/feedage.js`), `lib/tap.js` (which mark a tap on the
map lands on), `lib/detours.js` (which detours are in effect, and their
notices' words, drawn by `ui/detour.js`), `lib/network.js` and
`lib/basemap.js` (the map's style),
`ui/dom.js` (building elements, and keeping the keyboard focus across a
rebuild), `ui/panel.js` (parts every panel shares), `ui/sheet.js` (the
sheet's drag and fit).

The rest of `app/` serves every feature:

| Module | Holds |
|---|---|
| `config.js` | The addresses of phldetours.fyi's data and the Worker, how often each is asked again, and how often detours are checked against the clock. |
| `data.js` | Every fetch, each checked for the shape the page reads. |
| `state.js` | The state more than one module reads (below). |
| `notices.js` | The notices under the map. |
| `map.js` | The MapLibre map: its padding clear of the sheet, and moves to a frame. |
| `style.js` | The map's style, and the vehicles drawn on it. |
| `controls.js` | Taps and moves on the map, and the locate and follow buttons. |
| `published.js` | Reading phldetours.fyi's data again once it has published, and the notice of its age when it hasn't for over an hour. |
| `routefiles.js` | Route files the views read, loaded once each until phldetours.fyi publishes again. |
| `stops.js` | The bus stops, loaded the first time a view needs them, and the views that wait for them. |
| `timetables.js` | Timetable files Near you's opened route and the stop and vehicle panels read, loaded once each by route, date and release. |
| `navigation.js` | Back, Esc and `/`, and closing to the overview. |
| `live.js` | The vehicle poll, and the redraw every second. |
| `timers.js` | The page's repeating timers, which stop while the page is hidden and run at once when it's shown again. |

`main.js` calls each module's setup in order, wires each `ui/` panel's
callbacks to `app/`, and starts the loads and the timers.

Only `main.js` imports `app/saved.js`, which hears of what has loaded
through `stops.js`'s `onStops()` and `routefiles.js`'s `onRouteFile()`,
and of Near you's list through `nearby.js`'s `onNearbyList()`. The other
views are called by those modules directly.

### State

`app/state.js` holds everything more than one `app/` module reads:

- **What is open**, from the address: the route on view (`focus`) and its
  direction, the open stop, place, vehicle and detour's mark, and whether
  the list of detours is open.
- **What is loaded:** routes.json, the detours, the stops, the vehicles,
  each panel's arrivals or trips, the rider's location, and what they
  have saved.
- **Each panel's bookkeeping:** whether its map has been framed, the view
  to return to when it closes, whether it was opened by this page (so its
  back chevron can go back in history).

Anything only one module needs stays private to that module. Route files
(`routes/<key>.json`), shared by every view, are cached in
`app/routefiles.js`; timetable files
(`timetable/<key>/<date>.json`) in `app/timetables.js`.

`null` means "not loaded yet" or "couldn't be loaded", and a panel says
which. Two exceptions: the vehicles are an empty list until the first
poll and once they are cleared as old, and the stops' failure has its own flag
(`stopsFailed`).

### Drawing

The page redraws from state, never in increments:

- **Every second** (`showLive` in `app/live.js`), each open panel is
  rebuilt from the state and the clock: its rows are worked out again by
  `lib/` and handed to `ui/`. So countdowns, the data's age and a detour
  starting or ending are never a second stale. `ui/` keeps the keyboard
  focus across a rebuild.
- **Every 15 seconds** the page polls the Worker for vehicles, and for
  the times of whatever is open (a route's trips, a stop's or a place's
  arrivals, Near you's stops, a vehicle's trips).
- **Every 15 minutes,** and when a hidden page is shown again, it asks
  for phldetours.fyi's `status.json` (`checkPublished` in
  `app/published.js`). When `generated_at` has changed it reads the
  detours, `routes.json` and the open routes' files again; what is on
  show stays until each has come, and stays, with a notice, while a
  route's file can't be read. These
  requests always check with the server, since the browser may keep a
  file for 10 minutes and pair it with a newer status.
- **The map's style** is rebuilt whole (`styleFor` in `app/style.js`)
  when what it draws changes (a route opened, the theme switched), and
  MapLibre applies only the difference. The vehicles' positions are
  replaced in place, gliding from the old positions to the new.
- **Images** on the map (vehicle capsules, stop keys, plates, detour
  marks) are painted on a canvas when MapLibre first asks for them
  (`ui/draw.js`). Each image's id spells out what it shows, so one id is
  painted once and reused.

### The address and history

Everything open is in the address (`?route=`, `&dir=`, `?stop=`,
`?vehicle=`, `?place=`, `?detours=now`, `?detour=`, and the map's
`#zoom/lat/lon`), so a view can be reloaded or shared. Opening something
pushes a history entry, and the browser's Back closes it
(`app/navigation.js` handles `popstate`). A panel's back chevron goes back
in history when this page opened it, and otherwise closes it in place, so
a shared link's chevron never leaves the site. A route `routes.json`
doesn't list, or stops listing while it is open, leaves the address and
opens nothing (`showFocus` in `app/route.js`).

### Failures

Each source fails on its own, with its own notice under the map: routes,
vehicles, and live times. When the Worker can't be reached, its last
answer stays until it is 2 minutes old (`staysShown` in `app/data.js`),
so one failed poll blanks nothing; then it is cleared and the notice
shows ([data.md](data.md), "Rules the page follows"). A file
from phldetours.fyi under a schema other than 12 is refused outright
(`lib/status.js`). A request that gets no answer fails too, after 20
seconds for the Worker and 60 for a file (`LIVE_LIMIT_MS` and
`FILE_LIMIT_MS` in `app/config.js`).

A file from phldetours.fyi that fails to load is tried again on the first
15-second poll 30 seconds or more later, then after a wait that doubles
with each failure, up to 15 minutes (`createKept` in `lib/retry.js`). A
file that failed only because `status.json` did waits as long as that
one, and a rider who opens what needs the file, or taps "Try again", ends
the wait. The notice goes once the file is in. `network.geojson` is the
exception: MapLibre fetches it, and it isn't tried again.

In a browser without WebGL2 MapLibre can't draw, and nothing on the page
works without its map, so a message takes the whole page's place
(`ui/nomap.js`).

### Layouts

One page, three layouts, by width (`css/layouts.css`, and `WIDE` in
`ui/sheet.js`):

- **Phone** (under 600 px): the map above, the sheet below, dragged
  between a peek, resting and nearly full.
- **Tablet** (600-1023 px): the phone's sheet, 480 px wide, over a
  full-width map; the map's camera keeps clear of it.
- **Wide** (1024 px and up): a panel on the left, 360-440 px, with
  search in its head; the map on the right.

## Tests (`tests/`)

- `tests/worker/`: the decoder against `protoc`'s decoding of the same
  snapshots, the API's bodies, the feed cache, the HTTP handling and the
  bundle.
- `tests/web/`: every `lib/` module, against real snapshots; that every
  module's imports resolve, every module is reached from `main.js` and
  every linked file exists; the manifest and icons; a shared
  link's picture.
- `tests/ingest/`: the snapshot tool.
- `tests/browser/`: the page itself in headless Firefox, over the same
  snapshots; run apart from the others, with `npm run test:browser`.

The map, and how the panels look, are checked by eye
([development.md](development.md)).

## Decisions

- **GTFS-realtime, not TransitView:** its ids (`route_id`, `trip_id`,
  `stop_id`) join static GTFS, and so phldetours.fyi's data. The decoder is hand-written: the two feeds need
  a small part of the schema, and it keeps the Worker free of
  dependencies.
- **A Worker at all:** SEPTA's feeds send no CORS headers. The Worker
  also trims the trip updates feed (about 1,350 trips) to what a request
  needs.
- **Workers Paid:** decoding the trip updates feed takes 13-45 ms of CPU,
  over the free plan's 10 ms.
- **Pasted, not deployed with tooling:** the Worker is one merged file,
  so deploying needs no Cloudflare CLI or account token in the repo.
- **No build step, vendored files:** the page is served as written, and
  every third-party file is in the repository with its source and hash.
  What runs is what is reviewed.
- **No service worker:** the page installs to the home screen but caches
  nothing, so it can never show old data as current.
- **The timetable fills in, never overrides:** the live feed's times come
  first, including its trips not yet started ("sched."). phldetours.fyi's
  timetable files, one per route and service date, add scheduled times
  only for visits the feed gives no time (`timetableTimes` in
  `lib/timetable.js`), only on the stop panel and Near you's opened
  route, and only for a route whose timetable agrees with the feed's visits (`stop_id` at
  each `stop_sequence`) and whose trips in the feed are known. The release
  per date is phldetours.fyi's choice, named in `status.json`; a file
  from another release is refused. The contract stays at
  `schema_version` 12, so data from before the timetables has no
  `timetables` in `status.json`, and then no times are added. The
  vehicle panel reads the same files for the stops behind the vehicle,
  never for times, and only when every visit the feed lists for the trip
  sits at its `stop_sequence` there.
- **Scope:** the bus feed (buses, trolleys, trackless trolleys, the M1).
  The metro (L1, B1-B3) and the Media and Sharon Hill lines are in
  neither live feed; Regional Rail has its own feeds and isn't shown
  ([backlog.md](backlog.md)).
- **Placeholder vehicles** (`block_<n>_schedBasedVehicle`), which the
  feed gives trips not yet started, count as no vehicle.
- **Vehicles with no trip** are drawn grey, with no route.
