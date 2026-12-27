/** What waits at the gate: past question, brochure, alumni magazine. */
const NONE = { brochure: null, questions: {}, magazine: {} };
let loading;
const load = () => (loading ??= fetch(new URL('data/bienvenue/welcome.json', document.baseURI))
  .then((response) => { if (!response.ok) throw new Error(response.status); return response.json(); })
  .catch(() => { loading = null; return NONE; }));

export const PAPERS = { questions: 'Post-UTME past questions', brochure: 'Admission brochure', magazine: 'Alumni magazine' };
/** Every paper is listed; one with no real copy says so. */
export async function welcomeAt(campus) {
  const book = await load();
  return Object.entries(PAPERS).map(([key, title]) => ({ key, title, ...(key === 'brochure' ? book.brochure : book[key][campus]) }));
}
