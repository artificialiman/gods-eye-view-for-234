import { classes } from './classes.js';
import { canRecord } from './recorder.js';
import { snaps } from './snaps.js';

/** The media layer: classes, snaps, photos of the campus and open lectures on one wall. */
const TABS = { all: 'All', classes: 'Classes', snaps: 'Snaps', photos: 'Photos', lectures: 'Lectures' };
const when = new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const clock = (seconds) => { const s = Math.max(0, Math.floor(seconds)), two = (n) => String(n).padStart(2, '0'); return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; };
const megabytes = (bytes) => `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;
const ENDS = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'video/webm': 'webm' };
const nameOf = (row) => `${[row.course, row.topic, new Date(row.time).toISOString().slice(0, 10)].filter(Boolean).join(' ').replace(/[^\p{L}\p{N}]+/gu, '-')}.${ENDS[row.type] ?? 'audio'}`;

const files = {};
const load = (path, none) => (files[path] ??= fetch(new URL(`data/media/${path}`, document.baseURI))
  .then((response) => { if (!response.ok) throw new Error(response.status); return response.json(); })
  .catch(() => { delete files[path]; return none; }));

/** A real photo of the campus's main gate, where one is openly licensed. */
export const gatePhoto = async (campus) => (await load('photos.json', { rows: {} })).rows[campus]?.find((photo) => photo.gate) ?? null;
export const photoUrl = (photo) => new URL(`data/media/${photo.file}`, document.baseURI).href;

export function createMedia({ node, make, fill, icon, notice, recorder, here, shoot, visit }) {
  let tab = 'all', page = 'wall', turn = 0, shown = [], player = null;
  const button = (text, onclick, className = 'act', ...more) => make('button', { type: 'button', className, onclick }, text, ...more);
  const note = (text) => make('p', { className: 'note', textContent: text });
  const out = (text, href) => make('a', { href, target: '_blank', rel: 'noopener' }, text);
  const go = (next) => { page = next; node.scrollTop = 0; draw(); };
  const link = (blob) => { const url = URL.createObjectURL(blob); shown.push(url); return url; };

  // ---- Cards on the wall -----------------------------------------------------
  const lessonCard = (row) => button('', () => go({ lesson: row }), 'tile lesson', make('b', { textContent: row.course }), make('span', { textContent: row.topic || 'Class recording' }),
    make('small', { textContent: `${when.format(row.time)} · ${row.seconds ? clock(row.seconds) : megabytes(row.bytes)}` }));
  const snapCard = (snap) => button('', () => go({ snap }), 'tile', make('img', { src: link(snap.blob), alt: '' }), make('span', { textContent: snap.place || 'Snap' }));
  const photoCard = (photo) => button('', () => go({ photo }), 'tile', make('img', { src: photoUrl(photo), width: photo.w, height: photo.h, loading: 'lazy', alt: photo.title }), make('small', { textContent: `Photo: ${photo.by}` }));
  const lectureCard = (row) => make('a', { className: 'tile lecture', href: row.url, target: '_blank', rel: 'noopener' }, make('b', { textContent: row.title }), make('span', { textContent: row.what }), make('small', { textContent: row.by }));

  async function wall({ campus }) {
    const [mine, kept, photos, lectures] = await Promise.all([
      classes.of(campus.id).catch(() => []), snaps.of(campus.id).catch(() => []),
      load('photos.json', { rows: {} }), load('lectures.json', { rows: [] })]);
    const cards = {
      classes: mine.filter((row) => row.id !== recorder.row?.id).map(lessonCard),
      snaps: kept.map(snapCard),
      photos: (photos.rows[campus.id] ?? []).map(photoCard),
      lectures: lectures.rows.map(lectureCard),
    };
    const empty = {
      classes: 'No classes yet. Record one, or add an audio file a course mate sent you.', snaps: 'No snaps yet.',
      photos: `No openly licensed photo of ${campus.label} is here yet.`, lectures: 'Lectures did not load. Check the connection.',
    };
    const rows = tab === 'all' ? Object.values(cards).flat() : cards[tab];
    return [
      make('header', {}, make('div', {}, make('h1', { textContent: 'Media' }), make('p', { textContent: campus.name }))),
      make('div', { className: 'adds' },
        button(recorder.row ? 'Back to recording' : 'Record a class', () => go('record'), 'enter', icon('mic')),
        button('Add snap', shoot, 'act', icon('cam')),
        make('label', { className: 'act file' }, make('input', { type: 'file', accept: 'audio/*,video/webm,.m4a,.webm', onchange: ({ target }) => { if (target.files[0]) go({ file: target.files[0] }); } }), 'Add audio file')),
      make('nav', { className: 'tabs', ariaLabel: 'Media' }, ...Object.entries(TABS).map(([key, name]) => {
        const each = button(name, () => { tab = key; draw(); }, '');
        each.setAttribute('aria-pressed', String(key === tab));
        return each;
      })),
      rows.length ? make('div', { className: 'wall' }, ...rows) : note(empty[tab]),
      cards.classes.length + cards.snaps.length ? note('Your classes and snaps are kept on this device only.') : null,
    ];
  }

  // ---- Recording -----------------------------------------------------------------
  const fields = (more, ...rest) => {
    const code = make('input', { name: 'course', required: true, maxLength: 60, autocomplete: 'off', placeholder: 'CSC 201' });
    const topic = make('input', { name: 'topic', maxLength: 90, autocomplete: 'off' });
    return make('form', { className: 'join', onsubmit: (event) => { event.preventDefault(); more({ course: code.value.trim(), topic: topic.value.trim() }, event.submitter); } },
      make('label', { className: 'ask' }, 'Course', code), make('label', { className: 'ask' }, 'Topic', topic), ...rest);
  };
  const back = (text = 'Media') => button(text, () => go('wall'), 'act back', icon('go'));
  function record({ campus }) {
    if (!recorder.row) return [back(), make('h1', { textContent: 'Record a class' }), canRecord()
      ? fields(async (about, press) => {
        press.disabled = true;
        try { await recorder.start({ campus: campus.id, ...about }); } catch (error) {
          notice(error.name === 'NotAllowedError' ? 'The microphone is not allowed here. Allow it in the browser.' : error.name === 'NotFoundError' ? 'No microphone was found.' : 'Recording could not start: no microphone or no storage.', 'off');
          press.disabled = false;
        }
      },
      make('label', { className: 'agree' }, make('input', { type: 'checkbox', required: true }), 'The lecturer allows this recording'),
      make('button', { className: 'enter' }, 'Start recording', icon('mic')),
      note('Keep this page open and the screen on; many phones stop the microphone when the screen locks. One hour is about 11 MB, or 22 MB on iPhone.'))
      : note('This browser cannot record sound. You can still add an audio file.')];
    const time = make('output', { className: 'time' }), bar = make('i'), size = make('p', { className: 'note' });
    const beat = () => {
      if (!time.isConnected || !recorder.row) return;
      time.textContent = clock(recorder.seconds);
      bar.style.transform = `scaleX(${recorder.level().toFixed(2)})`;
      size.textContent = `${megabytes(recorder.row.bytes)} saved on this device`;
      setTimeout(beat, 100);
    };
    requestAnimationFrame(beat);
    return [back(), make('h1', { textContent: recorder.row.course }), make('p', { textContent: recorder.row.topic }), time, make('div', { className: 'meter', ariaHidden: 'true' }, bar), size,
      make('div', { className: 'does' }, button(recorder.paused ? 'Resume' : 'Pause', () => recorder.pause()),
        button('Stop and keep', async () => { const row = await recorder.stop(); if (row) go({ lesson: row }); }, 'enter')),
      note('You can use the other layers while this records. Keep the screen on.')];
  }
  const adding = ({ campus }, file) => [back(), make('h1', { textContent: 'Add a class' }), note(`${file.name} · ${megabytes(file.size)}`),
    fields(async (about, press) => {
      press.disabled = true;
      const row = { id: crypto.randomUUID(), campus: campus.id, ...about, time: file.lastModified || Date.now(), type: (file.type || 'audio/mp4').split(';')[0], seconds: 0, bytes: file.size, state: 'kept' };
      try { await classes.add(row, file); go({ lesson: row }); } catch { notice('Not added: this browser has no storage left, or blocks it.', 'off'); press.disabled = false; }
    }, make('button', { className: 'enter' }, 'Add to classes', icon('go')))];

  // ---- One thing, opened --------------------------------------------------------------
  async function lesson(row) {
    const blob = await classes.sound(row), file = new File([blob], nameOf(row), { type: row.type }), url = link(blob);
    player = make('audio', { controls: true, src: url, preload: 'metadata' });
    // Sound recorded in pieces has no length written in it: reading to the end finds it.
    player.addEventListener('loadedmetadata', () => { if (player.duration === Infinity) { const mine = player; mine.addEventListener('durationchange', () => { mine.currentTime = 0; }, { once: true }); mine.currentTime = 1e7; } }, { once: true });
    player.addEventListener('error', () => notice('This browser cannot play this file. Save it and open it in another player.', 'off'));
    const speeds = [1, 1.25, 1.5, 2].map((rate) => { const each = button(`${rate}×`, () => { player.playbackRate = rate; speeds.forEach((s) => s.setAttribute('aria-pressed', String(s === each))); }); each.setAttribute('aria-pressed', String(rate === 1)); return each; });
    const save = make('a', { className: 'act', href: url, download: file.name }, 'Save file');
    let sends = false;
    try { sends = navigator.canShare?.({ files: [file] }); } catch { /* saving still works */ }
    return [back(), make('h1', { textContent: row.course }), make('p', { textContent: row.topic }),
      make('p', { className: 'note', textContent: [when.format(row.time), row.seconds ? clock(row.seconds) : null, megabytes(row.bytes)].filter(Boolean).join(' · ') }),
      row.state === 'recording' ? note('This recording was cut off. Everything up to the last few seconds is here.') : null,
      player, make('div', { className: 'tabs', role: 'group', ariaLabel: 'Speed' }, ...speeds),
      make('div', { className: 'does' },
        sends ? button('Send to students', async () => { try { await navigator.share({ files: [file], title: row.course }); } catch (error) { if (error.name !== 'AbortError') notice('Sending did not open. Save the file and send it.', 'off'); } }, 'enter', icon('go')) : null,
        save, remover('Delete', () => classes.remove(row.id)))];
  }
  /** Asks once more on the same button, since nothing else holds a copy. */
  function remover(text, act) {
    const each = button(text, async () => {
      if (!each.dataset.sure) { each.dataset.sure = 1; each.textContent = 'Delete for good?'; return; }
      await act().catch(() => {}); go('wall');
    });
    return each;
  }
  const snapPage = (snap) => {
    const { places } = here(), place = places.find((p) => p.name === snap.place && p.x === snap.x) ?? null;
    return [back(), make('img', { className: 'whole', src: link(snap.blob), alt: '' }), make('h1', { textContent: snap.place || 'Snap' }), note(when.format(snap.time)),
      make('div', { className: 'does' }, place && visit ? button('See in 3D', () => visit(place), 'act', icon('go')) : null, remover('Delete', () => snaps.remove(snap.id)))];
  };
  const photoPage = (photo) => [back(), make('img', { className: 'whole', src: photoUrl(photo), alt: photo.title }), make('h1', { textContent: photo.title }),
    make('p', { className: 'note' }, `Photo: ${photo.by}, `, photo.terms ? out(photo.licence, photo.terms) : photo.licence, ', resized. ', out('Wikimedia Commons', photo.page))];

  async function draw() {
    const now = ++turn, place = here(), old = shown;
    shown = [];
    let body;
    try {
      body = page === 'wall' ? await wall(place) : page === 'record' ? record(place) : page.file ? adding(place, page.file) : page.lesson ? await lesson(page.lesson) : page.snap ? snapPage(page.snap) : photoPage(page.photo);
    } catch { body = [back(), note('This browser blocks storage, so nothing can be kept here.')]; }
    if (now !== turn) return;
    if (page.lesson === undefined) player = null;
    fill(node, ...body);
    old.forEach((url) => URL.revokeObjectURL(url));
  }
  return { draw, open(next = 'wall', on) { page = next; if (on) tab = on; }, leave() { player?.pause(); } };
}
