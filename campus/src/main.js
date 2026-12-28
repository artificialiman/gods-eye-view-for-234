import * as THREE from 'three';
import './style.css';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SERVICES, OWNERS, loadDirectory, loadWorld } from './data.js';
import { createMap } from './map.js';
import { createWorld } from './world.js';
import { createHall } from './hall.js';
import { homeOf, structure } from './structure.js';
import { createWalker } from './walker.js';
import { createCamera } from './camera.js';
import { snaps } from './snaps.js';
import { clock, createMedia, gatePhoto, photoUrl } from './media.js';
import { createRecorder } from './recorder.js';
import { account } from './account.js';
import { createTimeline } from './timeline.js';
import { COURSES, LAYERS, layerFor, profile } from './profile.js';
import { say, watchNetwork } from './network.js';
import { createFinds } from './finds.js';
import { createTour } from './tour.js';
import { hasGate } from './gates.js';
import { FINDS, found, hiddenAt, loadFinds, resultsAt } from './bienvenue/finds.js';
import { welcomeAt } from './bienvenue/welcome.js';
import { record } from './bienvenue/record.js';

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
const fill = (node, ...children) => node.replaceChildren(...children.filter(Boolean));
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.innerHTML = `<use href="#i-${name}"></use>`;
  return svg;
};
const dot = (owner) => { const node = make('span', { className: 'dot' }); node.style.setProperty('--c', OWNERS[owner].color); return node; };
const status = (text = '') => { $('status').textContent = text; };

// Without 3D the campus still works: places, timeline and camera need no drawing.
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('stage'), antialias: !touch, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = !touch;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
} catch (error) {
  console.warn('No 3D on this device', error);
}

// Contact shading and night glow on desktop; phones draw the scene directly.
const plain3d = !renderer || touch || new URLSearchParams(location.search).has('plain');
const composer = plain3d ? null : new EffectComposer(renderer, new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 }));
let passes = null;
function draw(scene, camera, glow) {
  if (!composer) { renderer.render(scene, camera); return; }
  if (!passes) {
    passes = { render: new RenderPass(scene, camera), shade: new GTAOPass(scene, camera, innerWidth, innerHeight), bloom: new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0, 0.5, 0.85) };
    // Sky, clouds and stars are not surfaces: leave them out of contact shading.
    const hide = passes.shade.overrideVisibility ?? passes.shade._overrideVisibility;
    const key = passes.shade.overrideVisibility ? 'overrideVisibility' : '_overrideVisibility';
    const back = key.replace('override', 'restore');
    const show = passes.shade[back];
    let hidden = [];
    passes.shade[key] = function () {
      hide.call(this);
      hidden = [];
      this.scene.traverse((o) => { if (o.userData.far && o.visible) { o.visible = false; hidden.push(o); } });
    };
    passes.shade[back] = function () { show.call(this); for (const o of hidden) o.visible = true; };
    passes.shade.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 });
    for (const pass of [passes.render, passes.shade, passes.bloom, new OutputPass()]) composer.addPass(pass);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(innerWidth, innerHeight);
  }
  for (const pass of [passes.render, passes.shade]) { pass.scene = scene; pass.camera = camera; }
  passes.bloom.strength = glow * 0.5;
  passes.bloom.enabled = glow > 0.05;
  composer.render();
}

