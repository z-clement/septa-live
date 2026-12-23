# The data

Curbside draws from three sources. None of them is SEPTA's or
phldetours.fyi's to vouch for here: each is read as published, and
anything missing or unreadable is shown as unknown rather than guessed.

| Source | What it gives | Read by |
|---|---|---|
| SEPTA's GTFS-realtime feeds | where each vehicle is, and its trips' upcoming stop times | the Worker, which serves trimmed JSON to the page |
| [phldetours.fyi](https://phldetours.fyi/)'s published data | routes, their lines and stops, and detours | the page, directly |
| [OpenFreeMap](https://openfreemap.org/) | the base map's vector tiles | the page, through MapLibre |

## SEPTA's live feeds

The bus feed, `septa-pa-us`, in two GTFS-realtime files (`worker/feeds.js`):

- **Vehicle positions:**
  `https://www3.septa.org/gtfsrt/septa-pa-us/Vehicle/rtVehiclePosition.pb`
- **Trip updates:**
  `https://www3.septa.org/gtfsrt/septa-pa-us/Trip/rtTripUpdates.pb`

SEPTA sends no CORS headers, so a browser can't read these directly; the
Worker fetches them, decodes them with its own GTFS-realtime decoder
(`worker/gtfsrt.js`, checked against `protoc`'s output for the same
snapshots) and serves the fields the page needs ([api.md](api.md)).

The page reads GTFS-realtime rather than SEPTA's TransitView JSON
([architecture.md](architecture.md#decisions) says why).

Despite its name, the bus feed also carries the trolleys, the trackless
trolleys and the M1. Regional Rail has feeds of its own
(`septarail-pa-us`) and isn't shown.

## phldetours.fyi's data

phldetours.fyi publishes its data under `https://phldetours.fyi/data/`
with `access-control-allow-origin: *`, so the page reads it directly. Its
contract is defined by the phldetours.fyi project
(`src/septa_detours/export/contract.py`); Curbside reads schema version
**12**.

| File | What Curbside uses |
|---|---|
| `status.json` | `generated_at`, which tells the page whether to read the rest again; `unmatched`, the detours whose route name isn't in GTFS, with SEPTA's words; and `schema_version`, read first. Any version but 12 is refused (`web/lib/status.js`): no other file is read under a schema this code wasn't written for. |
| `routes.json` | every route: `key`, `feed`, `route_id`, `short_name`, `long_name`, `mode`, `color`, `text_color`, `bounds`; and `detours.windows`, the `[start, end, hours]` of each of its detours and closed stops, with no kind or id. |
| `network.geojson` | every route's lines, for the overview. |
| `starts.geojson`, `paths.geojson` | each detour's or stop closure's start, and each detour's path, with its route's `key`, its `source_key`, dates and daily hours. Only those phldetours.fyi could place are here, and one can have two starts: a route's windows in effect less its `source_key`s here is how many aren't on the map. |
| `stops.geojson` | every stop: `stop_id`, `name`, `wheelchair`, `routes` (route keys joined with commas). 2.7 MB, so it is loaded only when a stop, place, search, Near you or a map at street scale needs it. |
| `routes/<key>.json` | one route's directions with their stops in order, its shapes as pieces with a `trip_count`, and its detours with `bypassed_stops`. |

Route keys are `<feed>-<route_id>`, such as `bus-21`. A `route_id` is
unique only within its feed, so routes are joined on the pair. The bus
feed's `route_id`s mix numbers (`124`) and names (`L1`, `T1`), and its
routes include the trolleys and metro lines: they are told apart by
`mode`, never by feed.

## How the sources join

- A vehicle's `route_id` joins `routes.json`'s bus-feed routes. Vehicles
  with no trip are drawn grey, with no route.
- A vehicle's `trip_id` joins the trip updates feed, which gives that
  trip's upcoming stops with absolute times. A vehicle's next trip is
  usually listed too, under the same `vehicle_id`.
- Every `stop_id` in the trip updates feed is a stop in
  `stops.geojson`.
- `direction_id` 0 and 1 mean a different compass direction on each
  route; the route's file names each direction and its destination.

## What the feeds hold

From the snapshots in `tests/fixtures/`: SEPTA's feeds on Saturday 12
December 2026 in the afternoon, Philadelphia time, and phldetours.fyi's
files on 13 and 14 December (its stops and route 47 below come from
these). They are listed in `tests/fixtures/README.md`. These shape
choices in the code, so they are worth checking again against newer
snapshots (`node ingest/snapshot.js`) when something looks wrong.

- **Vehicle positions:** about 920 vehicles, about 515 of them with a
  trip. A bearing is given for only about a third. Positions are fresh
  (median 3 s; a trolley in the tunnel was 6 minutes old). About 500 name
  a stop, as `STOPPED_AT` it (median 20 m away, one 5 km off) or
  `IN_TRANSIT_TO` it (median 132 m).
- **Lines the page takes to be in neither feed** (`NO_LIVE_DATA` in
  `web/lib/stop.js`): the metro (L1, B1-B3) and the Media and Sharon Hill
  trolleys (D1, D2). Their route views say "No times" rather than suggest
  nothing is running; their stop panels show the timetable's times. The
  metro has no vehicles in any snapshot, and one trip (a B2 not yet
  started). The D1 and D2 are in neither feed on Saturday 12 December
  2026, but are in both on weekdays: 12 vehicles and 19 trips with live
  times on the 16th at 5:15 pm, and 11 vehicles on the 22nd at 8:20 am
  ([backlog.md](backlog.md), "Known issues").
- **Trip updates:** about 1,350 trips, giving only upcoming stops, with
  absolute times, so arrivals need no static timetable. Times reach a
  median 24 minutes ahead, 90% within 45. Some times are older than the
  feed itself; the Worker passes them through, and the page counts them
  against the clock.
- **The trip updates join SEPTA's static timetable** (`google_bus.zip`
  in the `septadev/GTFS` releases' `gtfs_public.zip`), but only the
  release in effect on the trip's date: v202611220 (in effect 22
  November to 19 December) has every trip, with the same `route_id`,
  `direction_id`, first departure (`start_time`), and `stop_id` at every
  `stop_sequence`. v202612200, published 15 December to take effect on
  20 December, lacks 6 trips (route `M1_BUS`) and puts 163 of 29,220
  stop updates at a different `stop_id`: a release is chosen by date,
  never as the latest. Each trip's service runs on its `start_date`
  (1,136 on the 12th, 218 on the 13th); 46 trips run past 24:00. A
  weekday has about 10,200 bus-feed trips, and `stop_times.txt` is
  130 MB uncompressed. Every stop time carries an absolute time; none
  is given only as a delay.
- **A trip's times stop short of its end:** the feed gives a trip's
  stops only so far ahead, so a trip can have times at its first stops
  and none further on, where the trip after it already has one (route
  53's `974643` at Erie & Broad in one snapshot).
- **The feed looks about 45 minutes ahead of a trip's start.** Over 24
  hours of ten routes, in every part of the day it gave times for, or
  cancelled, 83 to 94% of the trips starting within 45 minutes, and 5 to
  43% of those starting in 45 to 50. The stop panel's `FEED_LEAD`
  (`web/lib/timetable.js`) rests on this.
- **Most trips without times by their start never appear.** In the same
  recording that was 121 of 1,894 trips. A real vehicle ran 29 of them,
  first listed 2 to 75 minutes after the start; the other 92 never had
  one in the feed, which can't show whether a bus ran untracked. Neither
  the route nor the hour told the 29 apart. Trips listed by their
  skipped stops alone ran more often (14 of 39) than those not listed at
  all (15 of 82), but still mostly didn't. So the stop panel leaves off
  a trip with no times this close to its start, rather than show it as
  scheduled.
- **phldetours.fyi's timetable files** (`timetable/<key>/<date>.json`)
  hold each route's trips for yesterday, today and tomorrow, with
  arrival and departure as POSIX seconds. In one rush-hour snapshot all
  13 of route 53's trips in the trip updates were in the day's file,
  each of their 380 stop updates with the same `stop_id` at its
  `stop_sequence`. A weekday file is up to 1.0 MB (route 47; 172 KB
  gzipped). SEPTA's arrival times at approximate stops (`timepoint` 0)
  are interpolated to the second.
- **Trips not yet started** carry placeholder vehicles
  (`block_<n>_schedBasedVehicle`). The page treats these as no vehicle,
  and shows their times as scheduled ("sched."), never as live.
- **Cancelled trips** list no stops and no start time (176 in one
  snapshot, which looks like a whole day's). They are left out until it
  is clear what they mean ([backlog.md](backlog.md)), except that a
  cancelled trip's timetable time isn't shown.
- **Skipped stops:** the trip updates feed marks a detour's stops
  `SKIPPED`, plus, on route 47, the corner where the detour rejoins. On a
  detoured route it lists the whole day's trips this way, hours ahead,
  by their skipped stops alone, with no times and no vehicle: such a trip
  counts as one the feed gives no times, not as one that is running.
- **The feeds lag each other:** trip updates can lag positions by up to
  two minutes, so a vehicle may already have passed its trip's first
  listed stop. A vehicle whose position names a stop starts its trip
  there.
- **phldetours.fyi's stops:** two stops' route lists omit a route that
  serves them, so a stop's routes also come from its arrivals.
  `wheelchair` is false for 454 of 13,580 stops and missing for 12.
- **A direction's stop list merges its shapes:** route 47 southbound
  lists a stop that only 1 of 377 trips serves. A shape piece's
  `trip_count` tells the usual line from a rare one.
- **A stop closure names no stop:** it gives a direction, SEPTA's
  description of the place and a point 12-26 m from the nearest stops.
  The stop panel names a closure for its route and direction within
  40 m.

## Rules the page follows

- **Nothing is guessed.** A field that is missing or can't be read
  becomes `null`, and the vehicle, stop or detour is shown as unknown or
  left off. A wrong map is worse than an incomplete one.
- **Old data isn't kept.** When a request for live data fails, the last
  answer stays for 2 minutes from when it came, its age counting on and
  its vehicles fading; then it is cleared, with a notice, since an old
  position or time reads as a current one. The Worker keeps nothing: it
  never answers with an older feed in place of a failed fetch.
- **Times are counted against the clock** every second, from the feed's
  absolute times, so a countdown is never a poll behind.
- **Philadelphia time** decides when a detour's daily hours apply,
  whatever the device's time zone.
