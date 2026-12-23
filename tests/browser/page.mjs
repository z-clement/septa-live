// The page under test, as a rider meets it: opened at an address, read,
// clicked and typed into, with its clock in the test's hands.

import { setTimeout as sleep } from "node:timers/promises";
import { aim, installClock, installLocation, refuseStorage, shownText } from "./inpage.mjs";
import { SAVED_AT } from "./server.mjs";

/** How long the page may take to show what a test waits for, in real ms. */
const WAIT_MS = 10_000;
/** How long between looks at the page, in real ms. */
const LOOK_MS = 25;
/** A phone's screen, in CSS pixels. */
const PHONE = { width: 390, height: 844 };

const matches = (text, wanted) => (typeof wanted === "string" ? text === wanted : wanted.test(text));

/**
 * Make the page for a test to drive, in Firefox's one tab.
 *
 * @param firefox startFirefox()'s.
 * @param server startServer()'s.
 */
export async function createPage(firefox, server) {
  const errors = [];
  let allowed = [];
  let preloads = [];
  const { contexts } = await firefox.send("browsingContext.getTree", {});
  const { context } = contexts[0];

  firefox.on("log.entryAdded", ({ level, text, stackTrace }) => {
    if (level !== "error" || allowed.some((pattern) => pattern.test(text))) return;
    const at = stackTrace?.callFrames[0];
    errors.push(`the page logged an error: ${text}${at === undefined ? "" : ` (${at.url}:${at.lineNumber + 1})`}`);
  });
  firefox.on("network.beforeRequestSent", ({ request }) => {
    if (/^(https?|wss?):/.test(request.url) && !request.url.startsWith(`${server.origin}/`)) errors.push(`the page asked another machine for ${request.url}`);
  });
  await firefox.send("session.subscribe", { events: ["log.entryAdded", "network.beforeRequestSent"], contexts: [context] });
  await firefox.send("browsingContext.setViewport", { context, viewport: PHONE });

  /** Run `fn`, sent as text, in the page with `args`, and resolve to what it returns; both must survive JSON. */
  async function evaluate(fn, ...args) {
    const expression = `Promise.resolve((${fn})(...${JSON.stringify(args)})).then((value) => JSON.stringify(value) ?? "null")`;
    const answer = await firefox.send("script.evaluate", { expression, target: { context }, awaitPromise: true });
    if (answer.type === "exception") throw new Error(`in the page: ${answer.exceptionDetails.text}`);
    return JSON.parse(answer.result.value);
  }

  /** Look until `look` resolves to something other than null, and return it; after WAIT_MS, throw `describe`'s message. */
  async function until(look, describe) {
    const end = performance.now() + WAIT_MS;
    for (;;) {
      const found = await look();
      if (found !== null) return found;
      if (performance.now() > end) throw new Error(await describe());
      await sleep(LOOK_MS);
    }
  }

  const act = (source) => firefox.send("input.performActions", { context, actions: [source] });
  const mouse = (...actions) => act({ type: "pointer", id: "mouse", actions });

  const page = {
    /** What the page did wrong since the last reset(): errors it logged or didn't catch, and requests to another machine. */
    errors,

    evaluate,

    /**
     * Open the page at `path`, such as `/?stop=21260`, its clock stopped at SAVED_AT.
     *
     * @param location the rider's `[lon, lat]`, given when the page asks; null has the page told there is none.
     * @param storage false for a browser that refuses the page its storage.
     */
    async open(path, { location = null, storage = true } = {}) {
      // Leaving a page cancels its requests, which it would log as errors.
      await page.settled();
      for (const script of preloads) await firefox.send("script.removePreloadScript", { script });
      preloads = [];
      for (const [install, value] of [[installClock, SAVED_AT], [installLocation, location], ...(storage ? [] : [[refuseStorage, null]])]) {
        const { script } = await firefox.send("script.addPreloadScript", { functionDeclaration: `() => (${install})(${JSON.stringify(value)})` });
        preloads.push(script);
      }
      await firefox.send("browsingContext.navigate", { context, url: `${server.origin}${path}`, wait: "complete" });
    },

    /** Move the page's clock on by `ms`: its timers run as they come due, each one's requests settling before the next. */
    advance: (ms) => evaluate((ms) => window.testClock.advance(ms), ms),

    /** Tell the page its tab is hidden, or shown again, and wait for what it does about it. */
    async setHidden(hidden) {
      await evaluate((hidden) => {
        Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
      await page.settled();
    },

    /** Wait for the page's requests, and what it does with their answers, to finish. */
    settled: () => evaluate(() => window.testClock?.settled()),

    /** Leave the open page's next requests for the paths `paths` without an answer, and those for any other answered again. */
    hang: (...paths) =>
      evaluate((paths) => {
        window.testClock.hung.clear();
        for (const path of paths) window.testClock.hung.add(path);
      }, paths),

    /** The text of each element `selector` matches that shows. */
    texts: (selector) => evaluate(shownText, selector),

    /** Wait for an element `selector` matches to show `wanted` (its whole text, or a pattern), and return its text. */
    waitForText: (selector, wanted) =>
      until(
        async () => (await page.texts(selector)).find((text) => matches(text, wanted)) ?? null,
        async () => `no ${selector} shows ${wanted instanceof RegExp ? wanted : `"${wanted}"`}; showing: ${JSON.stringify(await page.texts(selector))}`,
      ),

    /** The features the page last gave the map's source `id`: none for a source the map doesn't have. */
    features: (id) => evaluate((id) => window.standInMap?.data.get(id)?.features ?? [], id),

    /** Wait for the map's source `id` to have features, and return them. */
    waitForFeatures: (id) =>
      until(
        async () => {
          const features = await page.features(id);
          return features.length === 0 ? null : features;
        },
        () => `nothing is drawn on the map from its source "${id}"`,
      ),

    /** Tap the map at `position`, `[lon, lat]`, or `off` it by `[right, down]` pixels. */
    tapMap: (position, off = [0, 0]) => evaluate((position, off) => window.standInMap.tap(position, off), position, off),

    /**
     * Click the first element `selector` matches that shows, with the mouse.
     *
     * @param held run between the press and the release, such as `() => page.advance(1000)`.
     */
    async click(selector, held = null) {
      const { x, y } = await until(
        () => evaluate(aim, selector),
        async () => `${selector} can't be clicked: ${(await page.texts(selector)).length === 0 ? "it isn't shown" : "it is moving, or under something else"}`,
      );
      await mouse({ type: "pointerMove", x, y }, { type: "pointerDown", button: 0 });
      await held?.();
      await mouse({ type: "pointerUp", button: 0 });
    },

    /** Type `text` where the keyboard's focus is. */
    type: (text) => act({ type: "key", id: "keyboard", actions: [...text].flatMap((value) => [{ type: "keyDown", value }, { type: "keyUp", value }]) }),

    /** Take logged errors that match `pattern` as part of the test, until the next reset(). */
    allowErrors(pattern) {
      allowed.push(pattern);
    },

    /** Leave the page, and forget what it stored, its errors and those allowed. */
    async reset() {
      await evaluate(() => {
        try {
          localStorage.clear();
        } catch {
          // A blank page, or one opened with its storage refused, has none.
        }
      });
      await firefox.send("browsingContext.navigate", { context, url: "about:blank", wait: "complete" });
      errors.length = 0;
      allowed = [];
    },
  };
  return page;
}
