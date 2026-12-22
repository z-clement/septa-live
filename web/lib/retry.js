// Loading a file once and keeping it, and trying one that failed again later,
// waiting longer each time.

/** The wait after a first failure, in ms; it doubles with each failure after. */
const FIRST_WAIT_MS = 30_000;
/** The longest wait, in ms: as often as phldetours.fyi publishes. */
const MAX_WAIT_MS = 15 * 60_000;

/** How long to wait after the `failures`th failure in a row, in ms. */
export const retryWait = (failures) => Math.min(FIRST_WAIT_MS * 2 ** (failures - 1), MAX_WAIT_MS);

/** When each failed load may be tried again, in ms, by its error. */
const retryTimes = new WeakMap();

/**
 * Make a store that keeps what it loads, by name.
 *
 * A load that fails isn't tried again until its wait (retryWait) is over,
 * so asking for it often costs no request. A load that fails for want of
 * another file, rejecting with that file's own error, waits as long as
 * that one does.
 *
 * @param now the clock, in ms.
 * @param onFailure called with the error of each load that fails, once.
 */
export function createKept({ now, onFailure }) {
  /** `{loading, failures, retryAt}` by name: `loading` the load's promise, `retryAt` null unless it failed. */
  const held = new Map();

  /**
   * Start `load` for `name`, unless it is held, under way, or failed with
   * its wait not over.
   *
   * @returns the load's promise, or null when none was started.
   */
  function ask(name, load) {
    const before = held.get(name);
    if (before !== undefined && (before.retryAt === null || now() < before.retryAt)) return null;
    const entry = { loading: load(), failures: before?.failures ?? 0, retryAt: null };
    held.set(name, entry);
    entry.loading.catch((error) => {
      if (!retryTimes.has(error)) {
        entry.failures++;
        retryTimes.set(error, now() + retryWait(entry.failures));
        onFailure(error);
      }
      entry.retryAt = retryTimes.get(error);
    });
    return entry.loading;
  }

  return {
    ask,

    /** The promise of `name`'s load, started when ask() would start it; one that failed rejects as it did until its wait is over. */
    get: (name, load) => ask(name, load) ?? held.get(name).loading,

    /** The promise of `name`'s latest load, or undefined when it isn't held. */
    latest: (name) => held.get(name)?.loading,

    /** The names whose latest load failed. */
    failed: () => [...held].filter(([, entry]) => entry.retryAt !== null).map(([name]) => name),

    /** Hold `value` for `name`, in place of what was. */
    set(name, value) {
      held.set(name, { loading: Promise.resolve(value), failures: 0, retryAt: null });
    },

    /** End every wait and its doubling, so what failed is tried the next time it is asked for: for a rider who has just asked. */
    hurry() {
      for (const entry of held.values()) {
        if (entry.retryAt === null) continue;
        entry.retryAt = now();
        entry.failures = 0;
      }
    },

    /** Forget everything, so each is loaded the next time it is asked for. */
    forget: () => held.clear(),
  };
}
