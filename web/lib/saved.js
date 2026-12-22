// The stops and routes the rider has saved, as the browser stores them
// (docs/design.md, "Saved stops and routes").

/** The `localStorage` key they are stored under. */
export const SAVED_KEY = "saved";

const named = (name) => (typeof name === "string" && name !== "" ? name : null);

/** A stored list's entries that have an id, each id once. */
function entries(value) {
  const byId = new Map();
  for (const entry of Array.isArray(value) ? value : []) {
    const id = named(entry?.id);
    if (id !== null && !byId.has(id)) byId.set(id, { id, name: named(entry.name) });
  }
  return [...byId.values()];
}

/**
 * What the stored text holds: `{stops, routes}`, each a list of `{id,
 * name}` in the order saved. `id` is a `stop_id` or a route key; `name`,
 * a stop's name or a route's label when it was saved (or null), is for
 * when SEPTA's data doesn't give one: not loaded yet, or no longer there.
 * Nothing stored, or text that can't be read, holds none.
 */
export function savedFrom(text) {
  let stored = null;
  try {
    stored = JSON.parse(text);
  } catch {
    // Not this page's text, so there is nothing in it to keep.
  }
  return { stops: entries(stored?.stops), routes: entries(stored?.routes) };
}

/** The text to store for savedFrom()'s `{stops, routes}`. */
export const savedText = ({ stops, routes }) => JSON.stringify({ stops, routes });

/**
 * Whether `id` is in savedFrom()'s `saved`; null when that is null, since nothing can be saved then.
 *
 * @param kind "stops" or "routes".
 */
export const isSaved = (saved, kind, id) => (saved === null ? null : saved[kind].some((entry) => entry.id === id));

/**
 * `saved` with an entry added after the others of its kind, or taken out if its id is there.
 *
 * @param kind "stops" or "routes".
 */
export function withToggled(saved, kind, { id, name }) {
  return { ...saved, [kind]: isSaved(saved, kind, id) ? saved[kind].filter((entry) => entry.id !== id) : [...saved[kind], { id, name }] };
}
