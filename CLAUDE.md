# septa-live

Curbside: live SEPTA vehicle positions drawn over the detours that
https://phldetours.fyi/ publishes. `README.md` covers what it does;
`docs/` holds the rest: `architecture.md` (the parts and where code
goes), `development.md`, `operating.md`, `data.md`, `api.md`,
`design.md` (the design guidelines) and `backlog.md` (the next steps and
open questions). `CONTRIBUTING.md` holds the conventions for any
contributor; this file adds how Claude works here.

septa-detours (the detours site's repository, if checked out beside this
one) is a reference only: never edit it or import from it. septa-live
reads phldetours.fyi's published data over HTTP, like any other client.

The page's code is in layers: pure logic in `web/lib/` (tested), state
and behaviour in `web/app/`, the DOM in `web/ui/`, styles in `web/css/`,
and `web/main.js` starting it all.

## Working rules

- **Small, reviewable steps, briefly reported.** Before writing, say in
  a line or two what you'll change; ask first about any decision that is
  the user's. After each commit, a short note (what changed, any edge
  case or choice worth review), then stop. When told to continue, make
  several tested commits, then one short summary.
- **Spend tokens on the work, not on reading:** `docs/design.md` is
  long, so grep for the section needed rather than reading it whole.
- **Commits**: Claude may commit each tested step; never push. Check
  `git log` first (the user sometimes commits first). One focused change
  per commit, subject `area: summary` with a lowercase area (`worker`,
  `web`, `ingest`, `tests`, `docs`, `deps`, `repo`).
- **Before every commit**: the tests pass (`node --test`), and for a
  change to `web/` or `worker/` the browser test too
  (`npm run test:browser`): a push to `main` deploys only when both pass.
- **Stay in scope.** Say so before changing anything outside the item at
  hand. Ask before adding a dependency.
- **Review the user's code** when they share it: bugs, edge cases and
  design problems, and why.
- **Never guess.** A field that is missing or can't be interpreted becomes
  `null`, and the vehicle or detour is shown as unknown or left off, never
  placed on a guess. A wrong map is worse than an incomplete one.
- **Real fixtures drive tests** (`tests/fixtures/`). Never edit a fixture
  to make a test pass.

## Writing code and docs

- **No history in code**: no dates, "decided", "my call" or plan step
  numbers. State a reason that isn't obvious in the present tense.
- **Doc comments**: a one-line summary, then only what a caller needs:
  arguments that aren't self-explanatory, the return shape, thrown
  errors, and edge cases that change behaviour. No tutorials, real-data
  counts or open questions (those go in `docs/backlog.md`). Keep a short reason
  when a choice looks wrong without it.
- **Comments** say why, not what. Remove duplication instead of
  commenting on it.
- **Code**: small, pure functions where possible (decoding, joining
  vehicles to routes), so they're easy to test against fixtures; clear
  names over comments. Network access and the DOM stay at the edges.
- **Design**: septa-live has its own look. Never copy another app's
  (Transit's especially) icons, colours, layouts, real-time indicators or
  wording; follow `docs/design.md`.
- **Docs**: a neutral voice, present tense. One home for each fact:
  open work in `docs/backlog.md`, history in `git log`.

## Data notes

- phldetours.fyi's data lives under `https://phldetours.fyi/data/`; its
  contract is defined in septa-detours'
  `src/septa_detours/export/contract.py`. Read `status.json` first and
  treat a `schema_version` other than the one this project expects as an
  error, not something to work around.
- Route keys are `<feed>-<route_id>` (`bus-21`). IDs are only unique
  within a feed, so join on `(feed, route_id)`.
- The "bus" feed also holds trolleys, metro (L1, B1) and trackless
  trolleys: filter by mode, not by feed. Bus `route_id`s mix `124` and
  `L1`.
- GeoJSON coordinates are `[lon, lat]`; GTFS columns are lat, lon.
- `direction_id` 0 means a different compass direction per route.
- Never commit raw downloads beyond the small snapshots kept as fixtures.

## Testing habits

- Pure modules are tested with `node --test`; no test touches the network.
- Compare whole outputs. Use realistic Philadelphia coordinates (lon
  ~ -75, lat ~ 40) and unequal counts, so swaps show.
- Mutation-check new logic: break the code, see a test fail.
- JS tests of time logic set `process.env.TZ = "Asia/Tokyo"`, so a
  missing `timeZone` fails even on a machine in New York time.
- The drawn map can't be tested with `node --test`: check it by eye.
- `tools/` is gitignored (local helper scripts, not in a clone).
