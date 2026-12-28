import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kindOf } from './data.js';
import { mainGate } from './arrival.js';
import { hasGate } from './gates.js';

/** One campus in 3D. x is east, z is south, 1 unit = 1 metre. */
const WALLS = ['#e9d9b9', '#f1e8d6', '#d9b98d', '#e6c9a8', '#cfd6cf', '#dcc4ae', '#f4efe4', '#c9a57c'];
const ROOFS = ['#8f4b34', '#6d7f78', '#9a5f43', '#4f7358', '#7f8790', '#a86f4a', '#5d6f86'];
const CELL = 24;

const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pairs = (flat) => {
  const out = [];
  for (let i = 0; i < flat.length; i += 2) out.push([flat[i] / 10, flat[i + 1] / 10]);
  return out;
};
const area = (ring) => ring.reduce((sum, p, i) => {
  const q = ring[(i + 1) % ring.length];
  return sum + p[0] * q[1] - q[0] * p[1];
}, 0) / 2;
const centre = (ring) => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
const inside = (x, y, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

class Mesher {
  position = []; uv = []; color = [];
  tint = new THREE.Color();
  vertex(x, height, y, u = 0, v = 0) {
    this.position.push(x, height, -y);
    this.uv.push(u, v);
    this.color.push(this.tint.r, this.tint.g, this.tint.b);
  }
  flat(ring, height) {
    const contour = ring.map(([x, y]) => new THREE.Vector2(x, y));
    for (const face of THREE.ShapeUtils.triangulateShape(contour, []))
      for (const i of face) this.vertex(ring[i][0], height, ring[i][1], ring[i][0] / 5, ring[i][1] / 5);
  }
  ribbon(line, width, height) {
    const side = line.map((p, i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy) || 1;
      return [(-dy / length) * (width / 2), (dx / length) * (width / 2)];
    });
    for (let i = 0; i < line.length - 1; i++) {
      const [p, q, s, t] = [line[i], line[i + 1], side[i], side[i + 1]];
      const l0 = [p[0] + s[0], p[1] + s[1]], r0 = [p[0] - s[0], p[1] - s[1]];
      const l1 = [q[0] + t[0], q[1] + t[1]], r1 = [q[0] - t[0], q[1] - t[1]];
      for (const c of [r0, r1, l1, r0, l1, l0]) this.vertex(c[0], height, c[1], c[0] / 3, c[1] / 3);
    }
  }
  /** A box along a wall: centred on (x, y), standing out along the normal; `whole` centres it both ways. */
  block(x, y, ux, uy, nx, ny, length, out, low, high, whole = false) {
    const from = whole ? -out / 2 : -0.05, to = whole ? out / 2 : out;
    const c = [[-length / 2, from], [-length / 2, to], [length / 2, to], [length / 2, from]].map(([a, b]) => [x + ux * a + nx * b, y + uy * a + ny * b]);
    const quad = (...v) => { for (const i of [0, 1, 2, 0, 2, 3]) this.vertex(v[i][0], v[i][2], v[i][1]); };
    for (let i = 0; i < 4; i++) {
      const p = c[i], q = c[(i + 1) % 4];
      quad([p[0], p[1], low], [q[0], q[1], low], [q[0], q[1], high], [p[0], p[1], high]);
    }
    quad(...c.map((p) => [p[0], p[1], high]));
    quad(...[...c].reverse().map((p) => [p[0], p[1], low]));
  }
  mesh(material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

function paint(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

// One 3.2 m bay, one storey, per kind of building.
const window4 = (pen, x, y, w, h) => {
  pen.fillStyle = '#6f675d'; pen.fillRect(x - 5, y - 5, w + 10, h + 10);
  const pane = pen.createLinearGradient(x, y, x + w, y + h);
  pane.addColorStop(0, '#7d97a3'); pane.addColorStop(0.5, '#3c4c55'); pane.addColorStop(1, '#55707c');
  pen.fillStyle = pane; pen.fillRect(x, y, w, h);
  pen.fillStyle = 'rgb(235 230 220 / 0.55)';
  for (let v = y + 7; v < y + h; v += 13) pen.fillRect(x, v, w, 2.5);
  pen.fillStyle = '#e9e4da'; pen.fillRect(x + w / 2 - 3, y, 6, h);
  pen.fillStyle = '#cbc3b5'; pen.fillRect(x - 11, y + h + 5, w + 22, 9);
};
const base = (pen, s) => {
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, s, s);
  const random = seeded(3);
  for (let i = 0; i < 500; i++) { pen.fillStyle = `rgb(120 95 70 / ${random() * 0.06})`; pen.fillRect(random() * s, random() * s, 3 + random() * 14, 1 + random() * 5); }
  pen.fillStyle = 'rgb(90 70 50 / 0.16)'; pen.fillRect(0, s - 14, s, 14);
};
const FACADES = {
  // Lecture and office blocks: open corridor behind a balustrade.
  corridor: (pen, s) => {
    base(pen, s);
    const shade = pen.createLinearGradient(0, 0, 0, s);
    shade.addColorStop(0, '#2e2620'); shade.addColorStop(1, '#6d5f52');
    pen.fillStyle = shade; pen.fillRect(0, 22, s, 150);
    window4(pen, 128, 62, 84, 74);
    pen.fillStyle = '#7b4a2e'; pen.fillRect(40, 60, 54, 112);
    pen.fillStyle = '#fff'; pen.fillRect(0, 0, 18, s); pen.fillRect(s - 18, 0, 18, s);
    for (let x = 28; x < s - 20; x += 26) { pen.fillStyle = '#5d5148'; pen.fillRect(x, 186, 15, 40); }
  },
  rooms: (pen, s) => { base(pen, s); window4(pen, 56, 64, 144, 104); },
  hostel: (pen, s) => {
    base(pen, s); window4(pen, 26, 66, 84, 84); window4(pen, 150, 66, 84, 84);
    for (let x = 22; x < 238; x += 24) for (let y = 184; y < 222; y += 19) { pen.fillStyle = '#6a5c50'; pen.fillRect(x, y, 13, 11); }
  },
  glazed: (pen, s) => {
    base(pen, s);
    const pane = pen.createLinearGradient(0, 0, s, s);
    pane.addColorStop(0, '#9fc0cb'); pane.addColorStop(0.55, '#46626d'); pane.addColorStop(1, '#7598a4');
    pen.fillStyle = pane; pen.fillRect(10, 20, s - 20, s - 44);
    pen.fillStyle = '#e6e2d9'; for (const x of [10, 88, 166, 240]) pen.fillRect(x, 20, 7, s - 44); pen.fillRect(10, 104, s - 20, 6);
  },
  hall: (pen, s) => {
    base(pen, s);
    pen.fillStyle = 'rgb(60 45 32 / 0.2)'; pen.fillRect(58, 0, 16, s); pen.fillRect(186, 0, 16, s);
    for (let y = 30; y < 210; y += 24) for (let x = 86; x < 176; x += 24) { pen.fillStyle = '#584c42'; pen.fillRect(x, y, 14, 14); }
  },
};
const STYLE = { worship: 'rooms', hostel: 'hostel', library: 'glazed', theatre: 'hall', health: 'rooms', admin: 'glazed', staff: 'rooms', sport: 'hall', academic: 'corridor' };

const glow = () => {
  const texture = paint(512, (pen) => {
    pen.fillStyle = '#000'; pen.fillRect(0, 0, 512, 512);
    ['#ffd9a0', '#000', '#33220f', '#fff0d6', '#000', '#ffcf8c', '#ffe2b5', '#000'].forEach((c, i) => {
      pen.fillStyle = c; pen.fillRect((i % 4) * 128 + 30, Math.floor(i / 4) * 256 + 64, 68, 100);
    });
  });
  texture.repeat.set(0.25, 0.5);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};
const grain = (low, high) => paint(128, (pen, s) => {
  const random = seeded(7);
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, s, s);
  for (let i = 0; i < 1500; i++) {
    const v = Math.round((low + random() * (high - low)) * 255);
    pen.fillStyle = `rgb(${v},${v},${v})`;
    pen.fillRect(random() * s, random() * s, 1 + random() * 2, 1 + random() * 2);
  }
});

// Grass with worn laterite showing through.
const turf = () => {
  const texture = paint(1024, (pen, s) => {
    const random = seeded(23);
    pen.fillStyle = '#83914c'; pen.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      const x = random() * s, y = random() * s, d = 40 + random() * 150;
      const tone = ['108 128 58', '150 156 88', '122 140 66', '176 132 86'][Math.floor(random() * 4)];
      for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) {
        const g = pen.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, d);
        g.addColorStop(0, `rgb(${tone} / 0.5)`); g.addColorStop(1, `rgb(${tone} / 0)`);
        pen.fillStyle = g; pen.fillRect(x + ox - d, y + oy - d, d * 2, d * 2);
      }
    }
    for (let i = 0; i < 26000; i++) {
      const v = random();
      pen.fillStyle = v < 0.5 ? `rgb(70 88 34 / ${0.1 + v * 0.3})` : `rgb(196 200 128 / ${(v - 0.5) * 0.4})`;
      pen.fillRect(random() * s, random() * s, 1, 1 + random() * 4);
    }
  });
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
};
// Names typed all in small letters on the map read as names here.
export const titled = (name) => (name && (name === name.toLowerCase() || (name.length > 12 && name === name.toUpperCase())) ? name.toLowerCase().replace(/(^|[\s(])([a-z])/g, (_, gap, letter) => gap + letter.toUpperCase()).replace(/ (Of|And|For|The|In) /g, (w) => w.toLowerCase()) : name.replace(/ (Of|And) /g, (w) => w.toLowerCase()));

function heightOf(mapped, size, random, code) {
  if (mapped) return mapped / 10;
  if (code === 'theatre' || code === 'sport') return size > 700 ? 11 : 7.5;
  if (code === 'hostel' && size > 200) return 10.2;
  if (code === 'library' || code === 'admin') return size > 500 ? 13.6 : 6.8;
  if (code === 'academic' && size > 260) return size > 900 ? 13.6 : 10.2;
  if (code === 'worship') return size > 300 ? 8.5 : 5.5;
  if (size < 60) return 3.3;
  if (size < 260) return 3.8;
  return random() < 0.45 ? 4 : size < 900 ? 7 : 10.2;
}

export function createWorld(data, { touch, renderer }) {
  const random = seeded(data.buildings.length * 97 + data.roads.length);
  const gate = mainGate(data), modelled = gate && hasGate(data.id);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#cfe0e6', 0.0013);
  const hemisphere = new THREE.HemisphereLight('#dff1ff', '#8c7355', 1.5);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.8);
  sun.castShadow = !touch;
  if (!touch) {
    sun.shadow.mapSize.set(4096, 4096);
    Object.assign(sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 520 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.35;
  }
  scene.add(hemisphere, sun, sun.target);

  const soil = grain(0.86, 1);
  const land = new THREE.Mesh(
    new THREE.CircleGeometry(4200, 64).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: turf() }),
  );
  land.material.map.repeat.set(130, 130);
  land.receiveShadow = true;
  scene.add(land);

  const buildings = [];
  const grid = new Map();
  const walls = Object.fromEntries(Object.keys(FACADES).map((key) => [key, new Mesher()]));
  const trim = new Mesher(), signs = [];
  const roofs = new Mesher(), floor = new Mesher(), water = new Mesher();

  for (const [raw, mapped, flat, code = ''] of data.buildings) {
    const name = titled(raw);
    let ring = pairs(flat);
    let size = area(ring);
    if (size < 0) { ring = ring.reverse(); size = -size; }
    if (size < 6) continue;
    // A modelled gate replaces the gate house on the map.
    if (modelled && /\bgate\b/i.test(name) && Math.hypot(centre(ring)[0] - gate.x, centre(ring)[1] - gate.y) < 30) continue;
    const height = heightOf(mapped, size, random, code);
    const middle = centre(ring);
    // The same building is sometimes mapped twice.
    const twin = (grid.get(`${Math.floor(middle[0] / CELL)},${Math.floor(middle[1] / CELL)}`) ?? []).some((i) => inside(...middle, buildings[i].ring) && ring.filter((p) => inside(...p, buildings[i].ring)).length + (size < buildings[i].size * 1.15 ? 1 : 0) > ring.length * 0.4);
    if (twin) continue;
    const index = buildings.push({ name, ring, height, middle, size, code }) - 1;
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    for (let gx = Math.floor((Math.min(...xs) - 1) / CELL); gx <= Math.floor((Math.max(...xs) + 1) / CELL); gx++)
      for (let gy = Math.floor((Math.min(...ys) - 1) / CELL); gy <= Math.floor((Math.max(...ys) + 1) / CELL); gy++) {
        const key = `${gx},${gy}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(index);
      }

    const block = size > 260 && height > 5;
    const wall = walls[STYLE[code] ?? (block ? 'corridor' : 'rooms')];
    wall.tint.set(WALLS[Math.floor(random() * WALLS.length)]);
    const storeys = Math.max(1, Math.round(height / 3.4));
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const bays = length < 2 ? 0 : Math.max(1, Math.round(length / 3.2));
      wall.vertex(p[0], 0, p[1], 0, 0); wall.vertex(q[0], 0, q[1], bays, 0); wall.vertex(q[0], height, q[1], bays, storeys);
      wall.vertex(p[0], 0, p[1], 0, 0); wall.vertex(q[0], height, q[1], bays, storeys); wall.vertex(p[0], height, p[1], 0, storeys);
      // Floor slabs, and fins on halls, stand proud of the wall.
      if (!block || length < 4) return;
      const ux = (q[0] - p[0]) / length, uy = (q[1] - p[1]) / length, nx = uy, ny = -ux;
      trim.tint.set('#e8e0d2');
      if (code === 'theatre' || code === 'sport')
        for (let b = 0; b <= bays; b++) trim.block(p[0] + (ux * length * b) / bays, p[1] + (uy * length * b) / bays, ux, uy, nx, ny, 0.32, 0.75, 0, height + 0.5);
      else {
        for (let f = 1; f <= storeys; f++) trim.block(p[0] + (ux * length) / 2, p[1] + (uy * length) / 2, ux, uy, nx, ny, length + 0.6, 0.6, (f * height) / storeys - 0.24, (f * height) / storeys);
        if (!STYLE[code] || code === 'academic')
          for (let b = 0; b <= bays; b += 2) trim.block(p[0] + (ux * length * b) / bays, p[1] + (uy * length * b) / bays, ux, uy, nx, ny, 0.34, 0.6, 0, height);
      }
    });
    if (code === 'worship') {
      const mosque = /mosque|masjid|islam|muslim/i.test(name);
      const [cx, cy] = middle;
      trim.tint.set(mosque ? '#4f8f6a' : '#f2ebdd');
      if (mosque) {
        const radius = Math.min(6, Math.sqrt(size) * 0.26);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 12, 0, 6.3, 0, 1.6), new THREE.MeshStandardMaterial({ color: '#4f8f6a', roughness: 0.4, metalness: 0.2 }));
        dome.position.set(cx, height + 0.4, -cy); dome.castShadow = true; scene.add(dome);
      } else {
        const [x, y] = ring[0], t = 1.5 / (Math.hypot(cx - x, cy - y) || 1);
        const tx = x + (cx - x) * t, ty = y + (cy - y) * t;
        trim.block(tx, ty, 1, 0, 0, -1, 3, 3, 0, height + 6, true);
        trim.tint.set('#6b4a32');
        trim.block(tx, ty, 1, 0, 0, -1, 0.25, 0.25, height + 6, height + 9.4, true);
        trim.block(tx, ty, 1, 0, 0, -1, 1.7, 0.25, height + 7.9, height + 8.2, true);
      }
    }
    if (name && code !== 'staff') signs.push(index);

    roofs.tint.set(ROOFS[Math.floor(random() * ROOFS.length)]);
    const eave = 0.7;
    const wide = ring.map(([x, y]) => {
      const dx = x - middle[0], dy = y - middle[1], d = Math.hypot(dx, dy) || 1;
      return [x + (dx / d) * eave, y + (dy / d) * eave];
    });
    if (ring.length === 4 && size < 1800 && height < 14) {
      // Hipped long-span aluminium roof along the longer side.
      let r = wide;
      if (Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]) < Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1])) r = [r[1], r[2], r[3], r[0]];
      const [a, b, c, d] = r;
      const short = Math.hypot(c[0] - b[0], c[1] - b[1]), long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const west = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2], east = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
      const t = Math.min(0.48, short / 2 / long);
      const m = [west[0] + (east[0] - west[0]) * t, west[1] + (east[1] - west[1]) * t];
      const n = [east[0] - (east[0] - west[0]) * t, east[1] - (east[1] - west[1]) * t];
      const peak = height + Math.min(4.2, short * 0.24);
      const base = height - 0.08;
      const tri = (...points) => points.forEach(([p, h]) => roofs.vertex(p[0], h, p[1], p[0] / 8, p[1] / 8));
      tri([a, base], [b, base], [n, peak], [a, base], [n, peak], [m, peak]);
      tri([c, base], [d, base], [m, peak], [c, base], [m, peak], [n, peak]);
      tri([b, base], [c, base], [n, peak], [d, base], [a, base], [m, peak]);
    } else {
      wide.forEach((p, i) => {
        const q = wide[(i + 1) % wide.length];
        for (const [c, h] of [[p, height - 0.1], [q, height - 0.1], [q, height + 0.45], [p, height - 0.1], [q, height + 0.45], [p, height + 0.45]])
          roofs.vertex(c[0], h, c[1]);
      });
      roofs.flat(wide, height + 0.45);
    }
  }

  const GROUND = { grass: ['#86a653', 0.02], wood: ['#5f8746', 0.03], pitch: ['#5f9c4c', 0.05] };
  const woods = [], pitches = [];
  for (const [kind, name, flat] of data.areas) {
    const line = pairs(flat);
    if (kind === 'river') { water.ribbon(line, 14, 0.04); continue; }
    const first = line[0], last = line.at(-1);
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.3) line.pop();
    if (line.length < 3) continue;
    if (area(line) < 0) line.reverse();
    if (kind === 'water') { water.flat(line, 0.06); continue; }
    if (kind === 'pitch') pitches.push({ name, line, size: Math.abs(area(line)), middle: centre(line) });
    floor.tint.set(GROUND[kind][0]);
    floor.flat(line, GROUND[kind][1]);
    if (kind === 'wood') woods.push(line);
  }
  const roadCells = new Set();
  for (const [width, , flat] of data.roads) {
    const line = pairs(flat);
    if (line.length < 2) continue;
    if (width >= 4) { floor.tint.set('#b58a62'); floor.ribbon(line, width + 1.8, 0.07); }
    floor.tint.set(width >= 4 ? '#6a6662' : '#b99873');
    floor.ribbon(line, width, width >= 4 ? 0.1 : 0.08);
    for (let i = 0; i < line.length - 1; i++) {
      const [p, q] = [line[i], line[i + 1]];
      const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 3);
      for (let s = 0; s <= steps; s++)
        roadCells.add(`${Math.round((p[0] + ((q[0] - p[0]) * s) / steps) / 5)},${Math.round((p[1] + ((q[1] - p[1]) * s) / steps) / 5)}`);
    }
  }

  const lit = glow();
  const shadows = !touch;
  const wallMaterials = [];
  for (const [key, mesher] of Object.entries(walls)) {
    if (!mesher.position.length) continue;
    const map = paint(256, FACADES[key]);
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, map, emissiveMap: key === 'hall' ? null : lit, emissive: '#000', roughness: key === 'glazed' ? 0.42 : 0.88 });
    if (key !== 'hall') wallMaterials.push(material);
    const mesh = mesher.mesh(material);
    mesh.castShadow = mesh.receiveShadow = shadows;
    scene.add(mesh);
  }
  const parts = [
    [roofs, new THREE.MeshStandardMaterial({ vertexColors: true, map: soil, roughness: 0.62, metalness: 0.18 }), true],
    [trim, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), true],
    [floor, new THREE.MeshLambertMaterial({ vertexColors: true, map: soil }), false],
    [water, new THREE.MeshStandardMaterial({ color: '#3f7f92', roughness: 0.12, metalness: 0.1 }), false],
  ];
  for (const [mesher, material, casts] of parts) {
    if (!mesher.position.length) continue;
    const mesh = mesher.mesh(material);
    mesh.castShadow = casts && shadows; mesh.receiveShadow = shadows;
    scene.add(mesh);
  }

  /** The building at a point, with a margin for a person's width. */
  const hit = (x, y, margin = 0.45) => {
    const near = grid.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`);
    if (!near) return false;
    return near.some((i) => {
      const { ring } = buildings[i];
      return inside(x, y, ring) || inside(x + margin, y, ring) || inside(x - margin, y, ring) || inside(x, y + margin, ring) || inside(x, y - margin, ring);
    });
  };

  // A name board over the entrance: the wall nearest a road.
  const doors = new Map();
  const roadNear = (x, y) => {
    for (let r = 0; r < 14; r++)
      for (let a = 0; a < 6.28; a += r ? 1 / r : 7) if (roadCells.has(`${Math.round((x + Math.cos(a) * r * 5) / 5)},${Math.round((y + Math.sin(a) * r * 5) / 5)}`)) return r;
    return 14;
  };
  for (const index of signs) {
    const { name, ring, height } = buildings[index];
    let best = null;
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (length < 3) return;
      const ux = (q[0] - p[0]) / length, uy = (q[1] - p[1]) / length;
      const x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2;
      const outX = x + uy * 3, outY = y - ux * 3;
      const score = Math.min(length, 26) - roadNear(outX, outY) * 2.2 - (hit(outX, outY) ? 100 : 0);
      if (!best || score > best.score) best = { score, length, x, y, ux, uy };
    });
    if (!best) continue;
    const { x, y, ux, uy, length } = best;
    const nx = uy, ny = -ux;
    doors.set(index, { x: x + nx * 2.2, y: y + ny * 2.2, look: Math.atan2(nx, -ny) });
    const canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 128;
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#23412f'; pen.fillRect(0, 0, 1024, 128);
    pen.strokeStyle = '#f4ecd9'; pen.lineWidth = 5; pen.strokeRect(9, 9, 1006, 110);
    pen.fillStyle = '#fdf6e6'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
    pen.font = '680 62px "Bricolage Grotesque Variable", sans-serif';
    pen.fillText(name, 512, 68, 960);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
    const wide = Math.min(9, Math.max(2.6, length * 0.8));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide / 8), new THREE.MeshStandardMaterial({ map: texture, emissive: '#fff', emissiveMap: texture, emissiveIntensity: 0.12, roughness: 0.6 }));
    sign.position.set(x + nx * 0.98, Math.min(height - 0.5, 3.15), -(y + ny * 0.98));
    sign.rotation.y = Math.atan2(nx, -ny);
    sign.matrixAutoUpdate = false; sign.updateMatrix();
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.4), new THREE.MeshStandardMaterial({ color: '#54331f', roughness: 0.5 }));
    door.position.set(x + nx * 0.07, 1.2, -(y + ny * 0.07));
    door.rotation.y = sign.rotation.y;
    scene.add(sign, door);
  }

  // Perimeter wall, open where a road or path crosses it.
  const fence = new Mesher();
  const posts = new Set();
  for (const flat of data.outline ?? []) {
    const line = pairs(flat);
    for (let i = 0; i < line.length - 1; i++) {
      const [p, q] = [line[i], line[i + 1]];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const n = Math.max(1, Math.round(length / 5));
      const ux = (q[0] - p[0]) / (length || 1), uy = (q[1] - p[1]) / (length || 1);
      for (let k = 0; k < n; k++) {
        const x = p[0] + ((q[0] - p[0]) * (k + 0.5)) / n, y = p[1] + ((q[1] - p[1]) * (k + 0.5)) / n;
        if (modelled && Math.hypot(x - gate.x, y - gate.y) < 24) continue;
        if (hit(x, y, 2) || roadNear(x, y) < 2 || Math.hypot(x, y) > data.radius * 1.3) continue;
        fence.tint.set('#dccdb2');
        fence.block(x, y, ux, uy, uy, -ux, length / n, 0.22, 0, 2.1, true);
        fence.tint.set('#b9a585');
        fence.block(x - (ux * length) / n / 2, y - (uy * length) / n / 2, ux, uy, uy, -ux, 0.42, 0.42, 0, 2.5, true);
        posts.add(`${Math.round(x / 2)},${Math.round(y / 2)}`);
      }
    }
  }
  if (fence.position.length) {
    const mesh = fence.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, map: soil, roughness: 0.95 }));
    mesh.castShadow = mesh.receiveShadow = shadows;
    scene.add(mesh);
  }

  // Street lights along the wider roads.
  const lamps = [];
  for (const [width, , flat] of data.roads) {
    if (width < 4) continue;
    const line = pairs(flat);
    let carry = 12;
    for (let i = 0; i < line.length - 1; i++) {
      const [p, q] = [line[i], line[i + 1]];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (; carry < length; carry += 34) {
        const t = carry / length, off = width / 2 + 1.1;
        const x = p[0] + (q[0] - p[0]) * t - ((q[1] - p[1]) / length) * off, y = p[1] + (q[1] - p[1]) * t + ((q[0] - p[0]) / length) * off;
        if (!hit(x, y, 1) && Math.hypot(x, y) < data.radius && !(gate && Math.hypot(x - gate.x, y - gate.y) < 34) && lamps.length < 700) lamps.push([x, y, Math.atan2(-(q[1] - p[1]), -(q[0] - p[0]))]);
      }
      carry -= length;
    }
  }
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.1, 6.4, 6).translate(0, 3.2, 0), new THREE.MeshStandardMaterial({ color: '#7d8386', roughness: 0.5, metalness: 0.5 }), lamps.length);
  const bulbMaterial = new THREE.MeshBasicMaterial({ color: '#e9e4d8' });
  const bulb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.1, 0.9).translate(0, 6.4, 0), bulbMaterial, lamps.length);
  const place = new THREE.Object3D();
  lamps.forEach(([x, y, a], i) => { place.position.set(x, 0, -y); place.rotation.y = a; place.updateMatrix(); pole.setMatrixAt(i, place.matrix); bulb.setMatrixAt(i, place.matrix); });
  pole.castShadow = shadows;
  scene.add(pole, bulb);
  const pools = Array.from({ length: touch ? 2 : 5 }, () => { const l = new THREE.PointLight('#ffcf8a', 0, 30, 1.6); scene.add(l); return l; });

  /** Nearest free standing spot to a point. */
  const free = (x, y) => {
    for (let r = 0; r < 120; r += 2.5)
      for (let a = 0; a < 6.28; a += r ? Math.max(0.2, 3 / r) : 7) {
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (!hit(px, py, 1.2)) return [px, py];
      }
    return [x, y];
  };
  // The main sports ground: a stadium, then a sports complex, then the largest pitch.
  const ground = (() => {
    const known = [
      ...buildings.map((b) => ({ name: b.name, middle: b.middle, code: b.code, size: b.size })),
      ...data.places.filter(([name, type]) => type !== 'shop' && !/\bshop\b/i.test(name)).map(([name, type, x, y]) => ({ name: titled(name), middle: [x / 10, y / 10], code: type, size: 0 })),
      ...pitches.map((p) => ({ name: p.name, middle: p.middle, code: 'pitch', size: p.size })),
    ].filter((p) => Math.hypot(...p.middle) < data.radius);
    const rank = (p) => [/stadium/i.test(p.name), /sports? (complex|cent|ground|hall)|gymnasium|arena/i.test(p.name), p.code === 'pitch', p.code === 'sport'].indexOf(true);
    const best = known.filter((p) => rank(p) >= 0).sort((a, b) => rank(a) - rank(b) || b.size - a.size)[0];
    if (!best) return null;
    const [x, y] = free(...best.middle);
    return { x, y, name: best.name || 'Sports ground' };
  })();

  // Mapped trees stand where they are; the rest only dress open ground.
  const trees = pairs(data.trees);
  const open = (x, y) => !hit(x, y, 2.4) && !pitches.some(({ line }) => inside(x, y, line)) && !(ground && Math.hypot(x - ground.x, y - ground.y) < 13) && !(gate && Math.hypot(x - gate.x, y - gate.y) < 34) && !roadCells.has(`${Math.round(x / 5)},${Math.round(y / 5)}`);
  const extra = touch ? 700 : 2600;
  for (let tries = 0, added = 0; added < extra && tries < extra * 6; tries++) {
    let x, y;
    if (woods.length && tries % 2) {
      const wood = woods[Math.floor(random() * woods.length)];
      const p = wood[Math.floor(random() * wood.length)], c = centre(wood), t = random();
      [x, y] = [p[0] + (c[0] - p[0]) * t, p[1] + (c[1] - p[1]) * t];
    } else {
      const a = random() * Math.PI * 2, r = Math.sqrt(random()) * data.radius * 1.15;
      [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
    }
    if (open(x, y)) { trees.push([x, y]); added++; }
  }
  const palms = [], broad = [];
  trees.forEach((tree) => (random() < 0.24 ? palms : broad).push(tree));
  const shade = (geometry, hex) => {
    const c = new THREE.Color(hex);
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: flat.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    return flat;
  };
  const crown = (radius, x, y, z, hex) => {
    const geometry = new THREE.IcosahedronGeometry(radius, 2);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const wave = 1 + 0.16 * Math.sin(p.getX(i) * 5.1 + x * 3) * Math.cos(p.getZ(i) * 4.7 + z) + 0.08 * Math.sin(p.getY(i) * 9);
      p.setXYZ(i, p.getX(i) * wave, p.getY(i) * wave * 0.8, p.getZ(i) * wave);
    }
    // Soft foliage: light it as a rounded mass, not as facets.
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i).normalize(); geometry.attributes.normal.setXYZ(i, v.x, v.y, v.z); }
    return shade(geometry.translate(x, y, z), hex);
  };
  const broadGeometry = mergeGeometries([
    shade(new THREE.CylinderGeometry(0.15, 0.3, 3.2, 7).translate(0, 1.6, 0), '#6b4a32'),
    crown(1.9, 0, 4, 0, '#416f33'), crown(1.45, 1.3, 4.5, 0.5, '#548a3e'), crown(1.35, -1.1, 4.6, -0.7, '#4a7c38'), crown(1.2, 0.1, 5.4, 0.2, '#639a48'),
  ]);
  const fronds = Array.from({ length: 8 }, (_, i) => shade(
    new THREE.PlaneGeometry(3, 0.55, 2, 1).translate(1.5, 0, 0).rotateX(-Math.PI / 2).rotateZ(-0.42 - (i % 2) * 0.3).rotateY((i * Math.PI) / 4).translate(0, 7.6, 0),
    i % 2 ? '#5b9143' : '#6da44c',
  ));
  const palmGeometry = mergeGeometries([shade(new THREE.CylinderGeometry(0.13, 0.22, 7.6, 5).translate(0, 3.8, 0), '#7d6248'), ...fronds]);
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), scale = new THREE.Vector3();
  for (const [list, geometry] of [[broad, broadGeometry], [palms, palmGeometry]]) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), list.length);
    list.forEach(([x, y], i) => {
      const s = 0.75 + random() * 0.75;
      mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(x, 0, -y), turn.setFromAxisAngle(up, random() * 6.28), scale.set(s, s * (0.9 + random() * 0.25), s)));
    });
    mesh.castShadow = !touch;
    scene.add(mesh);
  }

  const places = [];
  const seen = new Set();
  const add = (name, kind, x, y, height, building = -1, type = '') => {
    const key = `${name}|${Math.round(x / 40)},${Math.round(y / 40)}`;
    if (!name || seen.has(key)) return;
    seen.add(key);
    const door = doors.get(building);
    places.push({ name, kind, type, x, y, height, building, door, size: buildings[building]?.size ?? 0 });
  };
  buildings.forEach((b, i) => add(b.name, kindOf(b.name), ...b.middle, b.height + 2, i));
  for (const [name, type, x, y] of data.places) add(titled(name), kindOf(`${name} ${type}`), x / 10, y / 10, 4.5, -1, type);
  for (const [kind, name, flat] of data.areas) if (kind === 'pitch' && name) add(name, 'Sport', ...centre(pairs(flat)), 4);

  const named = places.filter((p) => p.door && (p.kind === 'Learning' || p.kind === 'Place'));
  const roadPoints = data.roads.flatMap(([width, , flat]) => (width >= 3 ? pairs(flat) : []));
  const nearestRoad = roadPoints.reduce((best, p) => {
    const d = Math.hypot(...p);
    return d < best[0] ? [d, p] : best;
  }, [Infinity, [0, 0]])[1];
  // Begin where the most named buildings are close by, a few steps out from a door.
  const busiest = named.map((p) => [named.filter((q) => Math.hypot(p.x - q.x, p.y - q.y) < 110).length, p]).sort((a, b) => b[0] - a[0])[0]?.[1];
  const block = buildings.map((b) => [buildings.filter((o) => Math.hypot(b.middle[0] - o.middle[0], b.middle[1] - o.middle[1]) < 110).length, b]).sort((a, b) => b[0] - a[0])[0]?.[1];
  const gathering = busiest
    ? [...free(busiest.door.x + Math.sin(busiest.door.look + 0.7) * 30, busiest.door.y - Math.cos(busiest.door.look + 0.7) * 30), busiest.door.look + 0.55]
    : block ? (([x, y]) => [x, y, Math.atan2(-(block.middle[0] - x), block.middle[1] - y)])(free(block.middle[0] + 28, block.middle[1] - 28)) : [...free(...nearestRoad), 0];

  // Grass that keeps up with the walker.
  const SPAN = 34, blades = touch ? 2500 : 16000;
  const tuft = new THREE.BufferGeometry();
  const spikes = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3, dx = Math.cos(a) * 0.05, dz = Math.sin(a) * 0.05, lx = Math.cos(a * 2.1) * 0.13, lz = Math.sin(a * 2.1) * 0.13;
    spikes.push(-dx + lx * 0.4, 0, -dz + lz * 0.4, dx + lx * 0.4, 0, dz + lz * 0.4, lx * 1.6, 0.13 + (i % 3) * 0.05, lz * 1.6);
  }
  for (let i = 0; i < 45; i += 9) spikes.push(...spikes.slice(i, i + 3), ...spikes.slice(i + 6, i + 9), ...spikes.slice(i + 3, i + 6));
  tuft.setAttribute('position', new THREE.Float32BufferAttribute(spikes, 3));
  tuft.setAttribute('normal', new THREE.Float32BufferAttribute(spikes.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const grass = new THREE.InstancedMesh(tuft, new THREE.MeshLambertMaterial(), blades);
  const tufts = Array.from({ length: blades }, () => [random() * SPAN * 2 - SPAN, random() * SPAN * 2 - SPAN, random() * 6.28, 0.5 + random() * 0.75]);
  tufts.forEach((_, i) => grass.setColorAt(i, new THREE.Color().setHSL(0.2 + random() * 0.06, 0.42 + random() * 0.14, 0.17 + random() * 0.08)));
  grass.frustumCulled = false;
  grass.receiveShadow = shadows;
  scene.add(grass);
  const paved = data.roads.map(([width, , flat]) => [width / 2 + (width >= 4 ? 1 : 0.2), pairs(flat)]);
  const onRoad = (x, y) => {
    if (!roadCells.has(`${Math.round(x / 5)},${Math.round(y / 5)}`) && !roadCells.has(`${Math.round((x + 2.5) / 5)},${Math.round((y + 2.5) / 5)}`) && !roadCells.has(`${Math.round((x - 2.5) / 5)},${Math.round((y - 2.5) / 5)}`)) return false;
    return near.some(([half, p, q]) => {
      const dx = q[0] - p[0], dy = q[1] - p[1];
      const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - p[0] - dx * t, y - p[1] - dy * t) < half;
    });
  };
  let near = [], centreX = Infinity, centreY = Infinity;
  const spot = tufts.map(() => [NaN, NaN]);
  function sow(x, y) {
    if (Math.hypot(x - centreX, y - centreY) < 3) return;
    centreX = x; centreY = y;
    near = [];
    for (const [half, line] of paved)
      for (let i = 0; i < line.length - 1; i++)
        if (Math.min(line[i][0], line[i + 1][0]) < x + SPAN + 5 && Math.max(line[i][0], line[i + 1][0]) > x - SPAN - 5 && Math.min(line[i][1], line[i + 1][1]) < y + SPAN + 5 && Math.max(line[i][1], line[i + 1][1]) > y - SPAN - 5)
          near.push([half, line[i], line[i + 1]]);
    tufts.forEach(([ox, oy, a, size], i) => {
      const px = ox + Math.round((x - ox) / (SPAN * 2)) * SPAN * 2, py = oy + Math.round((y - oy) / (SPAN * 2)) * SPAN * 2;
      if (spot[i][0] === px && spot[i][1] === py) return;
      spot[i] = [px, py];
      place.position.set(px, 0, -py); place.rotation.y = a;
      place.scale.setScalar(hit(px, py, 0.7) || onRoad(px, py) ? 0 : size);
      place.updateMatrix();
      grass.setMatrixAt(i, place.matrix);
    });
    place.scale.setScalar(1);
    grass.instanceMatrix.needsUpdate = true;
  }

  const dome = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { horizon: { value: new THREE.Color() }, zenith: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, sun: { value: new THREE.Vector3(0, 1, 0) } },
    vertexShader: 'varying vec3 way; void main() { way = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 way; uniform vec3 horizon, zenith, glow, sun;
      void main() {
        vec3 d = normalize(way);
        float up = pow(clamp(d.y, 0.0, 1.0), 0.52);
        float near = max(dot(d, sun), 0.0);
        vec3 c = mix(horizon, zenith, up);
        c += glow * (pow(near, 7.0) * 0.22 + pow(near, 90.0) * 0.6 + smoothstep(0.99955, 0.9997, near) * 9.0);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -2;
  dome.userData.far = true;
  scene.add(dome);

  const puff = paint(256, (pen) => {
    const r2 = seeded(11);
    for (let i = 0; i < 46; i++) {
      const x = 40 + r2() * 176, y = 110 + r2() * 50 - Math.sin(((x - 40) / 176) * Math.PI) * 34, d = 18 + r2() * 30;
      const g = pen.createRadialGradient(x, y, 0, x, y, d);
      g.addColorStop(0, 'rgb(255 255 255 / 0.32)'); g.addColorStop(1, 'rgb(255 255 255 / 0)');
      pen.fillStyle = g; pen.fillRect(0, 0, 256, 256);
    }
  });
  const cloudMaterial = new THREE.SpriteMaterial({ map: puff, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
  const clouds = Array.from({ length: 30 }, () => {
    const cloud = new THREE.Sprite(cloudMaterial);
    const a = random() * 6.28, d = 900 + random() * 1900;
    cloud.position.set(Math.cos(a) * d, 340 + random() * 340, Math.sin(a) * d);
    const w = 420 + random() * 620;
    cloud.scale.set(w, w * 0.5, 1);
    cloud.userData.far = true;
    scene.add(cloud);
    return cloud;
  });
  const starPoints = [];
  for (let i = 0; i < 1300; i++) {
    const a = random() * 6.28, h = Math.asin(random());
    starPoints.push(Math.cos(a) * Math.cos(h) * 2400, Math.sin(h) * 2400 + 20, Math.sin(a) * Math.cos(h) * 2400);
  }
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starPoints, 3)), new THREE.PointsMaterial({ color: '#fff', size: 1.7, sizeAttenuation: false, fog: false, transparent: true }));
  stars.userData.far = true;
  scene.add(stars);

  const pmrem = renderer && new THREE.PMREMGenerator(renderer);
  let environment = null, lastHour = -9, dark = 0;
  const day = new THREE.Color('#bcd6e4'), dusk = new THREE.Color('#e0a17a'), night = new THREE.Color('#131c33');
  const highDay = new THREE.Color('#2f7fc4'), highDusk = new THREE.Color('#4d5f93'), highNight = new THREE.Color('#050913');
  const haze = new THREE.Color();
  const light = new THREE.Vector3();
  /** The sun for the hour in Lagos (WAT). */
  function setHour(hour) {
    if (Math.abs(hour - lastHour) < 0.04) return;
    lastHour = hour;
    const angle = ((hour - 6.6) / 12) * Math.PI;
    const rise = Math.sin(angle);
    const bright = THREE.MathUtils.smoothstep(rise, -0.12, 0.35);
    dark = 1 - bright;
    haze.copy(night).lerp(dusk, THREE.MathUtils.smoothstep(rise, -0.28, 0.06)).lerp(day, THREE.MathUtils.smoothstep(rise, 0.04, 0.4));
    scene.fog.color.copy(haze);
    const { horizon, zenith, glow: halo, sun: way } = dome.material.uniforms;
    horizon.value.copy(haze);
    zenith.value.copy(highNight).lerp(highDusk, THREE.MathUtils.smoothstep(rise, -0.3, 0.05)).lerp(highDay, THREE.MathUtils.smoothstep(rise, 0.02, 0.4));
    halo.value.set(rise < 0.3 ? '#ff9a55' : '#fff0cf').multiplyScalar(THREE.MathUtils.smoothstep(rise, -0.15, 0.1));
    way.value.set(Math.cos(angle), rise, 0.42).normalize();
    if (pmrem) {
      const only = new THREE.Scene();
      only.add(dome);
      environment?.dispose();
      environment = pmrem.fromScene(only, 0, 1, 9000);
      scene.add(dome);
      scene.environment = environment.texture;
    }
    scene.environmentIntensity = 0.3 + 0.3 * bright;
    hemisphere.intensity = 1.25 - bright * 0.4;
    hemisphere.color.set('#8ea2d6').lerp(new THREE.Color('#e6f4ff'), bright);
    sun.intensity = 0.95 + bright * 2.15;
    sun.color.set('#9fb4ff').lerp(new THREE.Color(rise < 0.35 ? '#ffb877' : '#fff0d2'), bright);
    light.set(Math.cos(angle), Math.max(0.3, Math.abs(rise)), 0.42).normalize();
    for (const material of wallMaterials) { material.emissive.set('#fff'); material.emissiveIntensity = dark * 1.25; }
    bulbMaterial.color.set('#cfc9bc').lerp(new THREE.Color('#ffdca0').multiplyScalar(3), dark);
    cloudMaterial.color.copy(haze).lerp(new THREE.Color('#ffffff'), bright * 0.9);
    cloudMaterial.opacity = 0.25 + bright * 0.6;
    stars.material.opacity = Math.max(0, dark * 1.4 - 0.4);
  }

  return {
    scene, places, buildings, ground, gate, roads: data.roads, free, setHour,
    hit: (x, y, margin) => hit(x, y, margin) || (posts.size > 0 && posts.has(`${Math.round(x / 2)},${Math.round(y / 2)}`)),
    solid: hit,
    get dark() { return dark; },
    radius: data.radius * 1.1,
    start: gathering,
    followSun(x, z) {
      sun.target.position.set(x, 0, z);
      sun.position.set(x, 0, z).addScaledVector(light, 240);
      dome.position.set(x, 0, z);
      stars.position.set(x, 0, z);
      sow(x, -z);
      if (dark > 0.4) {
        const close = lamps.map(([lx, ly]) => [Math.hypot(lx - x, ly + z), lx, ly]).sort((a, b) => a[0] - b[0]);
        pools.forEach((pool, i) => { const c = close[i]; if (!c) return; pool.position.set(c[1], 6, -c[2]); pool.intensity = 90 * dark; });
      } else for (const pool of pools) pool.intensity = 0;
      for (const cloud of clouds) cloud.position.x = cloud.position.x > 3000 ? -3000 : cloud.position.x + 0.03;
    },
    dispose() {
      environment?.dispose(); pmrem?.dispose();
      scene.traverse((o) => {
        o.geometry?.dispose();
        for (const key of ['map', 'emissiveMap']) o.material?.[key]?.dispose();
        o.material?.dispose();
      });
      sun.shadow.map?.dispose();
    },
  };
}
