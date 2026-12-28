import * as THREE from 'three';
import { hasGate, realGate } from './gates.js';

/** The main gate, what waits there, and the way from it to each stop. x east, y north, metres. */
const pairs = (flat) => Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2] / 10, flat[i * 2 + 1] / 10]);
const inside = (x, y, ring) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * Where the widest road crosses the campus boundary; a gate on the map close
 * to a crossing wins. `mapped` says which of the two it was.
 */
export function mainGate(data) {
  const rings = (data.outline ?? []).map(pairs);
  const within = ([x, y]) => rings.some((ring) => inside(x, y, ring));
  const roads = data.roads.map(([width, name, flat]) => ({ width, name, line: pairs(flat) }));
  const marks = [
    ...(data.gates ?? []).map(([name, x, y]) => [name, x / 10, y / 10]),
    ...data.buildings.filter(([name]) => /\bgate\b/i.test(name)).map(([name, , flat]) => [name, ...pairs(flat)[0]]),
  ];
  const wide = roads.filter((r) => r.width >= 7);
  let best = null;
  for (const { width, name, line } of roads) for (let i = 0; i < line.length - 1; i++) {
    if (width < 4) break;
    const p = line[i], q = line[i + 1], from = within(p);
    if (from === within(q)) continue;
    // Halve the step until the boundary is found.
    let low = 0, high = 1;
    for (let k = 0; k < 12; k++) { const t = (low + high) / 2; if (within([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]) === from) low = t; else high = t; }
    const at = [p[0] + (q[0] - p[0]) * low, p[1] + (q[1] - p[1]) * low];
    if (Math.hypot(...at) > data.radius) continue;
    const mark = marks.filter((m) => apart([m[1], m[2]], at) < 60).sort((a, b) => /main/i.test(b[0]) - /main/i.test(a[0]))[0];
    const highway = wide.some((r) => r.line.some((s) => apart(s, at) < 70));
    const score = width * 4 + (highway ? 12 : 0) + (/universit|campus|main|gate/i.test(name) ? 14 : 0)
      + (mark ? (/main/i.test(mark[0]) ? 80 : 30) : 0) - Math.hypot(...at) / 150;
    if (best && best.score >= score) continue;
    const [ux, uy] = [(q[0] - p[0]) * (from ? -1 : 1), (q[1] - p[1]) * (from ? -1 : 1)], d = Math.hypot(ux, uy) || 1;
    best = { score, x: at[0], y: at[1], ux: ux / d, uy: uy / d, width, mapped: Boolean(mark) };
  }
  if (!best) return null;
  best.look = Math.atan2(-best.ux, best.uy);
  return best;
}

const TONES = { questions: '#c8502f', brochure: '#2f7a55', magazine: '#2d5f9e' };
/** The school's own gate where it is modelled, else a plain one with its name; and the stand of papers. */
export function buildGate(gate, { id, name }) {
  const group = new THREE.Group();
  group.position.set(gate.x, 0, -gate.y);
  group.rotation.y = gate.look;
  const material = (color, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
  const box = (w, h, d, x, y, z, mat) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh; };
  const wood = material('#6b4128', 0.6);
  const plain = () => {
    const stone = material('#e9decb'), cap = material('#8f4b34');
    const half = gate.width / 2 + 2.6;
    for (const side of [-1, 1]) {
      box(1.7, 6.6, 1.7, side * half, 3.3, 0, stone);
      box(2.1, 0.45, 2.1, side * half, 0.22, 0, cap);
      box(2.1, 0.35, 2.1, side * half, 6.7, 0, cap);
      box(6, 2.2, 0.35, side * (half + 3.8), 1.1, 0, stone);
    }
    box(half * 2 + 3.2, 1.9, 0.9, 0, 7.8, 0, stone);
    box(half * 2 + 3.8, 0.25, 1.4, 0, 8.85, 0, cap);
    const canvas = document.createElement('canvas');
    canvas.width = 2048; canvas.height = 256;
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#23412f'; pen.fillRect(0, 0, 2048, 256);
    pen.fillStyle = '#fdf6e6'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
    pen.font = '700 132px "Bricolage Grotesque Variable", sans-serif';
    pen.fillText(name, 1024, 136, 1960);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const wide = Math.min(half * 2 + 2.4, 12.8);
    for (const back of [0, 1]) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide / 8), new THREE.MeshStandardMaterial({ map, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.25 }));
      face.position.set(0, 7.8, back ? -0.47 : 0.47);
      face.rotation.y = back * Math.PI;
      group.add(face);
    }
  };
  if (hasGate(id)) realGate(group, id, gate.width); else plain();
  // The stand is on the arriving side, to the right of the road.
  const sx = gate.width / 2 + 0.4, sz = 6;
  box(2.7, 0.1, 0.8, sx, 1.02, sz, wood);
  for (const x of [-1.15, 1.15]) box(0.12, 1, 0.6, sx + x, 0.5, sz, wood);
  Object.values(TONES).forEach((tone, i) => {
    const paper = box(0.56, 0.78, 0.06, sx - 0.85 + i * 0.85, 1.44, sz, material(tone, 0.5));
    paper.rotation.x = -0.22;
    const band = box(0.4, 0.1, 0.02, sx - 0.85 + i * 0.85, 1.58, sz + 0.02, material('#fbf3e6'));
    band.rotation.x = -0.22;
  });
  const cos = Math.cos(gate.look), sin = Math.sin(gate.look);
  const spot = (x, z) => ({ x: gate.x + x * cos + z * sin, y: gate.y + x * sin - z * cos });
  return { group, stand: spot(sx, sz), start: spot(gate.width / 4, hasGate(id) ? 30 : 24) };
}

