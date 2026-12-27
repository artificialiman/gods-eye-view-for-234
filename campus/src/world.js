import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kindOf } from './data.js';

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
      for (const i of face) this.vertex(ring[i][0], height, ring[i][1], ring[i][0] / 8, ring[i][1] / 8);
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
      for (const c of [r0, r1, l1, r0, l1, l0]) this.vertex(c[0], height, c[1], c[0] / 8, c[1] / 8);
    }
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

// One 3.2 m bay, one storey: louvred window behind burglary bars.
const facade = () => paint(128, (pen, s) => {
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, s, s);
  pen.fillStyle = '#d8d2c8'; pen.fillRect(0, s - 7, s, 7);
  pen.fillStyle = '#8d857a'; pen.fillRect(31, 33, 66, 58);
  pen.fillStyle = '#3d4a50'; pen.fillRect(35, 37, 58, 50);
  pen.fillStyle = '#5f7078';
  for (let y = 41; y < 86; y += 9) pen.fillRect(35, y, 58, 3);
  pen.fillStyle = '#cfc6b6'; pen.fillRect(62, 37, 4, 50); pen.fillRect(27, 91, 74, 5);
});
const glow = () => {
  const texture = paint(256, (pen) => {
    pen.fillStyle = '#000'; pen.fillRect(0, 0, 256, 256);
    [[0, 0, '#ffd9a0'], [128, 0, '#1a130a'], [0, 128, '#0a0805'], [128, 128, '#ffe9c4']].forEach(([x, y, c]) => {
      pen.fillStyle = c; pen.fillRect(x + 35, y + 37, 58, 50);
    });
  });
  texture.repeat.set(0.5, 0.5);
  return texture;
};
const grain = (low, high) => paint(128, (pen, s) => {
  const random = seeded(7);
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, s, s);
  for (let i = 0; i < 1500; i++) {
    const v = Math.round((low + random() * (high - low)) * 255);
    pen.fillStyle = `rgb(${v},${v},${v})`;
    pen.fillRect(random() * s, random() * s, 1 + random() * 3, 1 + random() * 3);
  }
});

function heightOf(mapped, size, random) {
  if (mapped) return mapped / 10;
  if (size < 60) return 3.3;
  if (size < 260) return 3.8;
  return random() < 0.45 ? 4 : size < 900 ? 7 : 10.2;
}