let map, walker, sections = [], hall = null, near = null, outside = null, institutions = [], service = '';
let world = null, current = null, campuses = [], lens = '';
let finds = null, tour = null, at3d = null, papers = [], results = [], gateView = null;
let mode = 'loading', layer = '3d', camera = null, timeline = null, media = null, recorder = null;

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
  if (service) return institutions.filter((i) => i.group === service).map((place) => ({
    key: `i${place.index}${place === map.place ? '*' : ''}`,
    position: place.position,
    draw() {
      const node = make('div', { className: `banner${place === map.place ? ' on' : ''}` }, make('b'), place.name);
      node.style.setProperty('--c', SERVICES[service].color);
      return node;
    },
  }));
  return map.pins
    .filter(({ campus }) => !lens || campus.owner === lens)
    .map((pin) => ({ ...pin, weight: pin.campus === map.picked ? Infinity : pin.campus.summary?.[0] ?? pin.campus.summary?.buildings ?? 0 }))
    .sort((a, b) => b.weight - a.weight)
    .map(({ campus, position }) => ({
      key: `${campus.id}${campus === map.picked ? '*' : ''}`,
      position: position.clone().setY(position.y + 2.3),
      draw() {
        const node = make('div', { className: `banner${campus === map.picked ? ' on' : ''}` },
          make('b', { textContent: campus.summary?.buildings > 4 ? campus.summary.buildings : '' }), campus.label);
        node.style.setProperty('--c', OWNERS[campus.owner].color);
        return node;
      },
    }));
}
let mapLabels = [];
const placeItems = () => world.places
  .map((place) => ({ place, d: Math.hypot(place.x - walker.x, place.y - walker.y) }))
  .filter(({ d, place }) => d < 190 && d > (place.door ? 34 : 6) && !(finds.sign && Math.hypot(place.x - finds.sign.x, place.y - finds.sign.y) < 30))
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
  if (service) {
    const found = institutions.filter((i) => i.group === service && words.every((w) => plain(`${i.name} ${i.state}`).includes(w)));
    $('results').replaceChildren(...(found.length ? found.map((place) => {
      const mark = make('span', { className: 'dot' });
      mark.style.setProperty('--c', SERVICES[service].color);
      return make('li', {}, make('button', { type: 'button', onclick: () => pickPlace(place) }, mark, make('span', { textContent: place.name }), make('em'), make('small', { textContent: place.state })));
    }) : [make('li', { className: 'none', textContent: 'None matches.' })]));
    return;
  }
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
function setService(group) {
  service = group;
  map.setService(group ? institutions.filter((i) => i.group === group) : null, group && SERVICES[group].color);
  $('lens').hidden = Boolean(group);
  $('search').value = '';
  $('search').placeholder = group ? 'Name or state' : 'Campus or state';
  pick(null);
  drawResults();
}
function pickPlace(place) {
  map.focus(place);
  mapLabels = mapItems();
  document.body.classList.add('picked');
  $('card').hidden = false;
  const mark = make('span', { className: 'dot' });
  mark.style.setProperty('--c', SERVICES[place.group].color);
  const [distance, campus] = map.pins.reduce((best, { campus: c }) => {
    const d = Math.hypot((c.lon - place.lon) * 109.9, (c.lat - place.lat) * 110.57);
    return d < best[0] && c.summary?.buildings > 4 ? [d, c] : best;
  }, [Infinity, null]);
  fill($('card'),
    make('button', { type: 'button', className: 'act close', ariaLabel: 'Close', onclick: () => pick(null) }, icon('close')),
    make('div', {}, make('h1', { textContent: place.name }), make('p', { className: 'where' }, mark, `${SERVICES[place.group].name} · ${place.state}`)),
    make('a', { className: 'enter', href: `https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lon}#map=18/${place.lat}/${place.lon}`, target: '_blank', rel: 'noopener' }, 'Directions', icon('go')),
    campus ? make('button', { type: 'button', className: 'act', onclick: () => { setService(''); $('service').value = ''; pick(campus); } }, `${campus.label}, ${Math.round(distance)} km`) : null,
  );
}
function pick(campus, { quiet = false } = {}) {
  map.pick(campus);
  mapLabels = mapItems();
  document.body.classList.toggle('picked', Boolean(campus));
  $('card').hidden = !campus;
  if (!campus) { map.home(); return; }
  const s = campus.summary;
  const stat = (name, value) => make('div', {}, make('dt', { textContent: name }), make('dd', { textContent: value }));
  const ready = s?.buildings > 4;
  const rows = ready ? [['Buildings', s.buildings], ['Roads, paths', `${s.pathKm} km`], ['Learning', s.learn], ['Living', s.live], ['Food', s.eat], ['Worship', s.worship], ['Health', s.health], ['Money', s.money], ['Sport', s.pitches]].filter(([, v], i) => i < 2 || v) : [];
  fill($('card'),
    make('button', { type: 'button', className: 'act close', ariaLabel: 'Close', onclick: () => pick(null) }, icon('close')),
    make('div', {}, make('h1', { textContent: campus.name }), make('p', { className: 'where' }, dot(campus.owner), `${OWNERS[campus.owner].name} · ${campus.state}`)),
    rows.length ? make('dl', { className: 'stats' }, ...rows.map((row) => stat(...row))) : null,
    ready && s.buildings < 25 ? make('p', { className: 'note', textContent: 'Few buildings here are on OpenStreetMap yet.' }) : null,
    ready && !s.outlined ? make('p', { className: 'note', textContent: 'Campus boundary is estimated.' }) : null,
    campus.approx ? make('p', { className: 'note', textContent: 'Location is approximate.' }) : null,
    make('button', { type: 'button', className: 'enter', disabled: !ready, onclick: () => (profile.get() ? enter(campus) : join(campus)) }, ready ? 'Enter campus' : 'Not mapped yet', icon('go')),
  );
  if (!quiet && !touch) $('card').querySelector('.enter').focus({ preventScroll: true });
}

