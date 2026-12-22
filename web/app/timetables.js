// The timetable files the stop and vehicle panels read, each loaded once and kept by route and date.

import { timetableDates } from "../lib/timetable.js";
import { loadStatus, loadTimetable } from "./data.js";

/** Settled files by fileId(): readTimetable()'s, or null when the file can't be read. */
const files = new Map();
/** Files being loaded, by fileId(). */
const loading = new Set();
/** `status.json`'s `timetables`, once loaded; null until then. */
let published = null;

/** A date's file is another one once phldetours.fyi publishes it from another release. */
const fileId = (key, { date, version }) => `${key} ${date} ${version}`;

/**
 * Load the files the routes `keys` need now (timetableDates) that aren't
 * loaded yet, and call `onLoad` as each settles.
 */
export function loadTimetables(keys, onLoad) {
  loadStatus().then(
    (status) => {
      published = status.timetables ?? null;
      for (const { date, version } of timetableDates(published, Date.now() / 1000)) {
        for (const key of keys) {
          const id = fileId(key, { date, version });
          if (files.has(id) || loading.has(id)) continue;
          loading.add(id);
          loadTimetable(key, date, version)
            .catch((error) => {
              console.error(error);
              return null;
            })
            .then((file) => {
              loading.delete(id);
              files.set(id, file);
              onLoad();
            });
        }
      }
    },
    (error) => console.error(error),
  );
}

/**
 * The timetables for the routes `keys` (stopRows()'s and vehicleDiagram()'s `timetables`): those whose every file
 * for `now` (POSIX seconds) is loaded and read. A route missing one adds
 * no times, since the times it has might not be the next ones.
 */
export function loadedTimetables(keys, now) {
  const loaded = new Map();
  const dates = timetableDates(published, now);
  if (dates.length === 0) return loaded;
  for (const key of keys) {
    const list = dates.map((dated) => files.get(fileId(key, dated)));
    if (list.every((file) => file instanceof Map)) loaded.set(key, list);
  }
  return loaded;
}
