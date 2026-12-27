import * as THREE from 'three';

/** Puts Bienvenue's finds inside lecture halls and its results board on the sports ground. */
const COLORS = { exam: ['#3f7fd0', '#dcebff'], event: ['#2f9a63', '#e2f7e6'], giveaway: ['#e0982c', '#fff1cf'] };
const REACH = 2.6;
const seeded = (text) => {
  let seed = 2166136261;
  for (const letter of text) seed = Math.imul(seed ^ letter.charCodeAt(0), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

function egg(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const pen = canvas.getContext('2d'), [base, band] = COLORS[kind];
  pen.fillStyle = base; pen.fillRect(0, 0, 128, 128);
  pen.strokeStyle = pen.fillStyle = band; pen.lineWidth = 7;
  pen.beginPath();
  for (let x = 0; x <= 128; x += 16) pen.lineTo(x, x % 32 ? 52 : 70);
  pen.stroke();
  for (let x = 8; x < 128; x += 16) for (const y of [34, 88]) { pen.beginPath(); pen.arc(x, y, 3.6, 0, 7); pen.fill(); }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.SphereGeometry(0.15, 24, 18);
  const p = geometry.attributes.position;
  // Narrower towards the top, and standing on its own base.
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 - y * 1.3; p.setXYZ(i, p.getX(i) * k, y * 1.35 + 0.2, p.getZ(i) * k); }
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.35, roughness: 0.35 }));
}

function board(label, rows) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 576;
  const pen = canvas.getContext('2d');
  const font = (weight, size) => { pen.font = `${weight} ${size}px "Bricolage Grotesque Variable", sans-serif`; };
  pen.fillStyle = '#14261d'; pen.fillRect(0, 0, 1024, 576);
  pen.fillStyle = '#f0b45c'; font(700, 58); pen.fillText(label, 48, 92, 928);
  rows.slice(0, 3).forEach((row, i) => {
    const y = 178 + i * 142;
    pen.fillStyle = '#fdf6e6'; font(650, 44); pen.fillText(row.title, 48, y, 928);
    pen.fillStyle = '#cfe0d2'; font(480, 38); pen.fillText(row.mine || row.text, 48, y + 52, 928);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const group = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: '#3a4540', roughness: 0.5, metalness: 0.4 });
  const box = (w, h, d, x, y, z) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frame); mesh.position.set(x, y, z); mesh.castShadow = true; group.add(mesh); };
  box(7.5, 4.3, 0.25, 0, 3.7, 0);
  for (const x of [-3, 3]) box(0.22, 1.7, 0.22, x, 0.8, 0);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 4.05), new THREE.MeshStandardMaterial({ map, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.45, roughness: 0.5 }));
  face.position.set(0, 3.7, 0.14);
  group.add(face);
  return group;
}

/** The same school always hides the same find in the same place, on every device. */
export function createFinds({ campus, world, halls, rows, results, found }) {
  const random = seeded(campus.id);
  const mixed = halls.map((hall) => [random(), hall]).sort((a, b) => a[0] - b[0]).map(([, hall]) => hall);
  const inside = new Map();
  const stops = [];
  let live = [], clock = 0;
  const drop = (scene, row, x, y, height) => {
    const mesh = egg(row.kind);
    mesh.position.set(x, height, -y);
    scene.add(mesh);
    live.push({ row, x, y, height, mesh, scene });
  };
  const wanted = rows.filter((row) => !found.includes(row.id));
  if (mixed.length) rows.forEach((row, i) => {
    const hall = mixed[i % mixed.length];
    const spot = Array.from({ length: 4 }, random);
    if (wanted.includes(row)) inside.set(hall, [...(inside.get(hall) ?? []), [row, spot]]);
  });
  else {
    // No hall is named on this map yet: beside the largest buildings instead.
    const large = [...world.buildings].sort((a, b) => b.size - a.size).slice(0, rows.length);
    rows.forEach((row, i) => { const [x, y] = world.free(...large[i % large.length].middle); if (wanted.includes(row)) { drop(world.scene, row, x, y, 0.05); stops.push({ name: 'Hidden find', x, y, hides: true, rows: [row] }); } });
  }
  for (const [place, list] of inside) stops.push({ name: place.name, place, hides: true, rows: list.map(([row]) => row) });

  const [sx, sy, look] = world.start;
  const spot = world.ground ?? (([x, y]) => ({ x, y, name: 'Notice board' }))(world.free(sx - Math.sin(look - 0.5) * 16, sy + Math.cos(look - 0.5) * 16));
  const sign = results.length ? { ...spot, label: world.ground ? spot.name : 'Campus sport' } : null;
  if (sign) {
    const mesh = board(`${campus.label} · ${sign.label}`, results);
    mesh.position.set(sign.x, 0, -sign.y);
    mesh.rotation.y = Math.atan2(sx - sign.x, -(sy - sign.y));
    // Stand in front of the board, facing it.
    const away = mesh.rotation.y;
    sign.front = { x: sign.x + Math.sin(away) * 9, y: sign.y - Math.cos(away) * 9, look: away };
    world.scene.add(mesh);
  }
  return {
    sign, stops,
    /** How many are still hidden in this hall. */
    here: (hall) => live.filter((one) => one.scene === hall.scene).length,
    enter(place, hall) { for (const [row, spot] of inside.get(place) ?? []) { let i = 0; const [x, y, height] = hall.desk(() => spot[i++ % 4]); drop(hall.scene, row, x, y, height); } },
    leave(hall) { live = live.filter((item) => item.scene !== hall.scene); },
    /** The find within reach, or the board. */
    near(x, y, hall) {
      const scene = (hall ?? world).scene;
      const item = live.find((one) => one.scene === scene && Math.hypot(one.x - x, one.y - y) < REACH);
      if (item) return item;
      return !hall && sign && Math.hypot(sign.x - x, sign.y - y) < 11 ? sign : null;
    },
    take(item) {
      item.mesh.removeFromParent();
      item.mesh.geometry.dispose(); item.mesh.material.map.dispose(); item.mesh.material.dispose();
      live = live.filter((one) => one !== item);
      for (const [hall, list] of inside) inside.set(hall, list.filter(([row]) => row !== item.row));
    },
    turn(dt) { clock += dt; for (const { mesh, height } of live) { mesh.rotation.y = clock * 1.4; mesh.position.y = height + Math.abs(Math.sin(clock * 2.2)) * 0.07; } },
  };
}
