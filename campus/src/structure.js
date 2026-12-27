/**
 * A campus as its people know it: faculty, its departments, their halls; then
 * what everyone shares. Built only from places mapped on that campus.
 */
const stem = (text) => text.toLowerCase().replace(/[^a-z ]+/g, ' ').split(/\s+/)
  .filter((w) => w.length > 2 && !/^(fal?cul[a-z]*|department|dept|school|college|the|and|for|hall|lecture|theatre|theater|auditorium|building|block|complex|new|old|office|studies|university|centre|center|library|laborator(y|ies)|lab)$/.test(w))
  .map((w) => w.replace(/(ments?|ings?|ical|ics?|ies|es|s|y|al)$/, ''));

// Which faculty a discipline sits in, by the faculty's own name.
const HOME = [
  [/chem(?!ical eng)|physic|mathem|statistic|biolog|botan|zoolog|microb|geolog|computer|biochem|geophys|cell/i, /\bscience/i, /social|management|agric|health|medical|education|environment|pharma|veterin|engineering/i],
  [/engineer|mechanic|electric|civil|metallurg|petroleum|mechatron|system|surveying/i, /engineer|technolog/i],
  [/english|histor|linguist|philosoph|relig|theatre|music|french|language|fine art|creative|classics/i, /\barts?\b|humanit/i],
  [/econom|sociolog|geograph|politic|psycholog|mass comm|social|anthropolog/i, /social/i],
  [/account|bank|finance|business|management|market|insurance|actuar|industrial relation/i, /management|business|administ/i],
  [/architect|estate|quantity|urban|building/i, /environment/i],
  [/agron|soil|animal|crop|agric|forest|fisher|food/i, /agric/i],
  [/medic|surger|nurs|anatom|physiolog|patholog|radiograph|pharmacol|dent/i, /medic|health|clinical/i],
  [/pharma/i, /pharma/i],
  [/education|curriculum|guidance/i, /education/i],
  [/law/i, /\blaw\b/i],
];
const FACULTY = /\bfal?cul[a-z]*\b|^(school|college) of/i; // the map holds Falculty and Faculth too
const DEPARTMENT = /\bdep(artment|t)\b/i;
const HALL = /lecture|theatre|auditorium|\b[a-z]?lt\b ?\d*|classroom|lecture room|seminar/i;
const SHARED = [
  ['Shared halls', HALL],
  ['Shared halls', /convocation|multipurpose|event|conference|arena/i],
  ['Libraries', /librar/i],
  ['Laboratories and workshops', /laborator|\blabs?\b|workshop|studio|\bict\b|\bcbt\b|e-?learning/i],
];
const REST = { Living: 'Hostels and residences', Food: 'Food', Worship: 'Worship', Health: 'Health', Money: 'Banks and ATMs', Sport: 'Sport', Learning: 'Schools, institutes and centres', Place: 'Administration and services' };

export function structure(places) {
  const named = places.filter((p) => FACULTY.test(p.name) && !HALL.test(p.name) && !DEPARTMENT.test(p.name) && !/librar/i.test(p.name))
    .map((place) => ({ place, words: stem(place.name), departments: [], halls: [], blocks: [] }));
  // A faculty in several blocks is one faculty.
  const faculties = [];
  for (const entry of named) {
    const key = [...new Set(entry.words)].sort().join(' ');
    const same = key && faculties.find((f) => f.key === key);
    if (same) same.blocks.push(entry.place);
    else faculties.push({ ...entry, key });
  }
  const isFaculty = new Set(named.map((f) => f.place));
  const byWords = (name) => {
    const words = stem(name);
    return faculties.map((f) => [f, f.words.filter((w) => words.includes(w)).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const byDiscipline = (name) => {
    for (const [words, home, not] of HOME)
      if (words.test(name)) {
        const match = faculties.find((f) => home.test(f.place.name) && !not?.test(f.place.name));
        if (match) return match;
      }
    return null;
  };
  const groups = new Map();
  const put = (title, place) => { if (!groups.has(title)) groups.set(title, []); groups.get(title).push({ place, depth: 0 }); };
  const departments = [];
  const rest = [];
  for (const place of places) {
    if (isFaculty.has(place)) continue;
    if (DEPARTMENT.test(place.name)) {
      const entry = { place, words: stem(place.name), halls: [] };
      departments.push(entry);
      const home = byDiscipline(place.name) ?? byWords(place.name);
      if (home) home.departments.push(entry); else rest.push(entry);
    }
  }
  for (const place of places) {
    if (DEPARTMENT.test(place.name) || isFaculty.has(place)) continue;
    const shared = SHARED.find(([, words]) => words.test(place.name));
    if (!shared && place.kind !== 'Learning') { put(REST[place.kind] ?? REST.Place, place); continue; }
    const words = stem(place.name);
    const department = departments.find((d) => d.words.length && d.words.every((w) => words.includes(w)));
    const faculty = department ? null : byWords(place.name);
    if (department) { department.halls.push(place); place.unit = department.place.name; }
    else if (faculty) { faculty.halls.push(place); place.unit = faculty.place.name; }
    else { put(shared?.[0] ?? REST.Learning, place); if (shared?.[0] === 'Shared halls') place.unit = 'Shared'; }
  }
  const tree = faculties.sort((a, b) => a.place.name.localeCompare(b.place.name)).map((f) => ({
    title: 'Faculties',
    rows: [
      { place: f.place, depth: 0 },
      ...f.blocks.map((place, i) => ({ place, depth: 1, label: `Block ${i + 2}` })),
      ...f.halls.map((place) => ({ place, depth: 1 })),
      ...f.departments.flatMap((d) => [{ place: d.place, depth: 1 }, ...d.halls.map((place) => ({ place, depth: 2 }))]),
    ],
  }));
  const sections = [];
  if (tree.length) sections.push(['Faculties', tree.flatMap((t) => t.rows)]);
  if (rest.length) sections.push(['Departments', rest.flatMap((d) => [{ place: d.place, depth: 0 }, ...d.halls.map((place) => ({ place, depth: 1 }))])]);
  for (const title of ['Shared halls', 'Libraries', 'Laboratories and workshops', ...Object.values(REST)])
    if (groups.has(title)) sections.push([title, groups.get(title)]);
  return sections;
}

/** Where a course is taught on this campus: its department, or else its faculty. */
export function homeOf(course, places) {
  const words = stem(course);
  if (!words.length) return null;
  // "Science" is in too many names to say which faculty is meant.
  const telling = words.filter((w) => !/^(scienc|technolog|appli)/.test(w));
  const shares = (place) => stem(place.name).filter((w) => telling.includes(w)).length;
  const department = places.filter((p) => DEPARTMENT.test(p.name) && words.every((w) => stem(p.name).includes(w)))
    .sort((a, b) => a.name.length - b.name.length)[0];
  if (department) return department;
  // "Medicine" alone never means the veterinary faculty, nor the reverse.
  const vet = /veterin/i;
  const faculties = places.filter((p) => FACULTY.test(p.name) && !HALL.test(p.name) && !DEPARTMENT.test(p.name) && !/librar/i.test(p.name) && vet.test(p.name) === vet.test(course));
  for (const [discipline, home, not] of HOME) {
    if (!discipline.test(course)) continue;
    const match = faculties.find((f) => home.test(f.name) && !not?.test(f.name));
    if (match) return match;
  }
  return faculties.filter(shares).sort((a, b) => shares(b) - shares(a))[0] ?? null;
}
