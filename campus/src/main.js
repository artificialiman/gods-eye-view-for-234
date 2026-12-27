import * as THREE from 'three';
import './style.css';
import { OWNERS, loadDirectory, loadWorld } from './data.js';
import { createMap } from './map.js';
import { createWorld } from './world.js';
import { createWalker } from './walker.js';

const $ = (id) => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches;
const SAVED = 'cooperate-campus-ng:campus';
const saved = {
  get: () => { try { return localStorage.getItem(SAVED); } catch { return null; } },
  set: (id) => { try { if (id) localStorage.setItem(SAVED, id); else localStorage.removeItem(SAVED); } catch { /* private mode */ } },
};
const make = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child !== null));
  return node;
};
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.innerHTML = `<use href="#i-${name}"></use>`;
  return svg;
};
const dot = (owner) => { const node = make('span', { className: 'dot' }); node.style.setProperty('--c', OWNERS[owner].color); return node; };
const status = (text = '') => { $('status').textContent = text; };

const renderer = new THREE.WebGLRenderer({ canvas: $('stage'), antialias: !touch, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = !touch;

let map, walker, world = null, current = null, campuses = [], lens = '';
let mode = 'loading';

function setMode(next) {
  mode = next;
  document.body.dataset.view = next;
  $('labels').replaceChildren();
  tags.clear();
  $('credit').innerHTML = next === 'world'
    ? '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
    : 'Wikidata · Natural Earth';
}

// ---- Labels over the 3D view -------------------------------------------
const tags = new Map();
const point = new THREE.Vector3();
/** Place labels by priority; a label that would cover another waits. */
function layout(items, camera, limit) {
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  const used = [];
  const kept = new Set();
  for (const item of items) {
    if (kept.size >= limit) break;
    point.copy(item.position).project(camera);
    if (point.z > 1 || Math.abs(point.x) > 1.05 || Math.abs(point.y) > 1.05) continue;
    let node = tags.get(item.key);
    if (!node) {
      node = item.draw();
      node.classList.add('tag');
      $('labels').append(node);
      node.size = [node.offsetWidth, node.offsetHeight];
      tags.set(item.key, node);
    }
    const [w, h] = node.size;
    const left = (point.x + 1) / 2 * width - w / 2, topEdge = (1 - point.y) / 2 * height - h - 6;
    if (topEdge < 66 || used.some(([l, t, r, b]) => left < r && left + w > l && topEdge < b && topEdge + h > t)) continue;
    used.push([left - 4, topEdge - 3, left + w + 4, topEdge + h + 3]);
    node.style.transform = `translate(${left.toFixed(1)}px, ${topEdge.toFixed(1)}px)`;
    kept.add(item.key);
  }
  for (const [key, node] of tags) node.style.visibility = kept.has(key) ? '' : 'hidden';
}

function mapItems() {
  return map.pins
    .filter(({ campus }) => !lens || campus.owner === lens)
    .map((pin) => ({ ...pin, weight: pin.campus === map.picked ? Infinity : pin.campus.summary?.[0] ?? pin.campus.summary?.buildings ?? 0 }))
    .sort((a, b) => b.weight - a.weight)
    .map(({ campus, position }) => ({
      key: `${campus.id}${campus === map.picked ? '*' : ''}`,
      position: position.clone().setY(position.y + 2.3),
      draw() {
        const node = make('div', { className: `banner${campus === map.picked ? ' on' : ''}` },
          make('b', { textContent: campus.summary?.buildings ?? '–' }), campus.label);
        node.style.setProperty('--c', OWNERS[campus.owner].color);
        return node;
      },
    }));
}
let mapLabels = [];
const placeItems = () => world.places
  .map((place) => ({ place, d: Math.hypot(place.x - walker.x, place.y - walker.y) }))
  .filter(({ d }) => d < 170)
  .sort((a, b) => a.d - b.d)
  .slice(0, 14)
  .map(({ place }) => ({
    key: `${place.name}${place.x}`,
    position: new THREE.Vector3(place.x, place.height, -place.y),
    draw: () => make('div', { className: 'sign', textContent: place.name }),
  }));

// ---- Map: find and pick a campus ---------------------------------------
const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f’']/g, '').toLowerCase();
function drawResults() {
  const words = plain($('search').value).split(/\s+/).filter(Boolean);
  const found = campuses.filter((c) => (!lens || c.owner === lens) && words.every((w) => plain(`${c.short} ${c.name} ${c.state}`).includes(w)));
  if (words.length === 1) found.sort((a, b) => (plain(b.short) === words[0]) - (plain(a.short) === words[0]));
  $('results').replaceChildren(...(found.length ? found.map((campus) => {
    const button = make('button', { type: 'button', onclick: () => pick(campus) }, dot(campus.owner), make('span', { textContent: campus.name }), make('em', { textContent: campus.short }), make('small', { textContent: campus.state }));
    return make('li', {}, button);
  }) : [make('li', { className: 'none', textContent: 'No campus matches.' })]));
}
function setLens(owner) {
  lens = lens === owner ? '' : owner;
  map.setLens(lens);
  for (const button of $('lens').children) button.setAttribute('aria-pressed', String(button.value === lens));
  mapLabels = mapItems();
  drawResults();
}
function pick(campus, { quiet = false } = {}) {
  map.pick(campus);
  mapLabels = mapItems();
  document.body.classList.toggle('picked', Boolean(campus));
  $('card').hidden = !campus;
  if (!campus) { map.home(); return; }
  const s = campus.summary;
  const stat = (name, value) => make('div', {}, make('dt', { textContent: name }), make('dd', { textContent: value }));
  const rows = s ? [['Buildings', s.buildings], ['Roads, paths', `${s.pathKm} km`], ['Learning', s.learn], ['Living', s.live], ['Food', s.eat], ['Worship', s.worship], ['Health', s.health], ['Money', s.money], ['Sport', s.pitches]].filter(([, v], i) => i < 2 || v) : [];
  $('card').replaceChildren(
    make('button', { type: 'button', className: 'act close', ariaLabel: 'Close', onclick: () => pick(null) }, icon('close')),
    make('div', {}, make('h1', { textContent: campus.name }), make('p', { className: 'where' }, dot(campus.owner), `${OWNERS[campus.owner].name} · ${campus.state}`)),
    rows.length ? make('dl', { className: 'stats' }, ...rows.map((row) => stat(...row))) : null,
    s && s.buildings < 25 ? make('p', { className: 'note', textContent: 'Few buildings here are on OpenStreetMap yet.' }) : null,
    campus.approx ? make('p', { className: 'note', textContent: 'Location is approximate.' }) : null,
    make('button', { type: 'button', className: 'enter', disabled: !s, onclick: () => enter(campus) }, s ? 'Enter campus' : 'Not mapped yet', icon('go')),
  );
  if (!quiet && !touch) $('card').querySelector('.enter').focus({ preventScroll: true });
}

// ---- World -------------------------------------------------------------
async function enter(campus, at) {
  status(`Loading ${campus.label}`);
  let data;
  try {
    data = await loadWorld(campus.id);
  } catch {
    status('This campus did not load. Check the connection and try again.');
    return showMap(campus);
  }
  walker.leave();
  world?.dispose();
  world = createWorld(data, { touch });
  current = campus;
  saved.set(campus.id);
  setMode('world');
  walker.enter(world, at);
  if (at?.[2] !== undefined) walker.place(at[0], at[1], at[2]);
  $('title-name').textContent = campus.label;
  document.title = `${campus.label} · Cooperate Campus NG`;
  $('places').hidden = true;
  $('place-search').value = '';
  tick();
  drawPlaces();
  resize();
  status();
}
function showMap(campus = null) {
  walker.leave();
  world?.dispose();
  world = null;
  current = null;
  setMode('map');
  $('title-name').textContent = document.title = 'Cooperate Campus NG';
  history.replaceState(null, '', location.pathname + location.search);
  resize();
  pick(campus, { quiet: true });
  map.snap();
}
function drawPlaces() {
  const words = plain($('place-search').value).split(/\s+/).filter(Boolean);
  const found = world.places
    .filter((p) => words.every((w) => plain(`${p.name} ${p.kind}`).includes(w)))
    .map((p) => ({ ...p, d: Math.hypot(p.x - walker.x, p.y - walker.y) }))
    .sort((a, b) => a.d - b.d);
  $('place-list').replaceChildren(...(found.length ? found.map((p) => make('li', {}, make('button', {
    type: 'button', onclick: () => { walker.place(p.x, p.y); if (innerWidth < 760) $('places').hidden = true; },
  }, make('span'), make('span', { textContent: p.name }), make('em', { textContent: `${Math.round(p.d)} m` }), make('small', { textContent: p.kind })))) : [make('li', { className: 'none', textContent: world.places.length ? 'No place matches.' : 'No named places are mapped here yet.' })]));
}
function tick() {
  const now = new Date();
  const [hour, minute] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit' }).format(now).split(':').map(Number);
  $('clock').textContent = new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(now);
  const forced = Number(new URLSearchParams(location.search).get('hour') ?? NaN);
  world?.setHour(Number.isFinite(forced) ? forced : hour + minute / 60);
}

// ---- Link to an exact spot: #campus=unilag&at=x,y,yaw ------------------
function readLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  const wanted = plain(params.get('campus') ?? '');
  const campus = wanted && campuses.find((c) => plain(c.id) === wanted || plain(c.short) === wanted);
  const at = (params.get('at') ?? '').split(',').map(Number);
  return { campus, at: at.length >= 2 && at.every(Number.isFinite) ? at : undefined };
}
function writeLink() {
  if (mode !== 'world') return;
  history.replaceState(null, '', `#campus=${(current.short || current.id).toLowerCase()}&at=${walker.x.toFixed(0)},${walker.y.toFixed(0)},${walker.yaw.toFixed(2)}`);
}

// ---- Pointer -----------------------------------------------------------
const stage = $('stage');
const pointers = new Map();
let travelled = 0;
stage.addEventListener('pointerdown', (event) => { pointers.set(event.pointerId, [event.clientX, event.clientY]); stage.setPointerCapture(event.pointerId); travelled = 0; document.activeElement?.blur?.(); });
stage.addEventListener('pointermove', (event) => {
  const last = pointers.get(event.pointerId);
  if (!last) return;
  const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const before = pointers.size === 2 ? spread() : 0;
  const dx = event.clientX - last[0], dy = event.clientY - last[1];
  pointers.set(event.pointerId, [event.clientX, event.clientY]);
  travelled += Math.abs(dx) + Math.abs(dy);
  const view = mode === 'world' ? walker : map;
  if (pointers.size === 2) view.zoom(before / Math.max(1, spread()));
  else if (mode === 'world') walker.look(dx, dy);
  else if (mode === 'map') map.drag(dx, dy, innerHeight);
});
const release = (event) => {
  const tapped = pointers.delete(event.pointerId) && travelled < 8 && event.type === 'pointerup' && mode === 'map';
  if (!tapped) return;
  let best = null;
  for (const { campus, position } of map.pins) {
    if (lens && campus.owner !== lens) continue;
    point.copy(position).setY(position.y + 2.2).project(map.camera);
    const d = Math.hypot((point.x + 1) / 2 * innerWidth - event.clientX, (1 - point.y) / 2 * innerHeight - event.clientY);
    if (d < 34 && (!best || d < best.d)) best = { d, campus };
  }
  if (best) pick(best.campus);
};
stage.addEventListener('pointerup', release);
stage.addEventListener('pointercancel', release);
stage.addEventListener('wheel', (event) => { event.preventDefault(); (mode === 'world' ? walker : map)?.zoom(Math.exp(event.deltaY * 0.0012)); }, { passive: false });

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  for (const camera of [map.camera, walker.camera]) { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  // Keep the picked place clear of the panel that covers part of the screen.
  const wide = innerWidth > 760;
  map.camera.setViewOffset(innerWidth, innerHeight, wide ? -120 : 0, wide ? 0 : innerHeight * 0.2, innerWidth, innerHeight);
}

let last = performance.now(), beat = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (document.hidden || mode === 'loading') return;
  if (mode === 'world') {
    walker.update(dt);
    renderer.render(world.scene, walker.camera);
    layout(placeItems(), walker.camera, 7);
  } else {
    map.update(dt);
    renderer.render(map.scene, map.camera);
    layout(mapLabels, map.camera, innerWidth < 760 ? 14 : 34);
  }
  if ((beat += dt) > 1) { beat = 0; writeLink(); }
}

