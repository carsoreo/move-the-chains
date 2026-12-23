// Runs `fn` now and then again `ms` after each run ends, or after the wait it returns. A failing job backs off (twice as
// long each time, up to 30 minutes) and logs an error only when it changes, so an outage can't flood the log.
export function every(ms, name, fn, { setTimer = setTimeout, log = console } = {}) {
  let fails = 0, last = null;
  const run = async () => {
    let wait = ms;
    try {
      const next = await fn();
      if (Number.isFinite(next)) wait = next;
      if (fails) log.log(`${name}: working again after ${fails} failed ${fails === 1 ? 'try' : 'tries'}`);
      fails = 0; last = null;
    } catch (err) {
      fails++;
      if (err.message !== last) log.error(`${name}:`, err);
      last = err.message;
      wait = Math.max(ms, Math.min(ms * 2 ** fails, 30 * 60 * 1000));
    }
    setTimer(run, wait);
  };
  return run();
}
