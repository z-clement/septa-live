# Developing Curbside

## What you need

- **Node.js 22 or later**, for the tests and the Worker's bundle; CI runs
  Node.js 26. The project has no npm dependencies: there is nothing to
  install.
- **Any static file server** for the page. The examples use Python's.
- **A browser.** The page targets current Chrome, Firefox and Safari,
  on phones and desktops.

## Running the page

The page is `web/`, served as static files, with no build step:

    npm run serve        # python3 -m http.server 8765 -d web

then open <http://localhost:8765/>. A local page reads the deployed
Worker and phldetours.fyi's live data, so it shows the network as it is
now.

`http.server` sends no `Cache-Control`, so after a change a browser may
keep an old copy of one module beside a new copy of another, and fail in
ways the code can't (a MapLibre validation error, say). Reload with the
cache bypassed (Ctrl+Shift+R), or tick DevTools' "Disable cache", before
debugging.

### The address

Everything open is in the address, so any state can be opened, reloaded
or shared:

| Part | Holds | Example |
|---|---|---|
| `?route=` | the route on view, by key | `?route=bus-47` |
| `&dir=` | its direction on view (`direction_id`) | `?route=bus-47&dir=0` |
| `?stop=` | the open stop's `stop_id` | `?stop=21260` |
| `?vehicle=` | the followed vehicle's `vehicle_id` | `?stop=21260&vehicle=3237` |
| `?place=` | a place's `stop_id`s, from search | `?place=21260,30285` |
| `?detours=now` | the list of detours in effect, which stays in the address under what is opened from it | `?detours=now&route=bus-47` |
| `?detour=` | the open detour's or closed stop's mark, by `source_key` (`.2` after it for a detour's second mark), beside what is open under it | `?route=bus-47&detour=fc49fb2c86c67bb5` |
| `#zoom/lat/lon` | the map's view (MapLibre's zooms, 512 px tiles) | `#15.2/39.9526/-75.1652` |

Each change is a history entry (`history.pushState`), so Back closes what
was opened last.

## Testing

    npm test             # node --test

The tests cover everything that can be tested without a browser: the
Worker (`tests/worker/`), the snapshot tool (`tests/ingest/`) and the
page's pure modules (`tests/web/`, for `web/lib/`). No test touches the
network.

- **Fixtures** in `tests/fixtures/` are real snapshots of SEPTA's feeds
  and phldetours.fyi's files, saved byte for byte with their headers and
  hashes. `tests/fixtures/README.md` says what each one shows. Never edit
  one; save a new snapshot instead.
- **Compare whole outputs**, not a field or two, and use realistic
  Philadelphia coordinates (lon about -75, lat about 40) with unequal
  counts, so a swapped pair shows.
- **Time logic** is tested with `process.env.TZ = "Asia/Tokyo"`, so a
  missing `timeZone: "America/New_York"` fails even on a machine in
  Philadelphia.
- **Check that a new test can fail:** break the code it covers, see the
  test fail, and put the code back.

### The browser test

    npm run test:browser     # node tests/browser/smoke.mjs

It opens the page in headless Firefox (`firefox` on the PATH, or the one
the `FIREFOX` environment variable names) over the fixtures, and fails
when a view doesn't show what it should, when the page logs an error or
leaves one uncaught, or when it asks for anything the test doesn't serve.
Nothing reaches the network. The map is a stand-in that draws nothing
(`tests/browser/map.mjs`), so the map itself is still checked by eye;
`page.tapMap(position)` taps it, and finds the marks the page gave it.

Each case is one of `CASES` in `tests/browser/smoke.mjs`. The page's
clock stands at the moment the live fixtures were saved until a case
calls `page.advance(ms)`, which runs the page's timers as they come due;
`page.setHidden(hidden)` hides its tab or shows it again.
`server.fail(path)` and `server.answer(path, body)` change what a path
gives, and `page.allowErrors(pattern)` accepts the errors that follow;
`server.hold(path)` keeps its answer back, for files that arrive in
another order. The page's clock waits for every answer, so a request that
never gets one is `page.hang(...paths)`'s, called once the page is open.

