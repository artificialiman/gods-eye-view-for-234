import * as THREE from 'three';

/**
 * Main gates modelled by hand from the photos in public/data/media.
 * Seen on arrival: x to the right, y up, z towards the student; the road runs
 * through x = 0 and is `w` metres wide. Sizes are judged from the photos.
 */
function kit(group) {
  const cache = new Map();
  const paint = (color, roughness = 0.85) => { const key = color + roughness; if (!cache.has(key)) cache.set(key, new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide })); return cache.get(key); };
  const put = (geometry, color, x, y, z, roughness) => { const mesh = new THREE.Mesh(geometry, paint(color, roughness)); mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh; };
  /** A box standing on `y`. */
  const box = (color, x, y, z, w, h, d) => put(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z);
  const tube = (color, x, y, z, top, bottom, h, sides = 32) => put(new THREE.CylinderGeometry(top, bottom, h, sides), color, x, y + h / 2, z);
  const wall = (color, points, holes, depth, z = 0) => {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const hole of holes) shape.holes.push(hole);
    return put(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 28 }), color, 0, 0, z - depth / 2);
  };
  /** An opening with a round head, from the ground up. */
  const arch = (x, width, spring, rise = width / 2) => { const p = new THREE.Path(); p.moveTo(x - width / 2, 0.01); p.lineTo(x - width / 2, spring); p.absellipse(x, spring, width / 2, rise, Math.PI, 0, true); p.lineTo(x + width / 2, 0.01); p.closePath(); return p; };
  const door = (x, width, height) => new THREE.Path([[x - width / 2, 0.01], [x - width / 2, height], [x + width / 2, height], [x + width / 2, 0.01]].map(([a, b]) => new THREE.Vector2(a, b)));
  /** Words on a flat face; no `back` leaves the wall showing. */
  const words = (text, x, y, z, width, height, { color = '#22303f', back = null, weight = 700, bend = 0 } = {}) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = Math.max(64, Math.round((1024 * height) / width));
    const pen = canvas.getContext('2d'), lines = text.split('\n'), size = (canvas.height / lines.length) * (bend ? 0.27 : 0.74);
    if (back) { pen.fillStyle = back; pen.fillRect(0, 0, canvas.width, canvas.height); }
    pen.fillStyle = color; pen.textAlign = 'center'; pen.textBaseline = 'middle';
    pen.font = `${weight} ${size}px "Bricolage Grotesque Variable", sans-serif`;
    if (bend) {
      const letters = [...text], r = 512 / Math.sin(bend);
      letters.forEach((letter, i) => { const a = ((i + 0.5) / letters.length - 0.5) * 2 * bend * 0.92; pen.save(); pen.translate(512 + Math.sin(a) * r * 0.94, size * 0.7 + r * (1 - Math.cos(a))); pen.rotate(a); pen.fillText(letter, 0, 0); pen.restore(); });
    } else lines.forEach((line, i) => pen.fillText(line, 512, (canvas.height * (i + 0.53)) / lines.length, 980));
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map, transparent: !back, alphaTest: back ? 0 : 0.3, roughness: 0.7 }));
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  /** A round badge with the school's initials; the crest itself is not copied. */
  const badge = (text, x, y, z, r, rim = '#26313a', face = '#f1efe6') => {
    for (const [radius, depth, color] of [[r, 0.22, rim], [r * 0.84, 0.3, face]]) put(new THREE.CylinderGeometry(radius, radius, depth, 36), color, x, y, z).rotation.x = Math.PI / 2;
    words(text, x, y, z + 0.17, r * 1.3, r * 0.6, { color: rim });
  };
  const railing = (color, from, to, z, h = 2) => {
    const n = Math.max(2, Math.round((to - from) / 0.4));
    const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, h, 0.06), paint(color), n + 1), at = new THREE.Matrix4();
    for (let i = 0; i <= n; i++) bars.setMatrixAt(i, at.makeTranslation(from + ((to - from) * i) / n, h / 2, z));
    group.add(bars);
    for (const y of [0.25, h - 0.1]) box(color, (from + to) / 2, y, z, to - from, 0.08, 0.08);
  };
  return { put, box, tube, wall, arch, door, words, badge, railing };
}