// ---- Onboarding: the answers choose the campus, the start and the layer ---
function join(campus) {
  const known = profile.get();
  const course = make('input', { name: 'course', autocomplete: 'off', maxLength: 90, required: true, value: known?.course ?? '' });
  course.setAttribute('list', 'courses');
  const opens = layerFor(known);
  const form = make('form', { className: 'join', onsubmit: async (event) => {
    event.preventDefault();
    profile.set({ ...known, campus: campus.id, course: course.value.trim(), opens: new FormData(form).get('opens') });
    if (event.submitter?.value === 'google') {
      try { await account.signIn(); return; } catch { notice('Google sign-in did not open. You can sign in later.', 'off'); }
    }
    enter(campus);
  } },
    make('label', { className: 'ask' }, 'Course of study', course),
    make('datalist', { id: 'courses' }, ...COURSES.map((name) => new Option(name, name))),
    make('fieldset', {}, make('legend', { textContent: 'Open on' }), ...Object.entries(LAYERS).map(([key, name]) => make('label', {},
      make('input', { type: 'radio', name: 'opens', value: key, checked: key === opens }), name))),
    account.on && !account.known ? make('button', { className: 'enter', value: 'google' }, 'Continue with Google', icon('go')) : null,
    make('button', { className: account.on && !account.known ? 'act' : 'enter' }, account.on && !account.known ? 'Enter without an account' : 'Enter campus', icon('go')));
  document.body.classList.add('picked');
  $('card').hidden = false;
  fill($('card'),
    make('button', { type: 'button', className: 'act close', ariaLabel: 'Close', onclick: () => pick(campus) }, icon('close')),
    make('div', {}, make('h1', { textContent: campus.label }), make('p', { className: 'where' }, dot(campus.owner), campus.name)), form);
  if (!touch) course.focus({ preventScroll: true });
}

// ---- Layers: 3D, timeline, media ----------------------------------------
function setLayer(next) {
  if (next === '3d' && !renderer) next = 'timeline';
  layer = next;
  document.body.dataset.layer = next;
  for (const button of $('layers').children) button.setAttribute('aria-pressed', String(button.value === next));
  shoot(false);
  if (next === 'camera') media.draw(); else media.leave();
  if (next === 'timeline' && current) timeline.draw();
}
/** The viewfinder opens over the media wall, only when asked for. */
function shoot(open) {
  $('camera').hidden = !open;
  if (open) { listSnapPlaces(); camera.start(); } else camera.stop();
}
function showTape() {
  $('taping').hidden = !recorder.row;
  $('taping').classList.toggle('paused', recorder.paused);
  if (recorder.row) $('tape-time').textContent = clock(recorder.seconds);
}
function listSnapPlaces() {
  const from = at();
  const steps = (p) => Math.min(...[p, p.door ?? p].map(({ x, y }) => Math.hypot(x - from.x, y - from.y)));
  const near = [...world.places].sort((a, b) => steps(a) - steps(b));
  $('snap-place').replaceChildren(...near.map((place) => new Option(place.name, world.places.indexOf(place))), new Option('Somewhere else on campus', ''));
}
async function keepSnap(blob) {
  const place = world.places[$('snap-place').value || -1];
  await snaps.add({ campus: current.id, time: Date.now(), place: place?.name ?? '', x: place?.x, y: place?.y, blob });
  media.open('wall', 'snaps');
  setLayer('camera');
}
// ---- Network ----------------------------------------------------------
let noticeEnds;
function notice(text, band) {
  $('notice').textContent = text;
  $('notice').dataset.band = band;
  clearTimeout(noticeEnds);
  noticeEnds = setTimeout(() => { $('notice').textContent = ''; }, 6000);
}
function showSpeed({ band, mbps, delay }) {
  const text = band === 'off' ? 'Offline' : say(mbps);
  $('network').dataset.band = band;
  $('speed').textContent = text;
  $('network').title = band === 'off' ? 'No connection' : `${text}, ${delay} ms delay. Press to measure again.`;
  $('network').ariaLabel = `Network speed: ${text}`;
}

