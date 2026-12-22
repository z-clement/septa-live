# Curbside

**Live SEPTA buses and trolleys on a map, with arrival times at your
stop, drawn over the detours [phldetours.fyi](https://phldetours.fyi/)
publishes.**

Open it at **<https://live.phldetours.fyi/>**, on a phone or a desktop.
It installs to a phone's home screen as an app.

![Curbside on a wide screen: the stop at Erie Av & Broad St, with each route's next times, beside a map of its routes](docs/screenshot.png)

Curbside is not made by or affiliated with SEPTA. The repository is
`septa-live`, the project's working name.

## What it does

- **Near you:** with your location, the routes that stop near you, each
  direction with its nearest stop and next times.
- **Every vehicle in the bus feed**, live: buses, the T and G1 trolleys,
  trackless trolleys and the M1, each a capsule in its route's colour,
  pointing the way it is heading when the feed says.
- **A route's view:** its lines, its directions' stops in order with each
  stop's next time, its vehicles placed between the stops, and the
  detours in effect.
- **A stop:** every route and direction serving it, with live times,
  scheduled times where the live feed gives none (the metro's too), and
  any detour or closure that affects it.
- **A vehicle:** follow it on the map, with its trip's stops still ahead
  and the times it will reach them.
- **Saved stops and routes** first, kept on your device: each saved
  stop with its next times as the page opens.
- **Search** by route number or name, or by street.
- **Detours and stop closures** in effect now, from phldetours.fyi: on
  the map, where a tap on one says what is happening there, and in a list
  by route, both with SEPTA's own words.

It is deliberately small: no trip planning, no alerts, no full
timetables. Times come from SEPTA's live feed; past its reach a stop
shows the next few scheduled times, from the timetable phldetours.fyi
publishes, always marked as scheduled. Anything the data doesn't say is
shown as unknown rather than guessed.

## Privacy

Curbside has no accounts, cookies or analytics. The only thing it keeps
between visits is what you save.

- **Your saved stops and routes** are kept only on your device, in this
  browser. The list is sent nowhere, but the page asks the Worker for the
  next times at the saved stops it shows, each time you open it and while
  it is open. To remove one, tap its star again; to remove them all,
  clear this site's data in the browser's settings.
- **Your location,** when you allow it, stays in your browser. The stops
  near you are worked out there, and the location itself is sent
  nowhere.
- **The page's requests still say roughly where you are:** it asks the
  Worker, on Cloudflare, for times at the stops near you or saved, and
  OpenFreeMap for the map's tiles around you. Each request, like any on
  the web, carries your IP address. GitHub Pages serves the page, and
  phldetours.fyi its routes and stops. SEPTA sees none of these: the
  Worker fetches its feeds, not your browser.
- **A link copied from the page holds the map's view** (`#zoom/lat/lon`
  at its end). After Near you, that view is centred near where you are.

## How it works

```
SEPTA GTFS-realtime ──► Worker (Cloudflare) ──► JSON ─┐
                                                      ├──► the page (MapLibre GL JS, in the browser)
phldetours.fyi/data ──────────────────────────────────┘
```

- **The Worker** (`worker/`) fetches SEPTA's vehicle positions and trip
  updates, decodes them with its own GTFS-realtime decoder, and serves
  small JSON bodies with CORS, which SEPTA's feeds don't send.
- **The page** (`web/`) is static HTML, CSS and plain ES modules, with
  no build step and no runtime dependencies beyond the vendored MapLibre
  GL JS. It reads routes, stops and detours from phldetours.fyi directly,
  and polls the Worker every 15 seconds.

[docs/architecture.md](docs/architecture.md) goes further.

## Running it locally

You need Node.js 22 or later for the tests, and any static file server
for the page; there is nothing to install.

    npm run serve    # serves web/ at http://localhost:8765/ (with Python 3)
    npm test         # runs every test that needs no browser

A local page uses the deployed Worker and phldetours.fyi's live data.

## Documentation

| Document | What it covers |
|---|---|
| [docs/architecture.md](docs/architecture.md) | the parts and how they fit: the Worker, the page's modules, its state and how it draws |
| [docs/development.md](docs/development.md) | running, testing and checking the page; where code goes; conventions |
| [docs/data.md](docs/data.md) | the data sources, how they join, and what they hold |
| [docs/api.md](docs/api.md) | the Worker's endpoints |
| [docs/operating.md](docs/operating.md) | deploying the Worker and the page, and running your own copy |
| [docs/design.md](docs/design.md) | the design guidelines |
| [docs/backlog.md](docs/backlog.md) | open work and ideas |
| [CONTRIBUTING.md](CONTRIBUTING.md) | how to report a problem or propose a change |

## Credits

- Live vehicle and trip data: SEPTA's GTFS-realtime feeds.
- Routes, stops and detours: [phldetours.fyi](https://phldetours.fyi/).
- Base map tiles: [OpenFreeMap](https://openfreemap.org/), from
  [OpenMapTiles](https://openmaptiles.org/) and
  [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
- Map rendering: [MapLibre GL JS](https://maplibre.org/) (BSD-3-Clause).
- Type: [Barlow](https://github.com/jpt/barlow) (SIL Open Font
  License 1.1).

## Licence

[MIT](LICENSE). The vendored files in `web/vendor/` and the glyphs in
`web/glyphs/` keep their own licences, given beside them.
