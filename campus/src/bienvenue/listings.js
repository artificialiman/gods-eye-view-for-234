/** Placements, scholarships, loans, funding and training: one file in the repo. */
const NONE = { checked: '', rows: [] };
export const loadListings = () => fetch(new URL('data/bienvenue/opportunities.json', document.baseURI))
  .then((response) => (response.ok ? response.json() : NONE)).catch(() => NONE);
export const KINDS = { placement: 'Placements', scholarship: 'Scholarships', loan: 'Student loans', funding: 'Startup funding', training: 'Training' };

const lagosDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(Date.now());
/** Whole days from today in Lagos; negative once a date has passed. */
export const daysTo = (day) => Math.round((Date.parse(day) - Date.parse(lagosDay())) / 864e5);
