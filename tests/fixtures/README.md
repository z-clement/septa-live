# Fixtures

Real snapshots saved by `node ingest/snapshot.js`, byte for byte. Each
body has a `<stamp>.meta.json` beside it with the URL, fetch time, HTTP
status, headers, size and sha256. Never edit one: save a new snapshot
instead.

Each GTFS-RT `.pb` has a `.protoc.txt` beside it: the same snapshot as
decoded by `protoc` with the official schema, which the decoder's tests
compare against. It is regenerated, never edited (swap in the file name):

    protoc --proto_path=tests/fixtures --decode=transit_realtime.FeedMessage gtfs-realtime.proto < tests/fixtures/vehicle-positions/20261212T210815Z.pb

| File | What it shows |
|---|---|
| `vehicle-positions/20261212T210815Z.pb` | GTFS-RT vehicle positions, Saturday afternoon: 920 vehicles, 515 with a trip, on 119 routes (buses, T1-T5 and G1 trolleys, trackless trolleys, M1). Bearing on only 323. Some short `route_id`s (`84`, `81`) happen to be valid protobuf too, so `protoc --decode_raw` shows them as nested messages. |
| `vehicle-positions/20261212T213011Z.pb` | Vehicle positions fetched together with `trip-updates/20261212T213011Z.pb`, so the two can be joined: 906 vehicles, 506 with a trip, on 120 routes. Bearing on only 310. The feed's header timestamp is 21:30:00Z, 10 s after the trip updates'. |
| `trip-updates/20261212T213011Z.pb` | GTFS-RT trip updates, Saturday afternoon: 1354 trips on 120 routes, 822 naming a vehicle. 176 trips are `CANCELED` (no stop-time updates), and 401 trips skip 1194 stops in all (`SKIPPED`, with no arrival or departure), on 10 routes (most on 47, 31 and 64). Stop-time updates give an absolute `time`, sometimes an `uncertainty`, and never a `delay`; 1531 of 29220 have a departure. |
| `detours-status/20261213T144844Z.json` | phldetours.fyi's `status.json`, Sunday morning: `schema_version` 12, 108 detours (103 matched, 73 placed). |
| `detours-routes/20261213T144844Z.json` | phldetours.fyi's `routes.json` from the same run: 181 routes, 168 in the bus feed (152 buses, 8 trolleys, 5 metro, 3 trackless trolleys) and 13 in the rail feed. Every route has a `color` and `text_color`. Nine `short_name`s differ from the `route_id` (`L1_OWL` is `L1 OWL`, `D1_BUS` is `D1 Bus`). Every vehicle with a trip in both vehicle positions snapshots joins to it. |
| `detours-status/20261214T034112Z.json` | `status.json` from the run that saved `detours-starts` and `detours-paths` (Sunday night, Philadelphia time); built 03:31:17Z, `schema_version` 12. |
| `detours-routes/20261214T034112Z.json` | `routes.json` from the same run; it differs from the earlier one only in the routes' detour counts. |
| `detours-starts/20261214T034112Z.geojson` | phldetours.fyi's `starts.geojson` from the same run: 73 Points, 52 detours and 21 stop closures. 19 have daily hours, four of them overnight (route 73's `19:00`-`06:00`, route 56's `08:00`-`00:00`). Within 30 m of each other they make 56 places: six closures of four routes at lon -75.14893, lat 39.95056, and six of three routes at lon -75.19646, lat 39.93924. A `source_key` isn't unique: route 108's one notice has two starts. |
| `detours-paths/20261214T034112Z.geojson` | phldetours.fyi's `paths.geojson` from the same run: 36 LineStrings with the starts' properties. 17 detours in `detours-starts` have no path; route 108's notice has two; one route 65 path has no start with its `source_key`. |
| `detours-route-bus-47/20261214T041848Z.json` | phldetours.fyi's `routes/bus-47.json`, 38 minutes after `detours-routes/20261214T034112Z.json`, whose route entries it matches (the run's `routes.json` differed only in detour counts, so it wasn't kept). Southbound (`direction_id` 0) to Whitman Plaza, 102 stops; Northbound to 5th-Godfrey, 99. Three shape pieces: `317544` southbound with 376 trips, `317546` southbound with 1 trip (a 6-point piece where it leaves the main line), `317550` northbound with 369. One southbound detour bypassing 3 stops. |
| `detours-route-bus-G1/20261214T041848Z.json` | `routes/bus-G1.json` from the same run: Westbound (0) to 63rd-Girard, 62 stops; Eastbound to Richmond-Westmoreland, 59; one shape piece per direction (134 and 139 trips); no detours. Its `routes.json` colour is yellow with near-black text. |
| `detours-route-bus-D1_BUS/20261214T041848Z.json` | `routes/bus-D1_BUS.json` from the same run: a shuttle (`has_shapes` false) whose two directions name a destination but list no stops, with no shapes and no detours. |
| `detours-status/20261214T143904Z.json` | `status.json` from the run that saved `detours-stops` and the Erie & Broad routes (Monday morning, Philadelphia time); built 14:31:19Z, `schema_version` 12. |
| `detours-routes/20261214T143904Z.json` | `routes.json` from the same run; it differs from the earlier ones only in the routes' detour counts. |
| `detours-starts/20261214T143904Z.geojson` | `starts.geojson` from the same run: 76 Points, 56 detours and 20 stop closures. A route 16 closure sits at Erie & Broad (lon -75.15127, lat 40.00926). |
| `detours-paths/20261214T143904Z.geojson` | `paths.geojson` from the same run: 35 LineStrings. |
| `detours-stops/20261214T143904Z.geojson` | phldetours.fyi's `stops.geojson` from the same run: 13,580 Points, 13,424 in the bus feed and 156 in the rail feed; every one lists its routes. `wheelchair` is false for 454 and missing for 12. Every `stop_id` in `trip-updates/20261212T213011Z.pb` is a bus stop here. Erie Av & Broad St (`21260`) lists `bus-53,bus-56`; the B1's Erie station (`140`) lists `bus-B1,bus-B2,bus-B3`. |
| `detours-route-bus-23/20261214T143904Z.json` | `routes/bus-23.json` from the same run: Southbound (0) to 11th-Market, 106 stops, which lists Germantown Av & Erie Av (`31613`); Northbound to Chestnut Hill, 100. Three detours, two southbound and one northbound. |
| `detours-route-bus-53/20261214T143904Z.json` | `routes/bus-53.json` from the same run: Westbound (0) to Carpenter Station, 75 stops; Eastbound to Richmond-Westmoreland, 74; no detours. |
| `detours-route-bus-56/20261214T143904Z.json` | `routes/bus-56.json` from the same run: Westbound (0) to 23rd-Venango & Bakers Centre, 80 stops; Eastbound to Torresdale-Cottman, 85; two detours on Torresdale Av, one each way. |
| `detours-route-bus-16/20261214T151158Z.json` | `routes/bus-16.json` from a later run: Southbound (0) to City Hall, 79 stops; Northbound to Cheltenham-Ogontz, 82. Two stop closures and no detours: northbound at "Broad & Erie" (lon -75.15127, lat 40.00926, 21 m from the northbound Broad St & Erie Av, `30285`, and 12 m from the southbound one, `29964`), in effect through 2027-04-30; southbound at "Broad & West Moreland", with no `start_point`. |
| `detours-route-bus-B1/20261214T143904Z.json`, `detours-route-bus-B2/…`, `detours-route-bus-B3/…` | The metro lines' `routes/<key>.json` from the same run. Each lists the Erie station (`140`) in its southbound direction (0) only: 22, 9 and 8 stops southbound. No detours. |
| `detours-status/20261216T221628Z.json` | `status.json` from the run that saved the timetables below (Wednesday 5:16 pm, Philadelphia time): `schema_version` 12, and `timetables` for 2026-12-15, -16 and -17, all from `v202611220`. |
| `detours-timetable-bus-L1/20261216T221628Z.json` | phldetours.fyi's `timetable/bus-L1/2026-12-16.json`, saved with `node ingest/snapshot.js timetables` together with the status above and the two live feeds below: 332 trips, 166 each way, from 4:36 am to 12:56 am the next day. The trip updates have no L1 trips. |
| `detours-timetable-bus-53/20261216T221628Z.json` | `timetable/bus-53/2026-12-16.json` from the same run: 91 trips (46 westbound, 45 eastbound), from 4:49 am to 2:14 am the next day. All 13 of the trip updates' route 53 trips are in it (one `CANCELED`), and each of their 380 stop-time updates has the timetable's `stop_id` at its `stop_sequence`. At Erie & Broad (`21260`), eastbound trip `974643` is scheduled at 6:05 pm and missing from the feed, though the feed has the 6:25 trip after it (`974644`, a placeholder). |
| `vehicle-positions/20261216T221628Z.pb` | Vehicle positions from the same run: 1136 vehicles, 839 with a trip, on 127 routes. Bearing on only 494. |
| `trip-updates/20261216T221628Z.pb` | Trip updates from the same run, Wednesday rush hour: 2708 trips on 128 routes, 138 `CANCELED`. At Erie & Broad (`21260`): eight visits, five eastbound 56 and three eastbound 53, the last at 6:26 pm. |
| `gtfs-realtime.proto` | The GTFS-realtime schema, unchanged, from `https://raw.githubusercontent.com/google/transit/master/gtfs-realtime/proto/gtfs-realtime.proto` (Apache 2.0; sha256 `8feff2c5…`). The decoder's field numbers come from it. |
| `transitview/20261212T210815Z.json` | TransitView at the same moment, for comparison: `{"routes": [{"<route_id>": [vehicle, ...]}]}`, with 425 vehicles on 116 routes, and lat/lng as strings. |
