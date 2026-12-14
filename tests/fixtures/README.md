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
| `gtfs-realtime.proto` | The GTFS-realtime schema, unchanged, from `https://raw.githubusercontent.com/google/transit/master/gtfs-realtime/proto/gtfs-realtime.proto` (Apache 2.0; sha256 `8feff2c5…`). The decoder's field numbers come from it. |
| `transitview/20261212T210815Z.json` | TransitView at the same moment, for comparison: `{"routes": [{"<route_id>": [vehicle, ...]}]}`, with 425 vehicles on 116 routes, and lat/lng as strings. |
