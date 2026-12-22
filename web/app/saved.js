// The rider's saved stops and routes: read from the device and stored on it,
// and nowhere else.

import { SAVED_KEY, savedFrom, savedText, withToggled } from "../lib/saved.js";
import { focusRoute, showFocusStar } from "./route.js";
import { state } from "./state.js";
import { showStopLive } from "./stop.js";

/** Read what is saved into the state: null when the browser refuses its storage, so that no star offers to save. */
function readSaved() {
  try {
    state.saved = savedFrom(localStorage.getItem(SAVED_KEY));
  } catch {
    state.saved = null;
  }
}

/** Draw every view that shows what is saved. */
function showSaved() {
  showStopLive();
  showFocusStar();
}

/** Save an entry (withToggled()'s), or take it out if it is saved. One that can't be stored isn't shown as saved. */
function toggleSaved(kind, entry) {
  const saved = withToggled(state.saved, kind, entry);
  try {
    localStorage.setItem(SAVED_KEY, savedText(saved));
  } catch (error) {
    console.error(error);
    return;
  }
  state.saved = saved;
  showSaved();
}

/** The open stop's star: save it, or take it out. */
export const toggleOpenStop = () => toggleSaved("stops", { id: state.stopId, name: state.stops.get(state.stopId).name });

/** The star of the route on view: save it, or take it out. */
export const toggleFocusRoute = () => toggleSaved("routes", { id: state.focus, name: focusRoute().badge.label });

/** Read what is saved, and again whenever another tab changes it. */
export function setUpSaved() {
  readSaved();
  addEventListener("storage", (e) => {
    // Clearing the whole storage gives no key.
    if (e.key !== SAVED_KEY && e.key !== null) return;
    readSaved();
    showSaved();
  });
}