// ---- World -------------------------------------------------------------
async function enter(campus, at) {
  status(`Loading ${campus.label}`);
  let data, book;
  try {
    [data, book, papers, gateView] = await Promise.all([loadWorld(campus.id), loadFinds(), welcomeAt(campus.id), gatePhoto(campus.id)]);
  } catch {
    status('This campus did not load. Check the connection and try again.');
    return showMap(campus);
  }
  walker.leave();
  hall?.dispose();
  hall = null;
  world?.dispose();
  world = createWorld(data, { touch, renderer });
  sections = structure(world.places);
  current = campus;
  saved.set(campus.id);
  const mine = profile.get()?.campus === campus.id ? profile.get() : null;
  results = resultsAt(campus.id, book);
  finds = createFinds({ campus, world, halls: world.places.filter((p) => isHall(p) && reachable(p)), rows: hiddenAt(campus.id, book), results, found: found.at(campus.id) });
  if (mine) account.save({ ...mine, faculty: homeOf(mine.course, world.places)?.name }).catch(() => notice('Your account was not updated. The campus still works.', 'fair'));
  tour = createTour({ campus, world, finds, home: mine && homeOf(mine.course, world.places) });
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
  // Everyone arrives at the main gate, unless a link names an exact spot.
  $('found').hidden = true;
  if (!at) { walker.place(tour.begin.x, tour.begin.y, tour.begin.look); walker.look(0, -48); showWelcome(); }
  media.open('wall');
  setLayer(at ? '3d' : layerFor(profile.get()));
}
function showMap(campus = null) {
  setLayer('3d');
  walker.leave();
  hall?.dispose();
  hall = null;
  $('door').hidden = true;
  world?.dispose();
  world = finds = tour = null;
  current = null;
  $('guide').hidden = true;
  setMode('map');
  $('title-name').textContent = document.title = 'Cooperate Campus NG';
  relink(location.pathname + location.search);
  resize();
  pick(campus, { quiet: true });
  map.snap();
}
function drawPlaces() {
  const words = plain($('place-search').value).split(/\s+/).filter(Boolean);
  const nodes = [];
  for (const [title, rows] of sections) {
    const found = rows.filter(({ place }) => words.every((w) => plain(`${place.name} ${place.unit ?? ''} ${title}`).includes(w)));
    if (!found.length) continue;
    nodes.push(make('li', { className: 'head', textContent: title }));
    for (const { place, depth, label } of found) {
      const button = make('button', { type: 'button', onclick: () => { goTo(place); if (innerWidth < 760) $('places').hidden = true; } },
        make('span'), make('span', { textContent: label && !words.length ? label : place.name }), make('em', { textContent: `${Math.round(Math.hypot(place.x - at().x, place.y - at().y))} m` }));
      const item = make('li', {}, button);
      item.style.setProperty('--depth', words.length ? 0 : depth);
      nodes.push(item);
    }
  }
  $('place-list').replaceChildren(...(nodes.length ? nodes : [make('li', { className: 'none', textContent: world.places.length ? 'No place matches.' : 'No named places are mapped here yet.' })]));
}
const at = () => outside ?? walker;
function goTo(place) {
  leaveHall();
  if (place.door) walker.place(place.door.x + Math.sin(place.door.look) * 7, place.door.y - Math.cos(place.door.look) * 7, place.door.look);
  else walker.place(place.x, place.y);
}

