# Contributing

Thanks for looking. Curbside is a small project with a few firm rules;
reading this first will save a round trip.

## Before you start

- **Bugs:** open an issue with what you saw, what you expected, the
  page's address (it holds the route, stop or vehicle open and the map's
  view), and the device and browser. A screenshot helps.
- **Features and design changes:** open an issue to discuss it first.
  Curbside has its own look and a deliberately short feature list
  ([docs/design.md](docs/design.md)); not every good idea fits.
- **Data problems:** a wrong detour or route line usually comes from
  [phldetours.fyi](https://phldetours.fyi/) or SEPTA's feeds rather than
  from this code. [docs/data.md](docs/data.md) says what comes from where.

## Making a change

1. Read [docs/development.md](docs/development.md): running the page,
   the tests and the checks by eye.
2. Keep each change small and focused: one change per commit, with a
   subject of the form `area: summary` (`web`, `worker`, `ingest`,
   `tests`, `docs`, `deps`, `repo`), such as
   `web: the stop panel names a closure within 40 m`.
3. `npm test` passes before every commit, and `npm run test:browser`
   before one that changes `web/` or `worker/`. A pull request runs both
   (`.github/workflows/tests.yml`), and `main` deploys only when both
   pass.
4. A change to the page is checked by eye, in light and dark, on a
   phone-sized window and a wide one; say in the pull request what you
   looked at.

## The rules that matter most

- **Never guess.** A field that is missing or can't be read becomes
  `null`, and what depends on it is shown as unknown or left off. A wrong
  map is worse than an incomplete one.
- **No build step and no runtime dependencies.** The page is plain ES
  modules served as they are; third-party files are vendored under
  `web/vendor/` with their sources and hashes. Ask before adding a
  dependency, even a development one.
- **Logic is pure and tested.** Decoding, joining and working out what
  to show live in `web/lib/` and `worker/` as small pure functions,
  tested against real snapshots in `tests/fixtures/`. Network access, the
  DOM and the map stay at the edges (`web/app/`, `web/ui/`).
- **Real fixtures only.** Fixtures are saved by `ingest/snapshot.js` and
  never edited, not even to make a test pass.
- **Its own design.** Never copy another transit app's icons, colours,
  layouts, real-time indicators or wording. Follow
  [docs/design.md](docs/design.md).
- **Comments say why**, in the present tense, with no history ("changed
  from", "used to"); history belongs in `git log`.

## Licence

By contributing you agree that your contribution is licensed under the
project's [MIT licence](LICENSE).
