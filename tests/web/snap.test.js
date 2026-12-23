import assert from "node:assert/strict";
import { test } from "node:test";

import { FLICK, coast, handOver, snapHeight } from "../../web/lib/snap.js";

// Heights like an 844 px tall phone's: a low peek, resting at 40% (338 px) and nearly full at 88% (743 px).
const HEIGHTS = [104, 338, 743];

test("let go slowly, the sheet settles at the nearest height, the lower on a tie", () => {
  assert.deepEqual([60, 200, 221, 222, 500, 540, 541, 800].map((h) => snapHeight(HEIGHTS, h, 0)), [104, 104, 104, 338, 338, 338, 743, 743]);
  assert.deepEqual([FLICK - 0.01, -(FLICK - 0.01)].map((v) => snapHeight(HEIGHTS, 300, v)), [338, 338]);
});

test("a flick takes the sheet on to the next height its way, however near it was let go", () => {
  // Up from just above the peek, from resting, from near the top.
  assert.deepEqual([110, 338, 700, 743].map((h) => snapHeight(HEIGHTS, h, FLICK)), [338, 743, 743, 743]);
  // Down from just under the top, from resting, from just above the peek.
  assert.deepEqual([730, 338, 120, 104].map((h) => snapHeight(HEIGHTS, h, -1.4)), [338, 104, 104, 104]);
});

test("a drag down a scrolled list scrolls it to its top, then takes the sheet down", () => {
  assert.deepEqual(handOver(180, 0), { scrollTop: 180, down: 0 });
  assert.deepEqual(handOver(180, 120), { scrollTop: 60, down: 0 });
  assert.deepEqual(handOver(180, 250), { scrollTop: 0, down: 70 });
  // Back up past where it began: the list scrolls on down.
  assert.deepEqual(handOver(180, -40), { scrollTop: 220, down: 0 });
  assert.deepEqual(handOver(0, 95), { scrollTop: 0, down: 95 });
});

test("a flung list coasts on, slowing, and stops once too slow to see", () => {
  assert.deepEqual(coast(1.2, 16), { distance: 19.2, velocity: 1.14 });
  assert.deepEqual(coast(-0.8, 32), { distance: -25.6, velocity: -0.722 });
  assert.deepEqual(coast(0.021, 16), { distance: 0.336, velocity: 0 });
});
