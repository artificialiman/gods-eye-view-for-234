import { NAME, createBienvenue } from './bienvenue/index.js';
import { SERVICES } from './data.js';
import { profile } from './profile.js';
import { snaps } from './snaps.js';
import { homeOf } from './structure.js';

const TABS = { bienvenue: NAME, snapshots: 'Snapshots' };
const when = new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** The serious layer: opportunities, campus services, and what the student kept. */
export function createTimeline({ node, make, fill, icon, notice, here, edit, visit }) {
  let tab = 'bienvenue', turn = 0, shown = [];
  const button = (text, onclick, ...more) => make('button', { type: 'button', className: 'act', onclick }, text, ...more);
  const note = (text) => make('p', { className: 'note', textContent: text });

  const bienvenue = createBienvenue({
    make, icon, notice, visit, redraw: () => draw(),
    offices: Object.fromEntries(Object.entries(SERVICES).map(([key, { name }]) => [key, name])),
    setHome: (home) => { profile.set({ ...profile.get(), home }); draw(); },
  });

  // ---- Snapshots ---------------------------------------------------------
  async function snapshots({ campus, places }) {
    let kept;
    try { kept = await snaps.of(campus.id); } catch { return [note('This browser blocks storage, so snapshots cannot be kept.')]; }
    return [note(kept.length ? 'Kept on this device only.' : 'None yet. Snapshots you keep stay on this device.'), ...kept.map((snap) => {
      const url = URL.createObjectURL(snap.blob);
      shown.push(url);
      const place = places.find((p) => p.name === snap.place && p.x === snap.x && p.y === snap.y) ?? places.find((p) => p.name === snap.place);
      return make('article', { className: 'moment' },
        make('img', { src: url, alt: snap.place ? `Snapshot at ${snap.place}` : 'Snapshot' }),
        make('div', {}, make('h3', { textContent: snap.place || campus.label }), make('time', { textContent: when.format(snap.time) })),
        make('div', { className: 'does' },
          place && visit ? button('See in 3D', () => visit(place), icon('go')) : null,
          button('Delete', async () => { await snaps.remove(snap.id); draw(); })));
    })];
  }

  async function draw() {
    const now = ++turn, place = here(), { campus, places } = place, me = profile.get();
    const old = shown;
    shown = [];
    const body = await { bienvenue, snapshots }[tab]({ ...place, home: me?.home });
    if (now !== turn || here().campus !== campus) return;
    const mine = me?.campus === campus.id ? me : null;
    fill(node,
      make('header', {}, make('div', {}, make('h1', { textContent: campus.name }),
        make('p', { textContent: mine ? [mine.course, homeOf(mine.course, places)?.name].filter(Boolean).join(' · ') : '' })),
        button(mine ? 'Edit' : me ? 'Make this my campus' : 'Add your course', edit)),
      make('nav', { className: 'tabs', ariaLabel: 'Timeline' }, ...Object.entries(TABS).map(([key, name]) => {
        const each = make('button', { type: 'button', onclick: () => { tab = key; node.scrollTop = 0; draw(); } }, name);
        each.setAttribute('aria-pressed', String(key === tab));
        return each;
      })),
      ...body);
    old.forEach((url) => URL.revokeObjectURL(url));
  }
  return { draw, open(name) { tab = name; } };
}