export function createWorld(data, { touch }) {
  const random = seeded(data.buildings.length * 97 + data.roads.length);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#cfe0e6', 160, 620);
  const sky = new THREE.HemisphereLight('#dff1ff', '#8c7355', 1.5);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.8);
  sun.castShadow = !touch;
  if (!touch) {
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 1, far: 420 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.35;
  }
  scene.add(sky, sun, sun.target);

  const soil = grain(0.8, 1);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1600, 48).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: '#8fa05a', map: soil.clone() }),
  );
  ground.material.map.repeat.set(180, 180);
  ground.receiveShadow = true;
  scene.add(ground);

  const buildings = [];
  const grid = new Map();
  const walls = new Mesher(), roofs = new Mesher(), floor = new Mesher(), water = new Mesher();

  for (const [name, mapped, flat] of data.buildings) {
    let ring = pairs(flat);
    let size = area(ring);
    if (size < 0) { ring = ring.reverse(); size = -size; }
    if (size < 6) continue;
    const height = heightOf(mapped, size, random);
    const middle = centre(ring);
    const index = buildings.push({ name, ring, height, middle }) - 1;
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    for (let gx = Math.floor((Math.min(...xs) - 1) / CELL); gx <= Math.floor((Math.max(...xs) + 1) / CELL); gx++)
      for (let gy = Math.floor((Math.min(...ys) - 1) / CELL); gy <= Math.floor((Math.max(...ys) + 1) / CELL); gy++) {
        const key = `${gx},${gy}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(index);
      }

    walls.tint.set(WALLS[Math.floor(random() * WALLS.length)]);
    const storeys = Math.max(1, Math.round(height / 3.4));
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const bays = length < 2 ? 0 : Math.max(1, Math.round(length / 3.2));
      walls.vertex(p[0], 0, p[1], 0, 0); walls.vertex(q[0], 0, q[1], bays, 0); walls.vertex(q[0], height, q[1], bays, storeys);
      walls.vertex(p[0], 0, p[1], 0, 0); walls.vertex(q[0], height, q[1], bays, storeys); walls.vertex(p[0], height, p[1], 0, storeys);
    });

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
  const woods = [];
  for (const [kind, name, flat] of data.areas) {
    const line = pairs(flat);
    if (kind === 'river') { water.ribbon(line, 14, 0.04); continue; }
    const first = line[0], last = line.at(-1);
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.3) line.pop();
    if (line.length < 3) continue;
    if (area(line) < 0) line.reverse();
    if (kind === 'water') { water.flat(line, 0.06); continue; }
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
  const wallMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, map: facade(), emissiveMap: lit, emissive: '#000' });
  const parts = [
    walls.mesh(wallMaterial),
    roofs.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, map: soil })),
    floor.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, map: soil })),
    water.mesh(new THREE.MeshLambertMaterial({ color: '#5c9db0' })),
  ];
  parts.forEach((mesh, i) => { mesh.castShadow = i < 2; mesh.receiveShadow = true; });
  scene.add(...parts);

  /** The building at a point, with a margin for a person's width. */
  const hit = (x, y, margin = 0.45) => {
    const near = grid.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`);
    if (!near) return false;
    return near.some((i) => {
      const { ring } = buildings[i];
      return inside(x, y, ring) || inside(x + margin, y, ring) || inside(x - margin, y, ring) || inside(x, y + margin, ring) || inside(x, y - margin, ring);
    });
  };

  // Mapped trees stand where they are; the rest only dress open ground.
  const trees = pairs(data.trees);
  const open = (x, y) => !hit(x, y, 2.4) && !roadCells.has(`${Math.round(x / 5)},${Math.round(y / 5)}`);
  const extra = touch ? 420 : 900;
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
  const broadGeometry = mergeGeometries([
    shade(new THREE.CylinderGeometry(0.16, 0.26, 2.6, 5).translate(0, 1.3, 0), '#6b4a32'),
    shade(new THREE.IcosahedronGeometry(2.1).scale(1, 0.78, 1).translate(0, 3.7, 0), '#4d7f3c'),
    shade(new THREE.IcosahedronGeometry(1.5).scale(1, 0.8, 1).translate(1.1, 4.5, 0.4), '#5e9146'),
  ]);
  const fronds = Array.from({ length: 8 }, (_, i) => shade(
    new THREE.PlaneGeometry(3, 0.55, 2, 1).translate(1.5, 0, 0).rotateX(-Math.PI / 2).rotateZ(-0.42 - (i % 2) * 0.3).rotateY((i * Math.PI) / 4).translate(0, 7.6, 0),
    i % 2 ? '#5b9143' : '#6da44c',
  ));
  const palmGeometry = mergeGeometries([shade(new THREE.CylinderGeometry(0.13, 0.22, 7.6, 5).translate(0, 3.8, 0), '#7d6248'), ...fronds]);
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), scale = new THREE.Vector3();
  for (const [list, geometry] of [[broad, broadGeometry], [palms, palmGeometry]]) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), list.length);
    list.forEach(([x, y], i) => {
      const s = 0.75 + random() * 0.75;
      mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(x, 0, -y), turn.setFromAxisAngle(up, random() * 6.28), scale.set(s, s * (0.9 + random() * 0.25), s)));
    });
    mesh.castShadow = !touch;
    scene.add(mesh);
  }

  const places = [];
  const seen = new Set();
  const add = (name, kind, x, y, height) => {
    const key = `${name}|${Math.round(x / 40)},${Math.round(y / 40)}`;
    if (!name || seen.has(key)) return;
    seen.add(key);
    places.push({ name, kind, x, y, height });
  };
  for (const b of buildings) add(b.name, kindOf(b.name), ...b.middle, b.height + 2);
  for (const [name, type, x, y] of data.places) add(name, kindOf(`${name} ${type}`), x / 10, y / 10, 4.5);
  for (const [kind, name, flat] of data.areas) if (kind === 'pitch' && name) add(name, 'Sport', ...centre(pairs(flat)), 4);

  /** Nearest free standing spot to a point. */
  const free = (x, y) => {
    for (let r = 0; r < 120; r += 2.5)
      for (let a = 0; a < 6.28; a += r ? Math.max(0.2, 3 / r) : 7) {
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (!hit(px, py, 1.2)) return [px, py];
      }
    return [x, y];
  };
  const roadPoints = data.roads.flatMap(([width, , flat]) => (width >= 3 ? pairs(flat) : []));
  const nearestRoad = roadPoints.reduce((best, p) => {
    const d = Math.hypot(...p);
    return d < best[0] ? [d, p] : best;
  }, [Infinity, [0, 0]])[1];

  const day = new THREE.Color('#a9d2ea'), dusk = new THREE.Color('#e9a878'), night = new THREE.Color('#141c33');
  const back = new THREE.Color();
  const light = new THREE.Vector3();
  /** Real sun for the hour in Lagos (WAT). */
  function setHour(hour) {
    const angle = ((hour - 6.6) / 12) * Math.PI;
    const rise = Math.sin(angle);
    const bright = THREE.MathUtils.smoothstep(rise, -0.12, 0.35);
    back.copy(night).lerp(dusk, THREE.MathUtils.smoothstep(rise, -0.28, 0.06)).lerp(day, THREE.MathUtils.smoothstep(rise, 0.04, 0.4));
    scene.background = back;
    scene.fog.color.copy(back);
    sky.intensity = 0.65 + bright * 1.2;
    sky.color.set('#8ea2d6').lerp(new THREE.Color('#e6f4ff'), bright);
    sun.intensity = 0.35 + bright * 2.6;
    sun.color.set('#9fb4ff').lerp(new THREE.Color(rise < 0.35 ? '#ffc98d' : '#fff1d6'), bright);
    light.set(Math.cos(angle), Math.max(0.32, Math.abs(rise)), 0.42).normalize();
    wallMaterial.emissive.set(bright < 0.5 ? '#ffffff' : '#000000');
    wallMaterial.emissiveIntensity = (1 - bright) * 0.95;
  }

  return {
    scene, places, hit, free, setHour,
    radius: data.radius * 1.1,
    start: free(...nearestRoad),
    followSun(x, z) {
      sun.target.position.set(x, 0, z);
      sun.position.set(x, 0, z).addScaledVector(light, 200);
    },
    dispose() {
      scene.traverse((o) => {
        o.geometry?.dispose();
        for (const key of ['map', 'emissiveMap']) o.material?.[key]?.dispose();
        o.material?.dispose();
      });
      sun.shadow.map?.dispose();
    },
  };
}