async function start() {
  await document.fonts.load('600 40px "Bricolage Grotesque Variable"').catch(() => {});
  const directory = await loadDirectory();
  campuses = directory.campuses;
  map = createMap(directory);
  walker = createWalker($('stick'));
  mapLabels = mapItems();
  for (const [key, owner] of Object.entries(OWNERS)) {
    const button = make('button', { type: 'button', value: key, onclick: () => setLens(key) }, dot(key), owner.name);
    button.setAttribute('aria-pressed', 'false');
    $('lens').append(button);
  }
  $('search').addEventListener('input', drawResults);
  $('place-search').addEventListener('input', drawPlaces);
  $('open-places').addEventListener('click', () => { $('places').hidden = !$('places').hidden; if (!$('places').hidden) drawPlaces(); });
  $('reset').addEventListener('click', () => { const was = current; saved.set(null); showMap(was); });
  $('title').addEventListener('click', () => { if (mode === 'world') walker.place(...world.start, 0); else pick(null); });
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (mode === 'world') $('places').hidden = true;
    else pick(null);
  });
  addEventListener('resize', resize);
  const globe = import.meta.env.VITE_GLOBE_URL;
  if (globe) { $('special').href = globe; $('special').hidden = false; }
  drawResults();
  setInterval(tick, 20000);
  tick();

  const link = readLink();
  const campus = link.campus || campuses.find((c) => c.id === saved.get());
  if (campus?.summary) await enter(campus, link.at);
  else { showMap(link.campus || null); status(); }
  requestAnimationFrame(frame);
}
start().catch((error) => { console.error(error); status('The app did not load. Refresh to try again.'); });
