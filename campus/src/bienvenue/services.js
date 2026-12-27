/** Businesses and services named on the map of a campus. Nothing here is invented or paid for. */
const NOT = /facult|\bdep(artment|t)\b|lecture|theatre|\blt\b|college|school|workshop|mosque|church|parking|building$|\bgeography\b|\bdean|\bhod\b|generator|meteorolog|\bict\b|poultry|container|teaching hospital|power house|^old |\bold clinic/i;
// A name that says nothing: "Shop", "shop 8", "Clinic".
const BARE = /^(commercial )?(shops?|stores?|clinic|market|eatery|bakery)( ?\d+)?$/i;
const GROUPS = [
  ['Printing, phones and computers', /print|photocop|cyber|internet_cafe|phone|laptop/i],
  ['Health', /clinic|hospital|hopital|pharmacy|medical cent|health cent|sick bay|doctors|dentist/i],
  ['Banks and ATMs', /\bbank\b|\batm\b|\bbanks\b/i],
  ['Food', /restaurant|fast_food|\bcafe|canteen|cafeteria|food_court|\bbuka\b|eatery|kitchen|baker|bread/i],
  ['Transport', /bus_station|\bbus (stop|park|station)|shuttle|\bgarage\b|\bfuel\b|filling station/i],
  ['Shops and markets', /\bshop|\bstore\b|market|\bmall\b|boutique|bookshop/i],
];

export function servicesOf(places) {
  const found = new Map(GROUPS.map(([title]) => [title, []]));
  for (const place of places) {
    if (NOT.test(place.name) || BARE.test(place.name.trim()) || /^(school|university|college|place_of_worship|library)$/.test(place.type ?? '')) continue;
    const text = `${place.name} ${place.type ?? ''}`;
    const group = GROUPS.find(([, words]) => words.test(text));
    const rows = group && found.get(group[0]);
    // The same business is often mapped twice.
    if (rows && !rows.some((p) => p.name.toLowerCase() === place.name.toLowerCase())) rows.push(place);
  }
  return [...found].filter(([, rows]) => rows.length);
}