const DESIGNS = {
  /** University of Ibadan: grey round tower with an eight-sided lookout, portal to its left. */
  Q1169487({ box, tube, wall, door, words, badge, railing, put }, w) {
    const grey = '#8b989c', pale = '#a3aeb1', dark = '#2a3136', open = w + 3, tower = open / 2 + 4;
    wall(grey, [[-open / 2 - 1.6, 0], [-open / 2 - 1.6, 6.9], [open / 2 + 2.4, 7.5], [open / 2 + 2.4, 0]], [door(0, open, 5.7)], 1.5);
    tube(grey, tower, 0, 0, 2.5, 2.5, 10.6);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; box(pale, tower + Math.sin(a) * 2.5, 0, Math.cos(a) * 2.5, 0.16, 4.8, 0.16); }
    tube(pale, tower, 9.9, 0, 4.7, 2.7, 0.9, 8); tube(grey, tower, 10.8, 0, 4.7, 4.7, 0.5, 8);
    tube(grey, tower, 11.3, 0, 4, 4, 4.9, 8);
    for (let i = 0; i < 8; i++) {
      const face = (i + 0.5) * (Math.PI / 4), rib = i * (Math.PI / 4), flat = 4 * Math.cos(Math.PI / 8);
      const pane = box(dark, tower + Math.sin(face) * (flat + 0.02), 12.6, Math.cos(face) * (flat + 0.02), 1.7, 2.1, 0.12); pane.rotation.y = face;
      for (const y of [13.6]) { const bar = box(pale, tower + Math.sin(face) * (flat + 0.08), y, Math.cos(face) * (flat + 0.08), 1.7, 0.1, 0.1); bar.rotation.y = face; }
      const post = box(pale, tower + Math.sin(rib) * 4, 11.3, Math.cos(rib) * 4, 0.42, 5.1, 0.42); post.rotation.y = rib;
    }
    tube('#4a5559', tower - 1, 16.2, 0, 0.05, 0.05, 2.6, 6); tube('#4a5559', tower + 0.4, 16.2, 0, 0.05, 0.05, 1.6, 6);
    badge('UI', tower - 0.6, 7.2, 2.75, 1.5, '#2b343a');
    words('UNIVERSITY OF IBADAN', tower - 1.2, 9.2, 3.3, 7.4, 0.9, { color: '#3a454b' });
    // The wall to the right of the tower sweeps up away from it.
    const sweep = [[tower + 2, 0], [tower + 2, 7.4]];
    for (let i = 0; i <= 8; i++) { const t = i / 8; sweep.push([tower + 3.6 + t * 3.4, 7.4 + t * t * 2.6]); }
    wall(grey, [...sweep, [tower + 15, 10], [tower + 15, 0]], [], 1.2, -0.4);
    for (const x of [2.8, 3.4, 4]) box('#6e7b80', tower + x + 0.4, 0.8, 0.24, 0.22, 2.4, 0.1);
    box(dark, tower + 9.6, 0, 0.26, 1.7, 2.7, 0.1);
    railing(dark, -open / 2 - 7, -open / 2 - 1.7, 0, 2.6);
    wall('#929da0', [[-open / 2 - 19, 0], [-open / 2 - 19, 2.4], [-open / 2 - 7, 2.4], [-open / 2 - 7, 0]], [], 0.4);
    put(new THREE.BoxGeometry(12, 1.1, 1.2), '#4f7a35', tower + 6.4, 0.55, 5.4);
  },

  /** Obafemi Awolowo University: cream oval canopy with twin dark pylons. */
  Q2008672({ box, put, words, badge, railing }, w) {
    const cream = '#e7d3b0', dark = '#2c3238', gap = w / 2 + 1.4, mid = 5, half = 21;
    const oval = (rx, rz) => { const s = new THREE.Shape(); s.absellipse(0, 0, rx, rz, 0, Math.PI * 2); return s; };
    const slab = (color, rx, rz, y, h) => put(new THREE.ExtrudeGeometry(oval(rx, rz), { depth: h, bevelEnabled: false, curveSegments: 56 }).rotateX(-Math.PI / 2), color, mid, y, 0);
    slab(cream, half, 6.4, 5.6, 2.7); slab('#5a5249', half + 0.35, 6.75, 8.3, 0.3); slab('#6b5a48', half + 0.1, 6.5, 5.4, 0.2);
    for (const [x, width] of [[-gap - 7.6, 3.4], [gap + 6.6, 11.5]]) {
      box(cream, x, 0, 1, width, 5.5, 7);
      for (let i = -1; i <= 1; i++) if (width > 5) { box('#4a4038', x + i * 3.4, 1.9, 4.52, 2.1, 1.8, 0.08); box(cream, x + i * 3.4, 1.9, 4.58, 0.1, 1.8, 0.08); }
    }
    for (const x of [-gap - 3.9, -gap - 0.5]) box(dark, x, 0, 4.4, 1.25, 17.4, 2.6);
    box(dark, -gap - 2.2, 16.2, 4.4, 3.4, 0.7, 1.6);
    badge('OAU', -gap - 2.2, 18.5, 4.4, 1.55, '#7a5a34', '#c49a5a');
    badge('OAU', -gap - 2.2, 5.6, 6.7, 1.75, dark);
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      const from = new THREE.Vector3(-gap - 2.2 + side * 2, 15.8, 4.4), to = new THREE.Vector3(-gap - 2.2 + side * (5 + i * 1.6), 8.6, 3.4), way = to.clone().sub(from);
      const wire = put(new THREE.CylinderGeometry(0.03, 0.03, way.length(), 4), '#d8c79c', 0, 0, 0);
      wire.position.copy(from).addScaledVector(way, 0.5); wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
    }
    railing('#d9c08d', gap + 13, gap + 21, 5.6, 2.4); railing('#d9c08d', -gap - 18, -gap - 9.6, 5.6, 2.4);
    words('OBAFEMI AWOLOWO UNIVERSITY', gap + 5, 6.95, 6.62, 11, 0.8, { color: '#4a3a28' });
  },

  /** University of Benin: flared tower between two sweeping half arches. */
  Q1816069({ box, put, words, badge }, w) {
    const tan = '#c79a5e', brown = '#7b5230', tower = w / 2 + 5;
    const prism = (color, points, depth) => put(new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: false }), color, tower, 0, -depth / 2);
    prism(tan, [[-2.6, 0], [-2.4, 6.4], [-4, 9.4], [-4, 10], [4, 10], [4, 9.4], [2.4, 6.4], [2.6, 0]], 5);
    for (const [y, tall] of [[1.4, 1.7], [4.4, 1.7]]) box('#7fa3b8', tower + 0.3, y, 2.54, 2.4, tall, 0.1);
    box('#9cc4cf', tower, 7.2, 2.6, 3.8, 1.3, 0.16);
    words('UNIVERSITY OF BENIN\nBENIN CITY', tower, 9.6, 2.85, 8.4, 2.1, { back: '#d9d3e6', color: '#4b2c6b' });
    box(tan, tower, 10.6, 0, 4, 1.6, 3);
    for (const [x, h] of [[-1.9, 3.2], [-1.3, 3.9], [-0.7, 3.2], [0.7, 3.2], [1.3, 3.9], [1.9, 3.2]]) box(brown, tower + x, 11, 0.4, 0.34, h, 1.1);
    badge('UNIBEN', tower, 12.7, 1.4, 1, '#6a4a86');
    for (const side of [-1, 1]) {
      const reach = 17, points = [], inner = [];
      for (let i = 0; i <= 30; i++) { const t = i / 30, a = t * Math.PI * 0.62 + Math.PI * 0.38; const x = (Math.cos(a - Math.PI * 0.38) - 1) * -reach * 0.86, y = 10.2 * Math.sin(Math.PI * (0.42 + t * 0.58)); points.push([side * (2.2 + x), Math.max(0, y)]); inner.push([side * (2.2 + x * 0.965), Math.max(0, y - 1.15 + t * 0.35)]); }
      prism(tan, [...points, ...inner.reverse()], 1.5);
      // A curved roof over each lane.
      const lane = tower + side * (side < 0 ? tower : 8.4), roof = put(new THREE.CylinderGeometry(9, 9, 6, 24, 1, true, -0.42, 0.84), brown, lane, -3.6, 0);
      roof.rotation.x = Math.PI / 2; roof.rotation.y = 0; roof.scale.set(1, 1, 1); roof.geometry.rotateY(Math.PI);
      roof.position.y = -3.5;
      for (const x of [-1, 1]) for (const z of [-2, 2]) box(tan, lane + x * (w / 2 + 0.5), 0, z, 0.42, 4.7, 0.42);
    }
  },

  /** University of Nigeria, Nsukka: long white name board on green poles, canopy behind it. */
  Q927304({ box, words, badge, railing, wall }, w) {
    const green = '#2f6b4f', half = w / 2 + 3.4;
    for (const x of [-half, half - 1.6, half + 5]) { box(green, x, 0, 0, 0.28, 6.4, 0.28); box('#f0eee6', x, 0, 0.5, 0.8, 2.5, 0.8); box('#5fa58c', x, 2.1, 0.5, 0.86, 0.25, 0.86); }
    box('#f4f3ee', 2.4, 6.4, 0, half * 2 + 8.4, 2, 0.35);
    for (const back of [0, 1]) { const face = words('UNIVERSITY  OF  NIGERIA,  NSUKKA', 3.2, 7.4, back ? -0.2 : 0.2, half * 2 + 5, 1.2, { color: '#26282b' }); face.rotation.y = back * Math.PI; }
    badge('UNN', -half + 0.5, 7.4, 0.12, 0.82, '#26282b');
    box('#8d3b34', 0, 4.9, -15, w + 13, 0.9, 6); box('#d9d2c4', 0, 4.7, -15, w + 12, 0.22, 5.4);
    for (const x of [-1, 1]) { for (const z of [-17, -13]) box('#d9d2c4', x * (w / 2 + 1.6), 0, z, 0.5, 4.7, 0.5);
      wall('#cfcbc2', [[x * 2.6, 0], [x * 3.5, 0], [x * 2.1, 10.4], [x * 1.4, 10.4]], [], 1, -11.6); }
    box('#e9e6dd', 0, 10.2, -11.6, 4.6, 1, 1.2);
    railing(green, half + 5.6, half + 17, 0.5, 2); railing(green, -half - 12, -half - 0.6, 0.5, 2);
  },

  /** Federal University of Technology, Akure: white block, red stripes, two lanes, round badge on top. */
  Q5440486({ box, wall, door, words, badge }, w) {
    const white = '#eeeae1', red = '#8e3f3a', lane = w + 2.4, mid = -(lane / 2 + 1.7), left = mid - lane - 5.2, right = lane / 2 + 3.4;
    wall(white, [[left, 0], [left, 10.6], [right, 11.3], [right, 0]], [door(0, lane, 7), door(mid * 2, lane, 7)], 6);
    for (const x of [0, mid * 2]) { box('#d8cfae', x, 6.9, 3.5, lane, 0.75, 1); for (let i = -4; i <= 4; i++) box('#eeeae1', x + (i * lane) / 9, 7, 4.02, 0.1, 0.55, 0.06); }
    box('#5f7480', mid, 1.8, 3.02, 1.3, 5, 0.12);
    for (const x of [-1.25, 1.25]) box(red, mid + x, 0, 3.1, 0.42, 7.2, 0.4);
    for (const y of [3.2, 4.6]) box(white, mid, y, 3.1, 1.3, 0.12, 0.1);
    words('THE FEDERAL UNIVERSITY OF TECHNOLOGY\nAKURE', mid + 0.4, 9.2, 3.06, 16.5, 1.9, { color: '#3f556b' });
    box(red, mid, 10.8, 1.5, 1, 1, 0.8); badge('FUTA', mid, 13.1, 1.5, 1.7, '#66717a');
    for (const [from, to] of [[left - 5.4, left], [right, right + 5]]) { box(white, (from + to) / 2, 0, -0.5, to - from, 5.4, 5); for (let x = from + 0.5; x < to; x += 1) box(red, x, 0, 2.06, 0.34, 5.4, 0.14); box('#4a5358', (from + to) / 2, 1.8, 2.05, 1, 1.3, 0.1); }
  },

  /** Yobe State University: yellow arch with stepped sides and a dipped top. */
  Q24944536({ wall, arch, box, words, badge, railing, tube }, w) {
    const yellow = '#eab63a', open = w + 2.6, side = open / 2 + 1.9, top = [];
    for (let i = 0; i <= 16; i++) { const t = i / 8 - 1; top.push([t * side, 10.6 - 0.55 * Math.cos((t * Math.PI) / 2) ** 2]); }
    wall(yellow, [[-side, 0], ...top, [side, 0]], [arch(0, open, 1.6, open / 2 + 0.4)], 2.4);
    for (const [step, h] of [[0, 10], [1, 9]]) for (const s of [-1, 1]) box(yellow, s * (side + 0.5 + step), 0, 0, 1, h, 2.1 - step * 0.4);
    words('YOBE STATE UNIVERSITY', 0, 8.05, 1.24, open * 1.05, 2.9, { color: '#33518f', bend: 0.75 });
    words('DAMATURU', 0, 7.75, 1.25, 3.4, 0.62, { color: '#33518f' });
    badge('YSU', 0, 11.5, 0, 1.15, '#2f5fa0');
    for (const s of [-1, 1]) { const a = s * (side + 2.2), b = s * (side + 8); railing('#3f9b62', Math.min(a, b), Math.max(a, b), 0, 2.2); box(yellow, s * (side + 10), 0, 0, 4, 3.2, 4); box('#a8482f', s * (side + 10), 3.2, 0, 4.8, 0.8, 4.8); }
    for (const x of [-2.4, -0.6, 2.6]) for (const [y, c] of [[0, '#4aa79c'], [0.4, '#f0efe9'], [0.8, '#2f6fb5']]) tube(c, x + w * 0.55, y, 5, 0.36, 0.36, 0.4, 14);
  },

  /** Usmanu Danfodiyo University, Sokoto: two brown arches under one beam. */
  Q7902729({ wall, arch, box, words, tube, badge }, w) {
    const brown = '#8d5a4c', pale = '#c9a99c', open = w + 3, mid = open / 2 + 1.3, half = open + 3.1;
    const at = (x) => mid + x;
    wall(brown, [[at(-half), 0], [at(-half), 9.6], [at(half), 9.6], [at(half), 0]], [arch(0, open, 3.6, open / 2 * 0.95), arch(mid * 2, open, 3.6, open / 2 * 0.95)], 1.8);
    for (const y of [8.5, 9.6]) box(y > 9 ? '#7d4d40' : brown, mid, y, 0, half * 2 + 1.6, 0.42, 2.6);
    wall(brown, [[at(-half - 0.6), 10], [at(-half - 0.2), 10.8], [at(-half + 1.8), 10.8], [at(-half + 3), 10]], [], 1.6);
    wall(brown, [[at(half + 0.6), 10], [at(half + 0.2), 10.8], [at(half - 1.8), 10.8], [at(half - 3), 10]], [], 1.6);
    wall(brown, [[at(-3.4), 10], [at(-2), 10.7], [at(-1.6), 11.2], [at(1.6), 11.2], [at(2), 10.7], [at(3.4), 10]], [], 1.6);
    words('USMANU DANFODIYO', at(-3.9), 9.25, 1.34, 5.6, 0.72, { back: '#f1efe6', color: '#23392e' });
    words('UNIVERSITY, SOKOTO', at(3.9), 9.25, 1.34, 5.6, 0.72, { back: '#f1efe6', color: '#1f5a3c' });
    words('BILYA SANDA GATE', at(0), 11.75, 0.2, 3, 0.8, { back: '#dfe8e6', color: '#1f3b57' });
    badge('UDUS', at(0), 9.2, 1.25, 0.5, '#23392e');
    for (const x of [-half + 0.7, -0.7, 0.7, half - 0.7]) for (let y = 1; y < 8.4; y += 0.85) box(pale, at(x), y, 0.94, 0.9, 0.08, 0.08);
    tube('#b9b6ac', at(-0.2), 11, -0.5, 0.05, 0.07, 5.6, 8);
    box('#f1efe6', w / 2 + 0.6, 0, 1.9, 0.3, 1.2, 0.3);
    for (const x of [at(-half - 2.2), at(half + 2.2)]) wall(brown, [[x - 2, 0], [x - 2, 4.6], [x + 2, 4.6], [x + 2, 0]], [arch(x, 2.2, 2.2)], 1.2);
  },
};
export const hasGate = (id) => id in DESIGNS;
export function realGate(group, id, w) { DESIGNS[id](kit(group), w); }
