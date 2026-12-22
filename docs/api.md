# The Worker's API

The Worker (`worker/`) turns SEPTA's GTFS-realtime bus feeds into small
JSON bodies a browser can read. The deployed instance is
`https://septa-live.zclement.workers.dev`; [operating.md](operating.md)
covers deploying your own.

## Conventions

- Every endpoint is `GET` (or `HEAD`) and answers JSON with
  `access-control-allow-origin: *`.
- Every body built from a feed has `feed_timestamp`: the feed header's
  time, in POSIX seconds, or null when the feed leaves it out.
- Times (`arrival`, `departure`, `timestamp`) are POSIX seconds. Any field
  the feed leaves out is `null`, except `schedule_relationship`, which
  takes the spec's default `"SCHEDULED"`; a client must handle `null` in
  every other field.
- A response built from a feed may be cached for 5 s
  (`cache-control: public, max-age=5`), a trip's 404 included. Every
  other error is never cached (`no-store`).
- The Worker never answers with older data in place of a failed fetch.

| Status | When |
|---|---|
| 200 | The body was built from the feed. |
| 400 | The request is malformed: a missing or empty `stops`, an empty id in `stops` or `routes` (`stops=1,,2`), too many of either, an id in a path that isn't valid percent-encoding. |
| 404 | No such path, or `/bus/trips/<trip_id>` names a trip the feed has no update for. |
| 405 | A method other than `GET` or `HEAD` (with `allow: GET, HEAD`). |
| 502 | SEPTA didn't serve the feed, or it didn't decode. |
| 500 | Anything else. |

An error's body is `{error}` (with `feed_timestamp` for a trip's 404).

## Endpoints

### `GET /bus/vehicles`

Every vehicle in the vehicle positions feed.

```json
{
  "feed_timestamp": 1797096600,
  "vehicles": [
    {
      "route_id": "47", "trip_id": "1234567", "direction_id": 0,
      "lon": -75.1501, "lat": 39.9612, "bearing": 180, "timestamp": 1797096597,
      "stop_id": "21260", "current_status": "STOPPED_AT", "vehicle_id": "3237"
    }
  ]
}
```

- A vehicle with no trip has null `route_id`, `trip_id` and
  `direction_id`.
- `current_status` is `INCOMING_AT`, `STOPPED_AT` or `IN_TRANSIT_TO`, and
  is about `stop_id`.
- `bearing` is often null.

### `GET /bus/arrivals?stops=<stop_id>,<stop_id>[&routes=<route_id>,<route_id>]`

Each visit of a trip to one of the named stops (at most 20; repeats are
dropped), soonest first; and, when `routes` is given, those routes'
trips.

```json
{
  "feed_timestamp": 1797096590,
  "arrivals": [
    {
      "stop_id": "21260", "arrival": 1797096780, "departure": null,
      "status": "SCHEDULED", "route_id": "53", "direction_id": 1,
      "trip_id": "1234567", "trip_status": "SCHEDULED",
      "vehicle_id": "8571", "stop_sequence": 41
    }
  ]
}
```

- `status` is the stop's `schedule_relationship` (`SCHEDULED`, `SKIPPED`,
  `NO_DATA`, `UNSCHEDULED`); `trip_status` is the trip's (`SCHEDULED`,
  `ADDED`, `UNSCHEDULED`, `CANCELED`, `REPLACEMENT`, `DUPLICATED`,
  `DELETED`, `NEW`). A value the spec doesn't define is null.
- A trip that loops back visits a stop twice, as two entries.
- Sorted by `arrival`, else `departure`. Visits with neither (such as
  skipped stops) come last, in the feed's order.
- `vehicle_id` may name a placeholder (`block_<n>_schedBasedVehicle`) for
  a trip not yet started.

With `routes` (at most 40; repeats are dropped) the body also has
`trips`: every trip update of those routes in the feed's order, whether
or not it visits the stops, without its own stops but with how far along
it the feed gives times. A route with none adds none. `routes` left out
leaves `trips` out.

```json
{
  "feed_timestamp": 1797096590,
  "arrivals": [],
  "trips": [
    {
      "route_id": "53", "trip_id": "1234567", "schedule_relationship": "SCHEDULED",
      "vehicle_id": "8571", "last_time": 1797098430, "last_stop_sequence": 58
    }
  ]
}
```

- `last_time` is the latest time the feed gives at one of the trip's
  stops, and null when it gives none: a cancelled trip, or one listed
  only by the stops it skips.
- `last_stop_sequence` is the furthest stop with a time. It is null when
  `last_time` is, or when a stop with a time has no `stop_sequence`.

### `GET /bus/trips/<trip_id>`

One trip's upcoming stops; 404 when the feed has no update for it.

```json
{
  "feed_timestamp": 1797096590,
  "trip": {
    "route_id": "47", "trip_id": "1234567", "direction_id": 0,
    "schedule_relationship": "SCHEDULED", "vehicle_id": "3237", "timestamp": 1797096580,
    "stops": [
      { "stop_sequence": 12, "stop_id": "21260", "arrival": 1797096780, "departure": null, "schedule_relationship": "SCHEDULED" }
    ]
  }
}
```

`stops` lists only the stops still ahead, in the feed's order. A time
the feed gives only as a delay is null, since turning it into a time
needs the schedule. A cancelled trip lists no stops.

### `GET /bus/routes/<route_id>`

`{feed_timestamp, trips}`: every trip update of the route, each shaped as
`/bus/trips` gives it, in the feed's order. Empty when the feed has
none: the feed can't tell a route that isn't running from one that
doesn't exist.

### `GET /bus/vehicles/<vehicle_id>/trips`

`{feed_timestamp, trips}`: every trip update naming the vehicle, on any
route (its trip now and usually its next), each shaped as `/bus/trips`
gives it, in the feed's order. Empty when there are none.

## Caching and fetching

- Each Worker instance fetches a feed at most every 15 s (`TTL_MS` in
  `worker/feeds.js`), and requests arriving meanwhile share that fetch.
  A failed fetch is remembered for 5 s, so a struggling upstream isn't
  hammered.
- A fetch from SEPTA times out after 8 s.
- The shared fetch is handed to `ctx.waitUntil`, so it finishes even if
  the request that started it goes away.
