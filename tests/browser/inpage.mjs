// What the browser test puts in the page before its own scripts run. Each
// function is sent to the browser as text, so it can use nothing outside
// itself but its arguments.

/**
 * Stop the page's clock at `start` (ms) and put its timers under
 * `window.testClock`, so nothing the page shows depends on when or how fast
 * the test runs. Animation frames and `performance.now()` keep real time.
 */
export function installClock(start) {
  const RealDate = Date;
  const realTimeout = window.setTimeout.bind(window);
  const timers = new Map();
  let now = start;
  let lastId = 0;
  let loading = 0;

  window.Date = class Date extends RealDate {
    constructor(...args) {
      super(...(args.length === 0 ? [now] : args));
    }

    static now() {
      return now;
    }
  };

  const add = (run, ms, every, args) => {
    timers.set(++lastId, { run: () => run(...args), due: now + ms, every });
    return lastId;
  };
  window.setTimeout = (run, ms = 0, ...args) => add(run, ms, null, args);
  window.setInterval = (run, ms, ...args) => add(run, ms, ms, args);
  window.clearTimeout = window.clearInterval = (id) => timers.delete(id);

  /** `method`, counted as loading from its call until its promise settles. */
  const counted = (method) =>
    function (...args) {
      loading++;
      return method.apply(this, args).finally(() => loading--);
    };
  const answered = counted(window.fetch).bind(window);
  /** The paths whose requests get no answer; one isn't counted as loading, since only the page can end it. */
  const hung = new Set();
  window.fetch = (url, options) =>
    hung.has(new URL(url, location).pathname)
      ? new Promise((_, reject) => options?.signal?.addEventListener("abort", () => reject(options.signal.reason)))
      : answered(url, options);
  Response.prototype.json = counted(Response.prototype.json);
  AbortSignal.timeout = (ms) => {
    const controller = new AbortController();
    add(() => controller.abort(new DOMException("The operation timed out.", "TimeoutError")), ms, null, []);
    return controller.signal;
  };

  /** Resolves once every fetch, and what the page does with its answer, is done. */
  async function settled() {
    do await new Promise((resolve) => realTimeout(resolve));
    while (loading > 0);
  }

  /**
   * Move the clock on by `ms`, running each timer when it comes due, and
   * letting what it fetches settle before the clock moves again.
   */
  async function advance(ms) {
    const until = now + ms;
    await settled();
    for (;;) {
      const [id, timer] = [...timers].filter(([, t]) => t.due <= until).sort(([, a], [, b]) => a.due - b.due)[0] ?? [];
      if (timer === undefined) break;
      now = timer.due;
      if (timer.every === null) timers.delete(id);
      else timer.due += timer.every;
      try {
        timer.run();
      } catch (error) {
        reportError(error);
      }
      await settled();
    }
    now = until;
  }

  window.testClock = { advance, settled, hung };
}

/** Answer the page's requests for the rider's location with `position` (`[lon, lat]`), or, when it is null, with a failure. */
export function installLocation(position) {
  const getCurrentPosition = (onFix, onError) =>
    queueMicrotask(() => {
      if (position === null) onError({ code: 2, PERMISSION_DENIED: 1, message: "the test gives no location" });
      else onFix({ coords: { longitude: position[0], latitude: position[1], accuracy: 20 }, timestamp: Date.now() });
    });
  Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition } });
}

/** Refuse the page its storage, as a browser does whose settings block it. */
export function refuseStorage() {
  Object.defineProperty(window, "localStorage", {
    get() {
      throw new DOMException("The operation is insecure.", "SecurityError");
    },
  });
}

/** The text of each element `selector` matches that shows, its white space collapsed. */
export function shownText(selector) {
  return [...document.querySelectorAll(selector)].filter((e) => e.checkVisibility()).map((e) => e.innerText.replace(/\s+/g, " ").trim());
}

/**
 * Bring the first element `selector` matches that shows into view.
 *
 * @returns its middle as `{x, y}`, or null while it is missing, moving or
 *   under something else.
 */
export async function aim(selector) {
  const target = [...document.querySelectorAll(selector)].find((e) => e.checkVisibility());
  if (target === undefined) return null;
  target.scrollIntoView({ block: "nearest", behavior: "instant" });
  const before = target.getBoundingClientRect();
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const box = target.getBoundingClientRect();
  const [x, y] = [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
  const still = box.x === before.x && box.y === before.y;
  return still && target.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
}
