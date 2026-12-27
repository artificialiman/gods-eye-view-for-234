// Keeps the app and every campus already opened on the device, for when the line fails.
// Page and data: network first, saved copy if that fails or takes over 4 seconds.
// Built files carry a hash in their name, so a saved copy is always right.
const STORE = 'campus-1';
const PATIENCE = 4000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function fresh(request, event) {
  const store = await caches.open(STORE);
  const saved = await store.match(request, { ignoreVary: true, ignoreSearch: request.mode === 'navigate' });
  const asked = fetch(request).then(async (response) => {
    if (response.ok) await store.put(request.mode === 'navigate' ? new URL(request.url).pathname : request, response.clone());
    return response;
  });
  if (!saved) return asked;
  event.waitUntil(asked.catch(() => {}));
  return Promise.race([asked.catch(() => saved), new Promise((done) => { setTimeout(done, PATIENCE, saved); })]);
}
async function hashed(request) {
  const store = await caches.open(STORE);
  const saved = await store.match(request, { ignoreVary: true });
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) {
    await store.put(request, response.clone());
    // Drop built files the current page no longer names, once there are many.
    const old = (await store.keys()).filter((r) => r.url.includes('/assets/'));
    if (old.length > 24) await Promise.all(old.slice(0, old.length - 24).map((r) => store.delete(r)));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/probe.bin')) return;
  if (url.pathname.includes('/assets/')) event.respondWith(hashed(request));
  else if (request.mode === 'navigate' || url.pathname.includes('/data/') || url.pathname.endsWith('.svg')) event.respondWith(fresh(request, event));
});

// The first visit loads before this worker is in charge: the page sends what it used.
self.addEventListener('message', (event) => {
  if (!Array.isArray(event.data?.save)) return;
  event.waitUntil(caches.open(STORE).then((store) => Promise.all(event.data.save
    .filter((url) => new URL(url).origin === location.origin && !url.includes('probe.bin'))
    .map(async (url) => { if (!(await store.match(url))) await store.add(url).catch(() => {}); }))));
});
