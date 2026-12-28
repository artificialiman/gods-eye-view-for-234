/**
 * Class recordings: IndexedDB, this device only. Sound is written in short
 * pieces while recording, so a flat battery or a closed page loses seconds.
 */
let opening;
const open = () => (opening ??= new Promise((resolve, reject) => {
  const request = indexedDB.open('cooperate-campus-ng-classes', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('classes', { keyPath: 'id' });
    request.result.createObjectStore('sound', { autoIncrement: true }).createIndex('of', 'of');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => { opening = null; reject(request.error); };
}));
async function run(mode, act) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const deal = db.transaction(['classes', 'sound'], mode);
    const request = act(deal.objectStore('classes'), deal.objectStore('sound'));
    deal.oncomplete = () => resolve(request.result);
    deal.onabort = deal.onerror = () => reject(deal.error);
  });
}
const pieces = (id) => run('readonly', (_, sound) => sound.index('of').getAll(id));

export const classes = {
  save: (row) => run('readwrite', (all) => all.put(row)),
  /** One piece and the running totals land together, or neither does. */
  add: (row, blob) => run('readwrite', (all, sound) => { sound.add({ of: row.id, blob }); return all.put(row); }),
  of: async (campus) => (await run('readonly', (all) => all.getAll())).filter((row) => row.campus === campus).sort((a, b) => b.time - a.time),
  sound: async ({ id, type }) => new Blob((await pieces(id)).map((piece) => piece.blob), { type }),
  remove: (id) => run('readwrite', (all, sound) => {
    sound.index('of').openCursor(id).onsuccess = ({ target: { result } }) => { if (result) { result.delete(); result.continue(); } };
    return all.delete(id);
  }),
};
