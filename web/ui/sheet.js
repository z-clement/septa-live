// The sheet under the map (the panel beside it on a wide screen): its height,
// its drag and where it settles (docs/design.md, "Layout").

import { coast, handOver, snapHeight } from "../lib/snap.js";

/** A screen wide enough for the panel beside the map; the width matches css/layouts.css. */
export const WIDE = "(min-width: 1024px)";

/** The sheet's height: "peek", "rest" or "full". */
let sheetAt = "rest";
/** setUpSheet()'s `onMapArea`. */
let mapAreaChanged = () => {};
/** The timer that gives the map back the area under a rising sheet. */
let shrinkTimer = null;
/** How far a finger moves before a touch counts as a drag, in CSS pixels. */
const SLOP = 8;
/** The sheet's settling time in css/base.css, and a little more. */
const SETTLE_MS = 250;
/** How far back a release's speed is measured, in milliseconds. */
const SPEED_MS = 100;

/** A CSS length from the stylesheets in pixels, such as `var(--sheet-rest)` (css/base.css). */
function cssHeight(value) {
  const probe = document.createElement("div");
  probe.style.cssText = `position: absolute; visibility: hidden; height: ${value}`;
  document.body.append(probe);
  const height = probe.offsetHeight;
  probe.remove();
  return height;
}

const sheetHeights = () => ["peek", "rest", "full"].map((at) => ({ at, px: cssHeight(`var(--sheet-${at})`) }));

/** Let the map reach under the sheet, or give that area back, telling the page when its box changes. */
function extendMap(on) {
  const page = document.body.classList;
  if (page.contains("map-extended") === on) return;
  page.toggle("map-extended", on);
  // At the peek the map already reaches as far.
  if (!page.contains("sheet-peek")) mapAreaChanged();
}

/** Settle the sheet at a height ("peek", "rest" or "full"), from wherever a drag left it. */
function settle(at) {
  const sheet = document.getElementById("sheet");
  const handle = document.getElementById("sheet-handle");
  const page = document.body.classList;
  const wasPeek = page.contains("sheet-peek");
  sheetAt = at;
  page.remove("sheet-dragging");
  sheet.style.removeProperty("height");
  sheet.classList.toggle("expanded", at === "full");
  page.toggle("sheet-peek", at === "peek");
  handle.setAttribute("aria-expanded", String(at === "full"));
  handle.setAttribute("aria-label", at === "full" ? "Show less of the list" : "Show more of the list");
  clearTimeout(shrinkTimer);
  if (at === "peek") {
    const extended = page.contains("map-extended");
    page.remove("map-extended");
    if (!extended) mapAreaChanged();
    return;
  }
  // The map keeps the area under a rising sheet until it has risen over it.
  if (wasPeek) page.add("map-extended");
  shrinkTimer = setTimeout(() => extendMap(false), SETTLE_MS);
}

/** Lift a peeking sheet to its resting height, so a panel just opened shows. */
export function liftFromPeek() {
  if (sheetAt === "peek") settle("rest");
}

/**
 * A drag of the sheet: it follows the finger between the peek and nearly
 * full, then settles (snapHeight()). `start(y)` begins it at a finger's
 * `y`; `move(y, time)` follows; `end()` lets go.
 */
function sheetDrag() {
  const sheet = document.getElementById("sheet");
  const heights = sheetHeights();
  const [low, high] = [heights[0].px, heights.at(-1).px];
  let from = 0;
  let samples = [];
  return {
    start(y, time) {
      from = sheet.offsetHeight;
      samples = [{ y, time, h: from }];
      clearTimeout(shrinkTimer);
      document.body.classList.add("sheet-dragging");
      extendMap(true);
    },
    /** Follow the finger `down` pixels below where it began. */
    move(down, time) {
      const h = Math.min(high, Math.max(low, from - down));
      sheet.style.height = `${h}px`;
      samples.push({ time, h });
      samples = samples.filter((s) => s.time >= time - SPEED_MS);
    },
    end() {
      const h = sheet.offsetHeight;
      const first = samples[0];
      const last = samples.at(-1);
      const velocity = last.time > first.time ? (last.h - first.h) / (last.time - first.time) : 0;
      const px = snapHeight(heights.map((x) => x.px), h, velocity);
      settle(heights.find((x) => x.px === px).at);
    },
  };
}

/**
 * Make the sheet drag: the handle drags it with any pointer, and a tap on
 * it switches between resting and nearly full (from the peek, to resting).
 * In the body a touch drags it up until it is nearly full, where the list
 * scrolls; a drag down scrolls the list to its top, then takes the sheet
 * down. Off on a wide screen, where the sheet is the panel.
 */
