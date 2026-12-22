// Where the page's data comes from, and how often it is asked for again.

/** phldetours.fyi's published data: routes, lines, stops and detours (docs/data.md). */
export const DETOURS_DATA = "https://phldetours.fyi/data";
/** The Worker serving SEPTA's live feeds as JSON (docs/api.md). */
export const WORKER = "https://septa-live.zclement.workers.dev";
/** How often the vehicles and the open panels' live times are fetched again. */
export const POLL_MS = 15000;
/** How often detours are checked against the clock: their daily hours are in whole minutes. */
export const DETOUR_CHECK_MS = 60000;
/** How often phldetours.fyi is asked whether it has published again, which it does every 15 minutes. */
export const PUBLISHED_CHECK_MS = 15 * 60 * 1000;
/** The first view without the rider's location: the city's core. */
export const HOME = { center: [-75.16, 39.966], zoom: 11 };
