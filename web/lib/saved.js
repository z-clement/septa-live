// The stops and routes the rider has saved, as the browser stores them
// (docs/design.md, "Saved stops and routes").

/** The `localStorage` key they are stored under. */
export const SAVED_KEY = "saved";

const ids = (value) => (Array.isArray(value) ? [...new Set(value.filter((id) => typeof id === "string" && id !== ""))] : []);

/**
 * What the stored text holds: `{stops, routes}`, the `stop_id`s and the
 * route keys, each in the order saved. Nothing stored, or text that can't
 * be read, holds none.
 */
export function savedFrom(text) {
  let stored = null;
  try {
    stored = JSON.parse(text);
  } catch {
    // Not this page's text, so there is nothing in it to keep.
  }
  return { stops: ids(stored?.stops), routes: ids(stored?.routes) };
}

/** The text to store for savedFrom()'s `{stops, routes}`. */
export const savedText = ({ stops, routes }) => JSON.stringify({ stops, routes });

/**
 * Whether `id` is in savedFrom()'s `saved`; null when that is null, since nothing can be saved then.
 *
 * @param kind "stops" or "routes".
 */
export const isSaved = (saved, kind, id) => (saved === null ? null : saved[kind].includes(id));

/**
 * `saved` with `id` added after the others of its kind, or taken out if it is there.
 *
 * @param kind "stops" or "routes".
 */
export function withToggled(saved, kind, id) {
  return { ...saved, [kind]: isSaved(saved, kind, id) ? saved[kind].filter((other) => other !== id) : [...saved[kind], id] };
}
