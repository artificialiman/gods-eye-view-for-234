/** Files in the repo: ours, and Diplomax's calls as scripts/collect_diplomax.py wrote them. */
const BOOKS = ['opportunities', 'diplomax'];
const NONE = { checked: '', rows: [] };
const load = (name) => fetch(new URL(`data/bienvenue/${name}.json`, document.baseURI))
  .then((response) => (response.ok ? response.json() : NONE)).catch(() => NONE);
/** One file failing leaves the other. `checked` is the older of the two dates. */
export async function loadListings() {
  const books = await Promise.all(BOOKS.map(load));
  return {
    complete: books.every((book) => book.checked),
    checked: books.map((book) => book.checked).filter(Boolean).sort()[0] ?? '',
    rows: books.flatMap((book) => book.rows),
  };
}
export const KINDS = { placement: 'Placements', scholarship: 'Scholarships', loan: 'Student loans', funding: 'Startup funding', training: 'Training', graduate: 'Scholarships after graduation' };
/** Kinds that somebody pays for, so the organisation is the sponsor. */
export const SPONSORED = new Set(['scholarship', 'graduate', 'loan', 'funding', 'training']);

const lagosDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(Date.now());
/** Whole days from today in Lagos; negative once a date has passed. */
export const daysTo = (day) => Math.round((Date.parse(day) - Date.parse(lagosDay())) / 864e5);
