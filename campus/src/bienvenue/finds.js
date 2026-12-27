import { daysTo } from './listings.js';

/** Things hidden around each school, and the results shown at its sports ground. */
const KEY = 'bienvenue:found';
const NONE = { checked: '', finds: [], competitions: [] };
let loading;
export const loadFinds = () => (loading ??= fetch(new URL('data/bienvenue/finds.json', document.baseURI))
  .then((response) => { if (!response.ok) throw new Error(response.status); return response.json(); })
  .catch(() => { loading = null; return NONE; }));

export const FINDS = { exam: 'Scholarship test', event: 'Tech event', giveaway: 'Giveaway' };
/** What is hidden at a school now: past dates leave, and a find can name its schools. */
export const hiddenAt = (campus, { finds }) => finds.filter((row) => !(row.on ?? row.closes) || daysTo(row.on ?? row.closes) >= 0)
  .filter((row) => !row.campuses || row.campuses.includes(campus));
/** This school's own results first; the rest follow. */
export const resultsAt = (campus, { competitions }) => competitions.map((row) => ({ ...row, mine: row.schools[campus] ?? '' }))
  .sort((a, b) => Boolean(b.mine) - Boolean(a.mine));

const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
export const found = {
  at: (campus) => read()[campus] ?? [],
  add(campus, id) {
    const all = read();
    all[campus] = [...new Set([...(all[campus] ?? []), id])];
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode: found again next time */ }
  },
};
