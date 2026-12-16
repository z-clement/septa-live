import assert from "node:assert/strict";
import { test } from "node:test";

import { everyWhileShown } from "../../web/app/timers.js";

/** A stand-in for the page's document: `show(false)` hides it, firing visibilitychange. */
function fakeDocument(hidden) {
  const doc = new EventTarget();
  doc.hidden = hidden;
  doc.show = (shown) => {
    doc.hidden = !shown;
    doc.dispatchEvent(new Event("visibilitychange"));
  };
  return doc;
}

/** The times, in ms from the start, at which `run` was called over the steps given. */
function callTimes(t, startHidden, steps) {
  t.mock.timers.enable({ apis: ["setInterval", "Date"] });
  globalThis.document = fakeDocument(startHidden);
  t.after(() => delete globalThis.document);
  const calls = [];
  everyWhileShown(() => calls.push(Date.now()), 15000);
  for (const step of steps) {
    // A second at a time, since one long tick fires every timer at its end time.
    if (typeof step === "number") for (let ms = 0; ms < step; ms += 1000) t.mock.timers.tick(1000);
    else document.show(step === "show");
  }
  return calls;
}

test("everyWhileShown runs every interval while the page is shown", (t) => {
  assert.deepEqual(callTimes(t, false, [46000]), [15000, 30000, 45000]);
});

test("everyWhileShown sleeps while hidden, and runs at once on return", (t) => {
  const calls = callTimes(t, false, [16000, "hide", 50000, "show", 31000]);
  assert.deepEqual(calls, [15000, 66000, 81000, 96000]);
});

test("everyWhileShown waits for the page to be shown when it starts hidden", (t) => {
  assert.deepEqual(callTimes(t, true, [40000, "show", 16000]), [40000, 55000]);
});

test("everyWhileShown keeps one timer when shown twice in a row", (t) => {
  assert.deepEqual(callTimes(t, false, [5000, "show", 26000]), [15000, 30000]);
});