// ---- Lecture halls -----------------------------------------------------
const isHall = (p) => p.door && /lecture|theatre|auditorium|\b[a-z]?lt\b|classroom|facult|depart|convocation|multipurpose|seminar/i.test(p.name);
// Some doors on the map are shut in by the next building.
const reachable = ({ door }) => { const [x, y] = world.free(door.x, door.y); return Math.hypot(x - door.x, y - door.y) < 6; };
function enterHall(place) {
  outside = { x: walker.x, y: walker.y, yaw: walker.yaw, door: place.door };
  walker.leave();
  hall = createHall({ name: place.name, unit: place.unit === 'Shared' ? 'Shared hall' : place.unit, size: Math.min(900, Math.max(180, place.size)) });
  walker.enter(hall);
  walker.place(...hall.start, Math.PI);
  finds.enter(place, hall);
  $('found').hidden = true;
}
function leaveHall() {
  if (!hall) return;
  walker.leave();
  finds.leave(hall);
  hall.dispose();
  hall = null;
  const { door } = outside;
  outside = null;
  walker.enter(world);
  walker.place(door.x, door.y, door.look + Math.PI);
}

// ---- What waits on the way: papers at the gate, finds in halls, results ---
const linkTo = (text, href) => make('a', { className: 'enter', href, target: '_blank', rel: 'noopener' }, text, icon('go'));
function showPanel(...nodes) {
  $('places').hidden = true;
  $('found').hidden = false;
  fill($('found'), make('button', { type: 'button', className: 'act close', ariaLabel: 'Close', onclick: () => { $('found').hidden = true; } }, icon('close')), ...nodes);
}
function showWelcome() {
  showPanel(make('h1', { textContent: `Welcome to ${current.label}` }),
    gateView && make('figure', { className: 'gate' }, make('img', { src: photoUrl(gateView), alt: `The gate of ${current.name}` }),
      make('figcaption', {}, make('a', { href: gateView.page, target: '_blank', rel: 'noopener', textContent: `Photo: ${gateView.by}, ${gateView.licence}` }))),
    make('ul', { className: 'papers' }, ...papers.map(({ key, title, by, url }) => make('li', { className: key }, url
      ? make('a', { href: url, target: '_blank', rel: 'noopener' }, make('span', { textContent: title }), make('small', { textContent: by }))
      : make('div', {}, make('span', { textContent: title }), make('small', { textContent: 'No free copy found yet' }))))),
    tour.stop ? make('button', { type: 'button', className: 'enter', onclick: () => { $('found').hidden = true; } }, 'Start tour', icon('go')) : null,
    make('p', { className: 'note', textContent: `${world.gate?.mapped ? '' : 'Gate position is estimated from the roads. '}Buildings stand where the map puts them; their fronts are not exact.${hasGate(current.id) ? ' This gate is modelled from the photo.' : ''}` }));
}
function showFind(row) {
  const keep = make('button', { type: 'button', className: 'act', onclick: () => { keep.textContent = record.set(row, 'saved') ? 'Saved' : 'Not saved: storage is blocked'; keep.disabled = true; } }, 'Save to Bienvenue');
  showPanel(make('p', { className: 'where', textContent: FINDS[row.kind] }), make('h1', { textContent: row.title }),
    make('p', { textContent: [row.by, row.where].filter(Boolean).join(' · ') }), make('p', { textContent: row.who }),
    make('p', { className: 'dates', textContent: row.on ? new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'full' }).format(Date.parse(row.on) + 432e5) : row.kind === 'exam' ? 'Test date not published' : 'No closing date published' }),
    linkTo('Open official page', row.url), keep);
}
function showResults() {
  showPanel(make('h1', { textContent: 'Highlights' }), ...results.map((row) => make('article', { className: 'result' },
    make('h2', { textContent: row.title }), row.mine ? make('p', { className: 'dates', textContent: `${current.label}: ${row.mine}` }) : null, make('p', { textContent: row.text }),
    make('p', { className: 'note' }, row.licence ? `Video licence: ${row.licence}. ` : 'Video licence: none yet, so no footage is shown. ', make('a', { href: row.source, target: '_blank', rel: 'noopener', textContent: 'Source' })))));
}
function useNear() {
  const { what, item } = at3d;
  if (what === 'papers') showWelcome();
  else if (what === 'board') showResults();
  else { finds.take(item); found.add(current.id, item.row.id); tour.taken(item.row); showFind(item.row); }
}
function goNext() {
  const { stop } = tour;
  if (!stop) return;
  $('found').hidden = true;
  if (stop.place) { goTo(stop.place); if (stop.hides && Math.hypot(stop.x - walker.x, stop.y - walker.y) > 8) walker.place(stop.x, stop.y, stop.place.door.look); }
  else { leaveHall(); walker.place(stop.x, stop.y, stop.look); }
  if (!stop.hides) tour.next();
}
function updateGuide() {
  if (!hall) tour.update(walker.x, walker.y);
  const { stop } = tour, hidden = hall ? finds.here(hall) : 0;
  $('guide').hidden = !(hidden || stop) || !$('found').hidden;
  $('guide-text').textContent = hall ? (hidden ? `${hidden} hidden in this hall` : `Next: ${stop?.name}`) : stop ? `${Math.round(tour.left / 10) * 10} m to ${stop.name}` : '';
  $('guide-go').hidden = Boolean(hidden) || !stop;
}
function useDoor() {
  if (at3d) return useNear();
  if (hall) leaveHall();
  else if (near) enterHall(near);
}
function updateDoor() {
  // Doors can stand side by side: the tour's own hall first, then the nearest.
  const steps = (p) => Math.hypot(p.door.x - walker.x, p.door.y - walker.y) - (p === tour.stop?.place ? 9 : 0);
  near = hall ? null : world.places.filter((p) => isHall(p) && Math.hypot(p.door.x - walker.x, p.door.y - walker.y) < 9).sort((a, b) => steps(a) - steps(b))[0] ?? null;
  const item = finds.near(walker.x, walker.y, hall);
  const papersNear = !hall && tour.stand && Math.hypot(tour.stand.x - walker.x, tour.stand.y - walker.y) < 4;
  at3d = item?.row ? { what: 'find', item } : !hall && !near && papersNear ? { what: 'papers' } : !near && item ? { what: 'board' } : null;
  if (at3d && !$('found').hidden && at3d.what !== 'find') at3d = null;
  if (at3d) {
    $('door').hidden = false;
    $('door-name').textContent = { find: 'Pick up', papers: 'Past questions, brochure, magazine', board: 'See highlights' }[at3d.what];
    return;
  }
  const text = hall ? 'Leave' : near ? `Enter ${near.name}` : '';
  $('door').hidden = !(near || hall?.atDoor(walker.x, walker.y));
  $('door-name').textContent = text;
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
const relink = (url) => { try { history.replaceState(null, '', url); } catch { /* framed page */ } };
function writeLink() {
  if (mode !== 'world') return;
  relink(`#campus=${(current.short || current.id).toLowerCase()}&at=${at().x.toFixed(0)},${at().y.toFixed(0)},${at().yaw.toFixed(2)}`);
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
  if (service) {
    let hit = null;
    for (const place of institutions) {
      if (place.group !== service) continue;
      point.copy(place.position).project(map.camera);
      const d = Math.hypot((point.x + 1) / 2 * innerWidth - event.clientX, (1 - point.y) / 2 * innerHeight - event.clientY);
      if (d < 34 && (!hit || d < hit.d)) hit = { d, place };
    }
    if (hit) pickPlace(hit.place);
    return;
  }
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
  renderer?.setSize(innerWidth, innerHeight, false);
  composer?.setSize(innerWidth, innerHeight);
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
  if (document.hidden || mode === 'loading' || !renderer) return;
  if (mode === 'world' && layer !== '3d') return;
  if (mode === 'world') {
    walker.update(dt);
    draw((hall ?? world).scene, walker.camera, hall ? 0 : world.dark);
    layout(hall ? [] : placeItems(), walker.camera, 6);
    finds.turn(dt);
    updateDoor();
    updateGuide();
  } else {
    map.update(dt);
    draw(map.scene, map.camera, 0);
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
  camera = createCamera({ $, status: notice, keep: keepSnap });
  recorder = createRecorder({ notice, changed: () => { showTape(); if (layer === 'camera') media.draw(); } });
  setInterval(() => { if (recorder.row) showTape(); }, 1000);
  media = createMedia({
    node: $('media'), make, fill, icon, notice, recorder, shoot: () => shoot(true),
    here: () => ({ campus: current, places: world?.places ?? [] }),
    visit: renderer && ((place) => { goTo(place); setLayer('3d'); }),
  });
  $('unshoot').addEventListener('click', () => shoot(false));
  $('taping').addEventListener('click', () => { media.open('record'); setLayer('camera'); });
  timeline = createTimeline({
    node: $('timeline'), make, fill, icon, notice,
    here: () => ({ campus: current, places: world?.places ?? [], institutions, campuses }),
    edit: () => { const was = current; showMap(was); join(was); },
    visit: renderer && ((place) => { goTo(place); setLayer('3d'); }),
  });
  for (const button of $('layers').children) button.addEventListener('click', () => { if (button.value !== layer || button.value === 'camera') { if (button.value === layer) media.open('wall'); setLayer(button.value); } });
  mapLabels = mapItems();
  for (const [key, owner] of Object.entries(OWNERS)) {
    const button = make('button', { type: 'button', value: key, onclick: () => setLens(key) }, dot(key), owner.name);
    button.setAttribute('aria-pressed', 'false');
    $('lens').append(button);
  }
  $('search').addEventListener('input', drawResults);
  $('place-search').addEventListener('input', drawPlaces);
  $('open-places').addEventListener('click', () => { $('found').hidden = true; $('places').hidden = !$('places').hidden; if (!$('places').hidden) drawPlaces(); });
  $('reset').addEventListener('click', () => { const was = current; saved.set(null); showMap(was); });
  $('title').addEventListener('click', () => { if (mode === 'world') { leaveHall(); walker.place(tour.begin.x, tour.begin.y, tour.begin.look); setLayer('3d'); } else pick(null); });
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (mode === 'world') $('places').hidden = $('found').hidden = true;
    else pick(null);
  });
  institutions = directory.institutions.map((i, index) => ({ ...i, index, ...map.locate(i.lon, i.lat) }));
  for (const [key, { name }] of Object.entries(SERVICES)) if (institutions.some((i) => i.group === key)) $('service').append(new Option(name, key));
  $('service').addEventListener('change', () => setService($('service').value));
  $('door').addEventListener('click', useDoor);
  $('guide-go').addEventListener('click', goNext);
  addEventListener('keydown', (event) => { if (event.code === 'KeyE' && mode === 'world' && layer === '3d' && !$('door').hidden && !event.target.matches?.('input')) useDoor(); });
  addEventListener('resize', resize);
  const globe = import.meta.env.VITE_GLOBE_URL;
  if (globe) { $('special').href = globe; $('special').hidden = false; }
  drawResults();
  setInterval(tick, 20000);
  tick();

  const link = readLink();
  const campus = link.campus || campuses.find((c) => c.id === profile.get()?.campus) || campuses.find((c) => c.id === saved.get());
  if (campus?.summary?.buildings > 4) await enter(campus, link.at);
  else { showMap(link.campus || null); status(); }
  requestAnimationFrame(frame);
  if (!renderer) {
    $('layers').querySelector('[value="3d"]').disabled = true;
    notice('This browser cannot draw 3D. Timeline and Media still work.', 'fair');
  }
  if (import.meta.env.PROD && 'serviceWorker' in navigator)
    navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(({ active }) => active.postMessage({ save: [location.origin + location.pathname, ...performance.getEntriesByType('resource').map((entry) => entry.name)] })).catch(() => { /* works online only */ });
  // Measured last, so the test never competes with the campus for the line.
  const again = watchNetwork({ show: showSpeed, notice });
  $('network').addEventListener('click', () => { $('speed').textContent = '…'; again(); });
}
start().catch((error) => { console.error(error); status('The app did not load. Refresh to try again.'); });
if (import.meta.env.DEV) window.campus = { get world() { return world; }, get walker() { return walker; }, get sections() { return sections; }, get campuses() { return campuses; }, get institutions() { return institutions; }, get tour() { return tour; }, get near() { return near; }, goTo, enter, useDoor, updateDoor, pick, setService, pickPlace };
