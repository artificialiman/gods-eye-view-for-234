/** Snapshots a student chose to keep: IndexedDB, this device only. */
let opening;
const open = () => (opening ??= new Promise((resolve, reject) => {
  const request = indexedDB.open('cooperate-campus-ng', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('snaps', { keyPath: 'id', autoIncrement: true });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => { opening = null; reject(request.error); };
}));
async function run(mode, act) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const deal = db.transaction('snaps', mode);
    const request = act(deal.objectStore('snaps'));
    deal.oncomplete = () => resolve(request.result);
    deal.onabort = deal.onerror = () => reject(deal.error);
  });
}
export const snaps = {
  add: (snap) => run('readwrite', (store) => store.add(snap)),
  remove: (id) => run('readwrite', (store) => store.delete(id)),
  of: async (campus) => (await run('readonly', (store) => store.getAll())).filter((s) => s.campus === campus).reverse(),
};
