import * as THREE from 'three';
import { OWNERS } from './data.js';

/** The map of Nigeria: onboarding, and where Map returns to. 1 unit = 10 km. */
const ROOT3 = Math.sqrt(3);
const project = (lon, lat) => [(lon - 8) * 10.99, (lat - 9.1) * 11.057];

// Vegetation belts by latitude, south to north; approximate.
const BELTS = [
  [4.9, '#3f7a55'], [6.6, '#4a8a4a'], [8.2, '#7b9f50'], [10.6, '#a9ab59'], [12.3, '#c5b06a'], [99, '#d6bf86'],
];

export function createMap({ nigeria, campuses }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7fb0c0');
  scene.fog = new THREE.Fog('#7fb0c0', 190, 420);
  scene.add(new THREE.HemisphereLight('#fff6e6', '#6b5a45', 1.9));
  const sun = new THREE.DirectionalLight('#fff0d4', 2.6);
  sun.position.set(-60, 90, 50);
  scene.add(sun);

  const { size, hexes, states, rivers } = nigeria;
  const top = new Map();
  const at = (column, row) => [size * ROOT3 * (column + (row & 1) / 2), size * 1.5 * row];
  const lift = (metres) => 1.2 + Math.max(0, metres) / 330;

  const geometry = new THREE.CylinderGeometry(size * 0.985, size * 0.985, 1, 6).translate(0, -0.5, 0);
  const tiles = new THREE.InstancedMesh(geometry, new THREE.MeshLambertMaterial({ flatShading: true }), hexes.length);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  const next = new THREE.Color();
  hexes.forEach(([column, row, state, metres], i) => {
    const [x, y] = at(column, row);
    const height = lift(metres);
    top.set(`${column},${row}`, { height, state });
    tiles.setMatrixAt(i, matrix.makeScale(1, height + 1.5, 1).setPosition(x, height, -y));
    const lat = y / 11.057 + 9.1;
    const belt = BELTS.findIndex(([limit]) => lat < limit);
    color.set(BELTS[belt][1]);
    const low = belt ? BELTS[belt - 1][0] : 4;
    color.lerp(next.set(BELTS[Math.min(belt + 1, BELTS.length - 1)][1]), Math.min(1, ((lat - low) / 1.9) * 0.6));
    if (metres > 700) color.lerp(next.set('#8d8a70'), Math.min(0.75, (metres - 700) / 900));
    const grain = Math.sin(column * 12.9898 + row * 78.233) * 43758.5453;
    tiles.setColorAt(i, color.multiplyScalar(0.93 + (grain - Math.floor(grain)) * 0.14));
  });
  scene.add(tiles);

  const sea = new THREE.Mesh(new THREE.CircleGeometry(460, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#4f8ea3' }));
  sea.position.y = -0.2;
  scene.add(sea);

  const hexAt = (x, y) => {
    const row0 = Math.round(y / (size * 1.5));
    let best = null;
    for (let row = row0 - 1; row <= row0 + 1; row++) {
      const column0 = Math.round(x / (size * ROOT3) - (row & 1) / 2);
      for (let column = column0 - 1; column <= column0 + 1; column++) {
        const [hx, hy] = at(column, row);
        const d = (hx - x) ** 2 + (hy - y) ** 2;
        const tile = top.get(`${column},${row}`);
        if (tile && (!best || d < best.d)) best = { d, ...tile };
      }
    }
    return best;
  };

  // State borders: hex edges whose two sides are different states.
  const border = [];
  for (const [column, row, state] of hexes) {
    const [x, y] = at(column, row);
    const odd = row & 1;
    const sides = [[1, 0, -30, 30], [odd, 1, 30, 90], [odd - 1, 1, 90, 150]];
    const back = [[-1, 0, 150, 210], [odd - 1, -1, 210, 270], [odd, -1, 270, 330]];
    for (const [dc, dr, from, to] of [...sides, ...back]) {
      const other = top.get(`${column + dc},${row + dr}`);
      const forward = sides.some((s) => s[0] === dc && s[1] === dr);
      if (other && (other.state === state || !forward)) continue;
      const height = Math.max(top.get(`${column},${row}`).height, other?.height ?? 0) + 0.06;
      for (const degrees of [from, to]) {
        const a = (degrees * Math.PI) / 180;
        border.push(x + Math.cos(a) * size, height, -(y + Math.sin(a) * size));
      }
    }
  }
  scene.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(border, 3)),
    new THREE.LineBasicMaterial({ color: '#fff3dc', transparent: true, opacity: 0.6 }),
  ));

  for (const [name, points] of rivers) {
    const wide = name === 'Niger' || name === 'Benue' ? 0.34 : 0.15;
    let run = [];
    const flush = () => {
      if (run.length > 2) {
        const curve = new THREE.CatmullRomCurve3(run);
        const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, run.length * 4, wide, 4), new THREE.MeshLambertMaterial({ color: '#5fa9c4' }));
        scene.add(mesh);
      }
      run = [];
    };
    for (const [lon, lat] of points) {
      const [x, y] = project(lon, lat);
      const tile = hexAt(x, y);
      if (tile && tile.d < size * size) run.push(new THREE.Vector3(x, tile.height + 0.05, -y));
      else flush();
    }
    flush();
  }

  // State names, painted on the land.
  states.forEach((name, index) => {
    const own = hexes.filter((h) => h[2] === index);
    if (!own.length) return;
    let x = 0, y = 0, high = 0;
    for (const [c, r, , metres] of own) {
      const p = at(c, r);
      x += p[0]; y += p[1]; high = Math.max(high, lift(metres));
    }
    x /= own.length; y /= own.length;
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 64;
    const pen = canvas.getContext('2d');
    pen.font = '600 40px "Bricolage Grotesque Variable", sans-serif';
    pen.letterSpacing = '9px';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillStyle = '#2c1c11';
    pen.fillText(name.toUpperCase(), 256, 34, 500);
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 8;
    const width = Math.min(15, Math.max(6, Math.sqrt(own.length) * 2.5));
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(width, width / 8).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    label.position.set(x, high + 0.15, -y);
    scene.add(label);
  });

  const pins = campuses.map((campus) => {
    const [x, y] = project(campus.lon, campus.lat);
    const height = hexAt(x, y)?.height ?? 1.2;
    return { campus, position: new THREE.Vector3(x, height, -y) };
  });
  const heads = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.42), new THREE.MeshLambertMaterial(), pins.length);
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 5).translate(0, 0.8, 0), new THREE.MeshLambertMaterial({ color: '#fff3dc' }), pins.length);
  scene.add(heads, stems);

  let marks = null;
  let place = null;
  const camera = new THREE.PerspectiveCamera(38, 1, 1, 700);
  const home = () => ({ x: 0, z: 6, distance: Math.max(128, 118 / Math.min(1.25, camera.aspect)), tilt: 0.92 });
  const view = home();
  const goal = home();
  let lens = '';
  let picked = null;

  function setLens(owner) {
    lens = owner;
    pins.forEach(({ campus, position }, i) => {
      const shown = !lens || campus.owner === lens;
      const scale = shown ? 1 : 0;
      stems.setMatrixAt(i, matrix.makeScale(scale, scale, scale).setPosition(position));
      heads.setMatrixAt(i, matrix.makeScale(scale, scale, scale).setPosition(position.x, position.y + 1.7, position.z));
      heads.setColorAt(i, color.set(OWNERS[campus.owner].color));
    });
    stems.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = heads.instanceColor.needsUpdate = true;
  }
  setLens('');

  return {
    scene, camera, pins,
    get picked() { return picked; },
    get place() { return place; },
    /** Where a longitude and latitude stand on the map, and in which state. */
    locate(lon, lat) {
      const [x, y] = project(lon, lat);
      const tile = hexAt(x, y);
      return { position: new THREE.Vector3(x, (tile?.height ?? 1.2) + 1.1, -y), state: tile ? states[tile.state] : '' };
    },
    /** Show one kind of institution in place of the campuses; null brings them back. */
    setService(list, tint) {
      marks?.removeFromParent();
      marks = null;
      heads.visible = stems.visible = !list;
      if (!list) return;
      marks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.34, 0.1, 0.8, 6), new THREE.MeshLambertMaterial({ color: tint }), list.length);
      list.forEach((item, i) => marks.setMatrixAt(i, matrix.makeTranslation(item.position.x, item.position.y - 0.6, item.position.z)));
      scene.add(marks);
    },
    focus(item) {
      place = item;
      Object.assign(goal, { x: item.position.x, z: item.position.z, distance: 26, tilt: 0.78 });
    },
    setLens,
    pick(campus) {
      picked = campus;
      place = null;
      if (!campus) return;
      const pin = pins.find((p) => p.campus === campus);
      Object.assign(goal, { x: pin.position.x, z: pin.position.z, distance: 34, tilt: 0.78 });
    },
    home() { picked = null; Object.assign(goal, home()); },
    snap() { Object.assign(view, goal); },
    drag(dx, dy, height) {
      const scale = (view.distance * 0.7) / height;
      goal.x = THREE.MathUtils.clamp(goal.x - dx * scale, -62, 76);
      goal.z = THREE.MathUtils.clamp(goal.z - dy * scale * 1.25, -58, 58);
    },
    zoom(factor) {
      goal.distance = THREE.MathUtils.clamp(goal.distance * factor, 18, 240);
      goal.tilt = THREE.MathUtils.lerp(0.72, 0.95, Math.min(1, goal.distance / 120));
    },
    update(dt) {
      const ease = 1 - Math.exp(-dt * 5);
      for (const key in goal) view[key] += (goal[key] - view[key]) * ease;
      camera.position.set(view.x, Math.sin(view.tilt) * view.distance, view.z + Math.cos(view.tilt) * view.distance);
      camera.lookAt(view.x, 0, view.z);
    },
  };
}
