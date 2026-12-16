// Where the dragged sheet settles (docs/design.md, "Layout").

/** How fast a release must be, in CSS pixels a millisecond, to count as a flick. */
export const FLICK = 0.5;

/**
 * The height the sheet settles at when let go.
 *
 * @param heights its heights in CSS pixels, lowest first.
 * @param height its height when let go.
 * @param velocity how fast it was growing, in CSS pixels a millisecond:
 *   negative while shrinking.
 * @returns a flick's next height past `height` in its direction, or the
 *   last one when none is past it; else the nearest, the lower on a tie.
 */
export function snapHeight(heights, height, velocity) {
  if (velocity >= FLICK) return heights.find((h) => h > height) ?? heights.at(-1);
  if (velocity <= -FLICK) return heights.findLast((h) => h < height) ?? heights[0];
  return heights.reduce((best, h) => (Math.abs(h - height) < Math.abs(best - height) ? h : best));
}

/**
 * A downward drag over a scrolled list: the list scrolls to its top, and
 * the rest of the drag takes the sheet down.
 *
 * @param scrollTop the list's scroll when the drag began.
 * @param dy how far the finger has moved down since, in CSS pixels;
 *   negative once it has gone back up past where it began.
 * @returns `{scrollTop, down}`: the list's scroll now, and how far the
 *   sheet has come down.
 */
export function handOver(scrollTop, dy) {
  return { scrollTop: Math.max(0, scrollTop - dy), down: Math.max(0, dy - scrollTop) };
}

/**
 * A list's scroll gliding on after a fling, frame by frame.
 *
 * @param velocity the list's speed when let go, in CSS pixels a millisecond:
 *   positive scrolls further down the list.
 * @param ms the time since the last frame.
 * @returns `{distance, velocity}`: how far to scroll this frame, and the
 *   speed left, 0 once it is too slow to see.
 */
export function coast(velocity, ms) {
  const left = velocity * COAST_DECAY ** (ms / 16);
  return { distance: velocity * ms, velocity: Math.abs(left) < COAST_STOP ? 0 : left };
}

const COAST_DECAY = 0.95;
const COAST_STOP = 0.02;
