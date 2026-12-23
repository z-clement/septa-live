// The page's title, by which a tab, the browser's history and a bookmark
// tell its views apart (docs/design.md, "Words").

/** The views that name the page, each before those it can lie over. */
const VIEWS = ["detour", "vehicle", "stop", "place", "route", "detours"];

/** Each open view's name. */
const names = new Map();

/**
 * Take a view's name into the title, which gives the topmost open view's.
 *
 * @param view one of VIEWS.
 * @param name what it shows, or null when it is closed or its name isn't known.
 */
export function nameView(view, name) {
  names.set(view, name);
  const top = VIEWS.map((v) => names.get(v) ?? null).find((n) => n !== null);
  const title = top === undefined ? "Curbside" : `${top} · Curbside`;
  if (document.title !== title) document.title = title;
}
