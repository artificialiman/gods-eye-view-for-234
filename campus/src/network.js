/**
 * Connection speed as this app gets it: a 100 KB file, timed.
 * Mbps = bits received / time from first byte to last. Delay = request to first byte.
 */
const LIMIT = 6000; // ms; on a slow line, the part received in this time is enough
const AGAIN = 10 * 60 * 1000;
const BANDS = [['slow', 1], ['fair', 5], ['good', Infinity]]; // upper bound, Mbps
export const bandOf = (mbps) => BANDS.find(([, top]) => mbps < top)[0];
export const say = (mbps) => (mbps >= 50 ? '50+ Mbps' : `${mbps < 10 ? mbps.toFixed(1) : Math.round(mbps)} Mbps`);

export async function measure() {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), LIMIT * 2);
  try {
    const asked = performance.now();
    const response = await fetch(new URL('probe.bin', document.baseURI), { cache: 'no-store', signal: stop.signal });
    if (!response.ok) throw new Error(`probe: ${response.status}`);
    const first = performance.now();
    const reader = response.body.getReader();
    let bytes = 0, now = first;
    while (now - first < LIMIT) {
      const { done, value } = await reader.read();
      now = performance.now();
      if (done) break;
      bytes += value.length;
    }
    reader.cancel().catch(() => {});
    return { mbps: (bytes * 8) / Math.max(1, now - first) / 1000, delay: Math.round(first - asked) };
  } finally {
    clearTimeout(timer);
  }
}

/** Calls show() with every state, and notice() only when the band changes. */
export function watchNetwork({ show, notice }) {
  let last = null, offline = false, running = null;
  const lost = () => {
    if (!offline) notice('No connection. What has loaded stays open.', 'off');
    offline = true;
    show({ band: 'off' });
  };
  const run = () => (running ??= (async () => {
    try {
      const { mbps, delay } = await measure();
      const band = bandOf(mbps);
      show({ band, mbps, delay });
      const moved = last && band !== last.band && Math.max(mbps / last.mbps, last.mbps / mbps) >= 1.5;
      if (offline) notice(`Back online: ${say(mbps)}.`, band);
      else if (!last && band === 'slow') notice(`Slow network: ${say(mbps)}.`, band);
      else if (moved) notice(`Network ${mbps > last.mbps ? 'faster' : 'slower'}: ${say(mbps)}, was ${say(last.mbps)}.`, band);
      offline = false;
      if (!last || moved || band === last.band) last = { band, mbps };
    } catch {
      lost();
    } finally {
      running = null;
    }
  })());
  let soon;
  const later = () => { clearTimeout(soon); soon = setTimeout(run, 1500); };
  addEventListener('offline', lost);
  addEventListener('online', later);
  navigator.connection?.addEventListener?.('change', () => { if (navigator.onLine) later(); });
  setInterval(() => { if (!document.hidden) run(); }, AGAIN);
  run();
  return run;
}