/** Shortest way along the mapped roads, or a straight line where they do not join. */
export function createRoutes(roads) {
  const nodes = new Map();
  const node = (x, y) => { const key = `${x},${y}`; if (!nodes.has(key)) nodes.set(key, { x: x / 10, y: y / 10, next: [] }); return nodes.get(key); };
  for (const [, , flat] of roads) for (let i = 0; i < flat.length - 3; i += 2) {
    const a = node(flat[i], flat[i + 1]), b = node(flat[i + 2], flat[i + 3]), d = Math.hypot(a.x - b.x, a.y - b.y);
    a.next.push([b, d]); b.next.push([a, d]);
  }
  const all = [...nodes.values()];
  const nearest = (p, some) => { let best = null, least = Infinity; for (const n of some) { const d = Math.hypot(n.x - p.x, n.y - p.y); if (d < least) { least = d; best = n; } } return best; };
  return function way(from, to) {
    const start = nearest(from, all);
    if (!start) return [from, to];
    const cost = new Map([[start, 0]]), back = new Map(), done = new Set(), heap = [[0, start]];
    const push = (item) => { let i = heap.push(item) - 1; while (i && heap[(i - 1) >> 1][0] > heap[i][0]) { const p = (i - 1) >> 1; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => {
      const top = heap[0], end = heap.pop();
      if (heap.length) {
        heap[0] = end;
        for (let i = 0; ;) { let k = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[k][0]) k = c; if (k === i) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; }
      }
      return top;
    };
    while (heap.length) {
      const [d, n] = pop();
      if (done.has(n)) continue;
      done.add(n);
      for (const [m, step] of n.next) if (d + step < (cost.get(m) ?? Infinity)) { cost.set(m, d + step); back.set(m, n); push([d + step, m]); }
    }
    // The nearest road that can be reached, not only the nearest road.
    const end = nearest(to, done);
    const path = [to];
    for (let n = end; n; n = back.get(n)) path.push(n);
    path.push(from);
    return path.reverse();
  };
}

/** Marks on the ground from the student to the next stop. */
export function createTrail(scene, way) {
  const shape = new THREE.Shape([[-0.55, -0.35], [0, 0.25], [0.55, -0.35], [0.55, 0.05], [0, 0.65], [-0.55, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)));
  const COUNT = 26, GAP = 4;
  const mesh = new THREE.InstancedMesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffc24d', side: THREE.DoubleSide }), COUNT);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const put = new THREE.Object3D();
  let path = null, target = null, left = 0;
  return {
    get left() { return left; },
    to(next) { target = next; path = null; if (!next) { mesh.count = 0; left = 0; } },
    update(x, y) {
      if (!target) return;
      let near = 0, off = Infinity;
      const search = () => {
        off = Infinity;
        for (let i = 0; i < path.length - 1; i++) {
          const [a, b] = [path[i], path[i + 1]], dx = b.x - a.x, dy = b.y - a.y;
          const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
          const d = Math.hypot(x - a.x - dx * t, y - a.y - dy * t);
          if (d < off) { off = d; near = i + t; }
        }
      };
      if (path) search();
      if (!path || off > 22) { path = way({ x, y }, target); search(); }
      const first = Math.floor(near), t = near - first, a = path[first], b = path[first + 1] ?? a;
      const line = [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, ...path.slice(first + 1)];
      let n = 0, carry = GAP;
      left = 0;
      for (let i = 0; i < line.length - 1; i++) {
        const [p, q] = [line[i], line[i + 1]], d = Math.hypot(q.x - p.x, q.y - p.y);
        for (; carry <= d && n < COUNT; carry += GAP) {
          put.position.set(p.x + ((q.x - p.x) * carry) / d, 0.16, -(p.y + ((q.y - p.y) * carry) / d));
          put.rotation.y = Math.atan2(-(q.x - p.x), q.y - p.y);
          put.updateMatrix();
          mesh.setMatrixAt(n++, put.matrix);
        }
        carry -= d; left += d;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
