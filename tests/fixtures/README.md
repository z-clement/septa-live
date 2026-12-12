# Fixtures

Real snapshots saved by `node ingest/snapshot.js`, byte for byte. Each
body has a `<stamp>.meta.json` beside it with the URL, fetch time, HTTP
status, headers, size and sha256. Never edit one: save a new snapshot
instead.

| File | What it shows |
|---|---|
| `vehicle-positions/20261212T210815Z.pb` | GTFS-RT vehicle positions, Saturday afternoon: 920 vehicles, 515 with a trip, on 119 routes (buses, T1-T5 and G1 trolleys, trackless trolleys, M1). Bearing on only 323. Some short `route_id`s (`84`, `81`) happen to be valid protobuf too, so `protoc --decode_raw` shows them as nested messages. |
| `transitview/20261212T210815Z.json` | TransitView at the same moment, for comparison: `{"routes": [{"<route_id>": [vehicle, ...]}]}`, with 425 vehicles on 116 routes, and lat/lng as strings. |
