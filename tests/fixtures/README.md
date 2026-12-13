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
| `gtfs-realtime.proto` | The GTFS-realtime schema, unchanged, from `https://raw.githubusercontent.com/google/transit/master/gtfs-realtime/proto/gtfs-realtime.proto` (Apache 2.0; sha256 `8feff2c5…`). The decoder's field numbers come from it. |
| `transitview/20261212T210815Z.json` | TransitView at the same moment, for comparison: `{"routes": [{"<route_id>": [vehicle, ...]}]}`, with 425 vehicles on 116 routes, and lat/lng as strings. |