function setUpDrag() {
  const handle = document.getElementById("sheet-handle");
  const body = document.getElementById("sheet-body");
  const wide = () => matchMedia(WIDE).matches;

  let grip = null;
  let dragged = false;
  handle.addEventListener("pointerdown", (e) => {
    if (wide() || !e.isPrimary) return;
    handle.setPointerCapture(e.pointerId);
    grip = { y: e.clientY, drag: null };
    dragged = false;
  });
  handle.addEventListener("pointermove", (e) => {
    if (grip === null) return;
    if (grip.drag === null) {
      if (Math.abs(e.clientY - grip.y) < SLOP) return;
      grip.drag = sheetDrag();
      grip.drag.start(grip.y, e.timeStamp);
    }
    grip.drag.move(e.clientY - grip.y, e.timeStamp);
  });
  const letGo = () => {
    if (grip?.drag) {
      grip.drag.end();
      dragged = true;
    }
    grip = null;
  };
  handle.addEventListener("pointerup", letGo);
  handle.addEventListener("pointercancel", letGo);
  handle.addEventListener("click", () => {
    // A drag ends in a click too.
    if (dragged) {
      dragged = false;
      return;
    }
    settle(sheetAt === "full" ? "rest" : sheetAt === "rest" ? "full" : "rest");
  });

  let touch = null;
  let coasting = null;
  body.addEventListener(
    "touchstart",
    (e) => {
      coasting = null;
      if (touch !== null) touchEnd();
      if (wide() || e.touches.length !== 1) return;
      // A touch's events go to the element it began on, even once a redraw (as a time's label changes) takes that out of
      // the page, where they no longer reach the body: so they are heard there.
      const target = e.target;
      target.addEventListener("touchmove", touchMove, { passive: false });
      target.addEventListener("touchend", touchEnd);
      target.addEventListener("touchcancel", touchEnd);
      touch = { target, x: e.touches[0].clientX, y: e.touches[0].clientY, scrollTop: body.scrollTop, mode: null, drag: null, scrolls: [] };
    },
    { passive: true },
  );
  /** Stop hearing the touch, which the page's own scroll or a tap may still use. */
  function forget() {
    touch.target.removeEventListener("touchmove", touchMove);
    touch.target.removeEventListener("touchend", touchEnd);
    touch.target.removeEventListener("touchcancel", touchEnd);
    touch = null;
  }
  function touchMove(e) {
    if (touch === null) return;
    const { clientX, clientY } = e.touches[0];
    const [dx, dy] = [clientX - touch.x, clientY - touch.y];
    if (touch.mode === null) {
      if (Math.hypot(dx, dy) < SLOP) return;
      // Sideways, or up a list that is nearly full: the page's own scroll.
      if (Math.abs(dx) > Math.abs(dy) || (dy < 0 && sheetAt === "full")) {
        forget();
        return;
      }
      touch.mode = dy > 0 && touch.scrollTop > 0 ? "handover" : "sheet";
      touch.drag = sheetDrag();
      touch.drag.start(touch.y, e.timeStamp);
    }
    e.preventDefault();
    if (touch.mode === "sheet") {
      touch.drag.move(dy, e.timeStamp);
      return;
    }
    const { scrollTop, down } = handOver(touch.scrollTop, dy);
    body.scrollTop = scrollTop;
    touch.drag.move(down, e.timeStamp);
    touch.scrolls.push({ time: e.timeStamp, scrollTop, down });
    touch.scrolls = touch.scrolls.filter((s) => s.time >= e.timeStamp - SPEED_MS);
  }
  function touchEnd() {
    if (touch === null) return;
    if (touch.drag !== null) {
      const last = touch.scrolls.at(-1);
      if (touch.mode === "handover" && (last === undefined || last.down === 0)) {
        // Only the list moved: it coasts on, and the sheet stays.
        settle(sheetAt);
        const first = touch.scrolls[0];
        const speed = last !== undefined && last.time > first.time ? (last.scrollTop - first.scrollTop) / (last.time - first.time) : 0;
        coastList(body, speed);
      } else {
        touch.drag.end();
      }
    }
    forget();
  }

  /** Let the list glide on at `speed` (pixels a millisecond), slowing, until a new touch. */
  function coastList(list, speed) {
    const run = {};
    coasting = run;
    let velocity = speed;
    let before = performance.now();
    const step = (now) => {
      if (coasting !== run || velocity === 0) return;
      const next = coast(velocity, now - before);
      before = now;
      list.scrollTop += next.distance;
      velocity = list.scrollTop <= 0 ? 0 : next.velocity;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

/**
 * Make the handle and the sheet's body drag the sheet between its three
 * heights. Each panel in the sheet sets up its own clicks.
 *
 * @param onMapArea called when the map's box changes as the sheet moves.
 */
export function setUpSheet({ onMapArea }) {
  mapAreaChanged = onMapArea;
  setUpDrag();
}

/**
 * Fit the sheet's resting height to an open panel on a phone, never
 * taller than half the screen, or return it to its usual height. The map
 * keeps the rest. The overview never rests lower than usual, and a route's
 * view always takes the half: its stops nearly always fill it, and the map is
 * fitted to the route before they load.
 *
 * @param panelId the id of the panel to fit, once it holds its rows (or
 *   a note in their place); else null for the usual height, so the sheet
 *   doesn't shrink to the panel's head and grow again.
 * @returns whether the height changed, so the map can be resized.
 */
export function fitSheet(panelId) {
  const root = document.documentElement;
  const before = root.style.getPropertyValue("--sheet-rest");
  if (panelId === null || matchMedia(WIDE).matches) {
    root.style.removeProperty("--sheet-rest");
  } else {
    const body = document.getElementById("sheet-body");
    // From the sheet's top to the panel's foot, as it stands unscrolled.
    const top = document.getElementById("sheet").getBoundingClientRect().top;
    const foot = document.getElementById(panelId).getBoundingClientRect().bottom + body.scrollTop;
    const content = foot - top + parseFloat(getComputedStyle(body).paddingBottom);
    const half = Math.floor(innerHeight / 2);
    const fitted = `${panelId === "route-panel" ? half : Math.min(Math.ceil(content), half)}px`;
    root.style.setProperty("--sheet-rest", panelId === "overview" ? `max(var(--sheet-usual), ${fitted})` : fitted);
  }
  return root.style.getPropertyValue("--sheet-rest") !== before;
}
