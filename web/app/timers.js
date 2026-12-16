// Timers that sleep while the page is hidden, sparing the Worker's requests
// and the rider's battery and data.

/**
 * Call `run` every `ms` while the page is shown.
 *
 * While the page is hidden it isn't called; once shown again it runs at
 * once, so nothing on view is a step behind, then every `ms` again.
 */
export function everyWhileShown(run, ms) {
  let timer = document.hidden ? null : setInterval(run, ms);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearInterval(timer);
      timer = null;
    } else if (timer === null) {
      run();
      timer = setInterval(run, ms);
    }
  });
}
