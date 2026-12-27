/**
 * Bienvenue: opportunities and campus services.
 * It lives inside the Timeline now and will become its own app, so it imports
 * nothing from outside this folder. The host passes in everything it needs:
 *   make, icon, notice  small page helpers
 *   offices             names for the groups of mapped offices
 *   visit(place)        opens a place in 3D; null where 3D is not available
 *   setHome(state)      saves the home state
 *   redraw()            asks the host to draw again
 */
import { KINDS, SPONSORED, daysTo, loadListings } from './listings.js';
import { STEPS, record, stepOf } from './record.js';
import { servicesOf } from './services.js';
import { FINDS, found, hiddenAt, loadFinds, resultsAt } from './finds.js';

export const NAME = 'Bienvenue';
const PARTS = { opportunities: 'Opportunities', sponsors: 'Sponsors', finds: 'Finds', services: 'Services' };
const day = (date) => new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long', year: 'numeric' }).format(Date.parse(date) + 432e5);

export function createBienvenue({ make, icon, notice, offices, visit, setHome, redraw }) {
  let part = 'opportunities', listings = null, extra = null;
  const link = (text, href) => make('a', { className: 'act', href, target: '_blank', rel: 'noopener' }, text, icon('go'));
  const note = (text) => make('p', { className: 'note', textContent: text });
  const title = (text) => make('h2', { textContent: text });

  // ---- Opportunities ---------------------------------------------------
  function dates({ opens, closes, expected, on }) {
    if (on) return [daysTo(on) < 0 ? 'Past' : `On ${day(on)}`, daysTo(on) < 0 ? 'gone' : ''];
    if (closes && daysTo(closes) < 0) return ['Closed', 'gone'];
    if (opens && daysTo(opens) > 0) return [`Opens ${day(opens)}`, ''];
    if (!closes) return [opens ? 'Open; no closing date published' : 'No dates published', ''];
    if (expected) return [`Expected to close ${day(closes)}; not announced yet`, ''];
    const left = daysTo(closes);
    return [`Closes ${day(closes)} · ${left === 0 ? 'today' : left === 1 ? 'tomorrow' : `${left} days left`}`, left <= 7 ? 'soon' : ''];
  }
  function listing(row, entry) {
    const [text, state] = dates(row);
    const step = make('select', { className: 'pick', ariaLabel: `Your step for ${row.title}` }, new Option('Not saved', ''), ...Object.entries(STEPS).map(([key, name]) => new Option(name, key)));
    step.value = stepOf(entry);
    step.addEventListener('change', () => {
      if (!record.set(row, step.value)) notice('Not saved: this browser blocks storage.', 'off');
      redraw();
    });
    return make('article', { className: 'offer' },
      make('h3', { textContent: row.title }),
      make('p', { className: 'by', textContent: [SPONSORED.has(row.kind) ? `Sponsor: ${row.by}` : row.by, row.where].filter(Boolean).join(' · ') }),
      row.who ? make('p', { textContent: row.who }) : null,
      make('p', { className: `dates ${state}`, textContent: text }),
      make('div', { className: 'does' }, state === 'gone' ? null : link(row.kind in FINDS ? 'Open' : 'Apply', row.url), step,
        row.source && row.source !== row.url ? make('a', { className: 'source', href: row.source, target: '_blank', rel: 'noopener', textContent: 'Source' }) : null));
  }
  const isOpen = (row, zones) => (!row.closes || daysTo(row.closes) >= 0) && (!row.states?.length || row.states.some((s) => zones.includes(s)));
  function opportunities({ campus, institutions, campuses, home: homeState }) {
    const states = [...new Set(campuses.map((c) => c.state))].sort();
    const home = make('select', { className: 'pick' }, new Option('Same as school', ''), ...states.map((s) => new Option(s, s)));
    home.value = homeState ?? '';
    home.addEventListener('change', () => { setHome(home.value); });
    const zones = [campus.state, homeState].filter(Boolean);
    const book = record.all();
    const mine = Object.values(book).sort((a, b) => b.steps.at(-1)[1] - a.steps.at(-1)[1]);
    const order = (row) => (row.opens && daysTo(row.opens) > 0 ? 5e3 + daysTo(row.opens) : row.closes ? daysTo(row.closes) : 1e4);
    const open = listings.rows
      .filter((row) => !book[row.id] && isOpen(row, zones))
      .sort((a, b) => order(a) - order(b));
    const far = (i) => Math.hypot((i.lon - campus.lon) * 109.9, (i.lat - campus.lat) * 110.57);
    const nearby = ['scholarship', 'loan', 'startup', 'agency'].flatMap((group) => {
      const all = institutions.filter((i) => i.group === group).sort((a, b) => far(a) - far(b));
      const rows = [...new Set([...all.slice(0, 3), ...all.filter((i) => i.state === homeState).slice(0, 3)])];
      return rows.length ? [make('h3', { textContent: offices[group] }), make('ul', { className: 'list' }, ...rows.map((i) => make('li', {},
        make('a', { href: `https://www.openstreetmap.org/?mlat=${i.lat}&mlon=${i.lon}#map=18/${i.lat}/${i.lon}`, target: '_blank', rel: 'noopener' },
          make('span', { textContent: i.name }), make('em', { textContent: `${Math.round(far(i))} km` }), make('small', { textContent: i.state })))))] : [];
    });
    return [
      make('div', { className: 'zones' }, make('span', {}, 'School state', make('b', { textContent: campus.state })), make('label', {}, 'Home state', home)),
      ...(mine.length ? [make('section', {}, title('Your record'), note('Kept on this device only.'), ...mine.map((entry) => listing({ ...entry, ...[...listings.rows, ...extra.finds].find((r) => r.id === entry.id) }, entry)))] : []),
      ...Object.entries(KINDS).map(([kind, name]) => {
        const rows = open.filter((row) => row.kind === kind);
        return rows.length ? make('section', {}, title(name), ...rows.map((row) => listing(row))) : null;
      }),
      open.length ? note(`Checked ${day(listings.checked)}. Confirm dates with the organiser. Never pay to apply.`)
        : note(listings.checked ? 'Nothing else is open right now.' : 'Listings did not load. Check the connection.'),
      nearby.length ? make('section', {}, title('Offices, nearest first'), ...nearby) : null,
    ];
  }

  // ---- Sponsors: who pays for what is open now ------------------------------
  function sponsors({ campus, home }) {
    const book = record.all(), by = new Map();
    for (const row of listings.rows) {
      if (!SPONSORED.has(row.kind) || !isOpen(row, [campus.state, home])) continue;
      if (!by.has(row.by)) by.set(row.by, []);
      by.get(row.by).push(row);
    }
    if (!by.size) return [note('Listings did not load. Check the connection.')];
    return [note('The organisations that fund these opportunities. Being listed does not mean they are partners of this app.'),
      ...[...by].sort(([a], [b]) => a.localeCompare(b)).map(([name, rows]) => {
        const more = make('details', { className: 'sponsor' }, make('summary', {}, make('span', { textContent: name }), make('em', { textContent: rows.length })));
        // Drawn when opened, so a long list stays light.
        more.addEventListener('toggle', () => { if (more.open && more.children.length === 1) more.append(...rows.map((row) => listing(row, book[row.id]))); });
        return more;
      })];
  }

  // ---- Finds: what was picked up in 3D, and competition results --------------
  function finds({ campus }) {
    const rows = hiddenAt(campus.id, extra), have = found.at(campus.id), kept = record.all();
    // Without 3D nothing can be picked up, so everything is listed.
    const shown = visit ? rows.filter((row) => have.includes(row.id)) : rows;
    return [
      note(!rows.length ? 'Nothing is hidden here now.' : visit ? `${shown.length} of ${rows.length} found at ${campus.label}. Follow the tour in 3D for the rest.` : 'Hidden in 3D; listed here because this device cannot draw it.'),
      ...shown.map((row) => listing(row, kept[row.id])),
      make('section', {}, title('Highlights'), ...resultsAt(campus.id, extra).map((row) => make('article', { className: 'offer' },
        make('h3', { textContent: row.title }), row.mine ? make('p', { className: 'dates', textContent: `${campus.label}: ${row.mine}` }) : null, make('p', { textContent: row.text }),
        make('div', { className: 'does' }, make('a', { className: 'source', href: row.source, target: '_blank', rel: 'noopener', textContent: 'Source' }))))),
    ];
  }

  // ---- Services on campus ------------------------------------------------
  function services({ places, campus }) {
    const groups = servicesOf(places);
    if (!groups.length) return [note(`No services are named on the map of ${campus.label} yet.`)];
    return [note('From OpenStreetMap. Opening hours and prices are not checked.'), ...groups.map(([name, rows]) => make('section', {}, title(name),
      make('ul', { className: 'list' }, ...rows.sort((a, b) => a.name.localeCompare(b.name)).map((place) => make('li', {}, visit
        ? make('button', { type: 'button', onclick: () => visit(place) }, make('span', { textContent: place.name }), make('em', { textContent: 'See in 3D' }))
        : make('span', { className: 'row', textContent: place.name }))))))];
  }

  /** The nodes to show for { campus, places, institutions, campuses, home }. */
  return async function view(place) {
    if (!listings?.complete) listings = await loadListings();
    extra = await loadFinds();
    const parts = make('nav', { className: 'parts', ariaLabel: NAME }, ...Object.entries(PARTS).map(([key, name]) => {
      const each = make('button', { type: 'button', onclick: () => { part = key; redraw(); } }, name);
      each.setAttribute('aria-pressed', String(key === part));
      return each;
    }));
    return [parts, ...{ opportunities, sponsors, finds, services }[part](place)];
  };
}