### Saving new fixtures

    node ingest/snapshot.js           # SEPTA's two feeds
    node ingest/snapshot.js detours   # phldetours.fyi's files, and the route files the tests use

Each body is saved under `tests/fixtures/<source>/<stamp>.<ext>` with a
`.meta.json` beside it; the sets are `SOURCE_SETS` in
`ingest/snapshot.js`. A run saves every file of its set: keep only those
a test needs, add a line to `tests/fixtures/README.md` saying what each
kept snapshot shows, and never commit the rest.

Node's `fetch` ignores `HTTPS_PROXY`, so behind a proxy run the snapshot
tool where it can reach the network directly. For a GTFS-realtime
snapshot, the decoded copy the decoder's tests compare against is made
with `protoc` (the command is in `tests/fixtures/README.md`).

## Checking the page by eye

The map and the panels can't be tested with `node --test`. After a
change to `web/app/`, `web/ui/` or `web/css/`, look at the states it
touches, in light and dark (the device's setting), in a phone-sized
window (390 px wide) and a wide one (1280 px), with DevTools' console
open for errors:

- the overview, zoomed out and at street scale, where vehicles show
  (`#15/39.9526/-75.1652`);
- a route (`?route=bus-47`), a direction (`&dir=0`) and a detour on it,
  zoomed in;
- a stop panel (`?stop=21260`), and one with a stop closure
  (`?stop=30285`);
- a vehicle panel, opened from a time with a dot; pan the map to stop
  following, and resume with the follow button;
- Near you: allow the location (DevTools' **Sensors** panel can fake
  one, such as 40.0093, -75.1513 at Erie & Broad), open a route, then
  its stop;
- Detours now (`?detours=now`): unfold a route and one of its detours,
  open the route by its badge, and close it again;
- a detour's place: tap a diamond and a striped square, zoomed out and at
  street scale, and over an open route and stop;
- search: a route number, a street name, a place with several stops;
- the keyboard: `/` focuses search, Esc closes what is on top;
- on a phone, or with touch emulation: drag the sheet to its peek and to
  nearly full;
- the tablet layout (600-1023 px wide), and with reduced motion on.

## Where code goes

[architecture.md](architecture.md) describes the parts. In short:

- `worker/`: the Worker. Pure modules (`gtfsrt.js`, `api.js`,
  `feeds.js`) with `index.js` at the edge.
- `web/lib/`: the page's pure logic. Tested.
- `web/app/`: the page's state and behaviour: loading data, the map,
  the address, and what each feature shows when.
- `web/ui/`: building the DOM from a view object, and painting the
  map's images.
- `web/css/`: the stylesheets, one per area, linked in order from
  `index.html`.

A new feature usually adds a function to `web/lib/` (with tests), a
renderer to `web/ui/`, and the wiring in `web/app/`.

### Conventions

- Small, pure functions, with clear names over comments.
- A doc comment gives a one-line summary, then only what a caller
  needs: arguments that aren't obvious, the return shape, what is
  thrown, and edge cases that change behaviour.
- Comments say why, in the present tense. No history, dates or plan
  references in code.
- GeoJSON is `[lon, lat]`; GTFS columns are lat, lon.
- Route keys are `<feed>-<route_id>`; join on the pair, never on
  `route_id` alone. Filter by `mode`, never by feed.

## Third-party files

- **MapLibre GL JS and the Barlow fonts** are vendored in `web/vendor/`.
  Its README gives each file's source, integrity and sha256; replace a
  version's folder whole to upgrade.
- **The map's glyphs** in `web/glyphs/` are built from Barlow with
  fontnik; its README says how to rebuild them.
- **The workflows' actions** are named by major version. Dependabot
  (`.github/dependabot.yml`) opens one pull request a month when any has
  a newer one. A pull request runs only the tests, so the Pages actions
  are first tried by the deploy after it is merged.

## The Worker

`npm run bundle` writes `dist/worker.js` (gitignored), the Worker in one
file. Deploying it is in [operating.md](operating.md); its endpoints are
in [api.md](api.md). There is no local Worker server: the Worker's logic
is tested through `handle()` and `buildBody()` with the fixtures, and a
local page uses the deployed Worker.
