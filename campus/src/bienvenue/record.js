/** What a student saved or applied for: this device only, until accounts exist. */
const KEY = 'bienvenue:record';
export const STEPS = { saved: 'Saved', applied: 'Applied', won: 'Accepted', lost: 'Not accepted' };
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };

export const record = {
  all: read,
  /** Keeps a copy of the listing, so the record outlives it. Every step stays dated. */
  set(row, step) {
    const book = read();
    if (step) {
      const { id, kind, title, by, url, closes, on } = row;
      const past = book[id]?.steps ?? [];
      book[id] = { id, kind, title, by, url, closes, on, steps: [...past, [step, Date.now()]] };
    } else delete book[row.id];
    try { localStorage.setItem(KEY, JSON.stringify(book)); return true; } catch { return false; }
  },
};
export const stepOf = (entry) => entry?.steps.at(-1)[0] ?? '';
