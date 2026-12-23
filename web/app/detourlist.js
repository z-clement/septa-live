// The list of the detours and closed stops in effect, and the opening
// sheet's opener for it.

import { detourEntries, detourRows, unmatchedRows, withDetourList } from "../lib/detourlist.js";
import { newDataAge } from "../lib/status.js";
import { showDetourList, showDetoursOpener } from "../ui/detourlist.js";
import { backName, openFromTop } from "../ui/title.js";
import { fitPanels } from "./map.js";
import { address } from "./navigation.js";
import { fileDetours, fileDirections, hurryRouteFiles, loadRouteFiles } from "./routefiles.js";
import { state } from "./state.js";

/** The unfolded rows: a route's key, or an unmatched name after "unmatched ", which no key starts with. */
const rowsOpen = new Set();
/** Whether each entry the rider has tapped is unfolded, by its row and key. */
const entriesOpen = new Map();

const unmatchedKey = (name) => `unmatched ${name}`;

/** A row's entries as they are folded: a row's only one starts unfolded, and the rest folded. */
const withFolds = (row, entries) => entries.map((entry) => ({ ...entry, action: "Show on the map", open: entriesOpen.get(`${row} ${entry.key}`) ?? entries.length === 1 }));

/** A route's row, with its entries once its file is in. */
function routeRow(row, now) {
  const open = rowsOpen.has(row.key);
  const settled = open && fileDirections.has(row.key);
  const detours = settled ? fileDetours.get(row.key) : undefined;
  const entries = detours === undefined ? null : withFolds(row.key, detourEntries(detours, fileDirections.get(row.key), state.detours.starts, row.key, now));
  return { ...row, open, entries, failed: settled && detours === undefined };
}

/** Draw the opener, and the list when it is open, from what is loaded and the clock now. */
export function showDetourListLive() {
  const now = new Date();
  const ready = state.routes !== null && state.detours !== null;
  const rows = ready ? detourRows(state.routes, state.detours.starts, now) : null;
  showDetoursOpener(rows?.length ?? null);
  if (!state.detourListOpen) {
    showDetourList(null);
    return;
  }
  const back = backName("detours", state.detourListPushed);
  if (rows === null) {
    showDetourList({ back, facts: null, routes: null, unmatched: [] });
    return;
  }
  const age = newDataAge(state.detours.generated_at, now.getTime());
  const count = `${rows.length} ${rows.length === 1 ? "route" : "routes"}`;
  showDetourList({
    back,
    facts: age === null ? count : `${count} · ${age}`,
    routes: rows.map((row) => routeRow(row, now)),
    unmatched: unmatchedRows(state.detours.unmatched, now).map(({ name, entries }) => {
      const key = unmatchedKey(name);
      return { key, name, open: rowsOpen.has(key), entries: withFolds(key, entries) };
    }),
  });
}

/** Draw the list again if it shows what the route `key`'s file, just settled, says. */
export function showDetourListFile(key) {
  if (state.detourListOpen && rowsOpen.has(key)) showDetourListLive();
}

/** Load the files of the list's unfolded routes. */
export function loadDetourListRoutes() {
  if (state.detourListOpen) loadRouteFiles([...rowsOpen].filter((key) => state.routes?.some((r) => r.key === key)));
}

/** Open or close the list, as the address now says. */
export function showDetourListView() {
  showDetourListLive();
  fitPanels();
  loadDetourListRoutes();
}

/** The opener: put the list in the address and open it, every row folded. */
export function openDetourList() {
  rowsOpen.clear();
  entriesOpen.clear();
  openFromTop("detours");
  state.detourListOpen = true;
  state.detourListPushed = true;
  history.pushState(null, "", address(withDetourList(location.search, true)));
  showDetourListView();
}

/** The list's back chevron: back to where it was opened, or, when it was opened from a link, close it in place. Returns whether it went back in history. */
export function detourListBack() {
  const pushed = state.detourListPushed;
  if (pushed) {
    history.back();
  } else {
    state.detourListOpen = false;
    history.replaceState(null, "", address(withDetourList(location.search, false)));
    showDetourListView();
  }
  return pushed;
}

/** Unfold the row `key`, or fold it. */
export function toggleDetourRow(key) {
  if (!rowsOpen.delete(key)) {
    rowsOpen.add(key);
    // The rider has asked, so a file that failed isn't kept waiting.
    hurryRouteFiles();
    loadDetourListRoutes();
  }
  showDetourListLive();
}

/** Unfold the entry `key` of the row `row`, or fold it. */
export function toggleDetourEntry(row, key, open) {
  entriesOpen.set(`${row} ${key}`, !open);
  showDetourListLive();
}
