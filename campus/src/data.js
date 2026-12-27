/** Everything here is a file in the repo; nothing is read from a database. */
const url = (path) => new URL(`data/${path}`, document.baseURI).href;

async function json(path) {
  const response = await fetch(url(path));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

export const OWNERS = {
  F: { name: 'Federal', color: '#7fc79a' },
  S: { name: 'State', color: '#f0b45c' },
  P: { name: 'Private', color: '#86b9e8' },
};

const SUMMARY = ['buildings', 'pathKm', 'pitches', 'learn', 'live', 'eat', 'worship', 'health', 'money'];

/** Same words as KINDS in scripts/build_worlds.py. */
const KINDS = [
  ['Learning', /facult|department|dept|lecture|library|laborator|\blab\b|school|institute|theatre|auditorium|college|centre|center|classroom|academic/i],
  ['Living', /hostel|\bhall\b|residen|quarters|lodge|dormitor/i],
  ['Food', /restaurant|fast_food|cafe|canteen|cafeteria|food_court|buka|\bbar\b/i],
  ['Worship', /place_of_worship|chapel|church|mosque|parish/i],
  ['Health', /clinic|hospital|pharmacy|medical|health|doctors/i],
  ['Money', /bank|\batm\b/i],
];
export const kindOf = (text) => KINDS.find(([, words]) => words.test(text))?.[0] ?? 'Place';

export async function loadDirectory() {
  const [directory, nigeria, summaries] = await Promise.all([
    json('campuses.json'),
    json('nigeria.json'),
    json('worlds.json').catch(() => ({})),
  ]);
  const campuses = directory.rows.map((row) => {
    const campus = Object.fromEntries(directory.fields.map((field, i) => [field, row[i]]));
    const summary = summaries[campus.id];
    campus.summary = summary && Object.fromEntries(SUMMARY.map((key, i) => [key, summary[i]]));
    campus.label = campus.short || campus.name.replace(/^(Federal )?University of |,.*$| University.*$/g, '');
    return campus;
  });
  return { campuses, nigeria };
}

export const loadWorld = (id) => json(`worlds/${id}.json`);
