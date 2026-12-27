import * as THREE from 'three';

/** Inside a lecture hall: tiered rows facing a board. Sized from the building's footprint. */
export function createHall({ name, unit, size }) {
  const width = THREE.MathUtils.clamp(Math.sqrt(size) * 0.95, 13, 30);
  const rows = Math.round(THREE.MathUtils.clamp(Math.sqrt(size) / 2, 6, 16));
  const front = 6.5, step = 1.15, rise = 0.24;
  const depth = front + rows * step + 3;
  const top = rows * rise;
  const tall = top + 4.4;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#2b211a');
  scene.add(new THREE.HemisphereLight('#fff4e2', '#6d543f', 1.5));
  const material = (color, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness });
  const box = (w, h, d, x, y, z, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const wall = material('#e6d8bf'), wood = material('#7a4a2c', 0.6), dark = material('#4a2f1f', 0.7), floor = material('#9c8a78', 0.7);
  // y runs from the board (0) to the back wall (depth); z = -y in the scene.
  box(width, 0.2, depth, 0, -0.1, -depth / 2, floor);
  box(width, 0.2, depth, 0, tall, -depth / 2, material('#f3ece0'));
  box(0.25, tall, depth, -width / 2, tall / 2, -depth / 2, wall);
  box(0.25, tall, depth, width / 2, tall / 2, -depth / 2, wall);
  box(width, tall, 0.25, 0, tall / 2, 0, wall);
  box(width, tall, 0.25, 0, tall / 2, -depth, wall);
  box(width * 0.86, 1.3, 0.12, 0, 0.65, -0.2, dark);
  for (let i = 1; i < 5; i++) for (const side of [-1, 1]) {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.5), new THREE.MeshBasicMaterial({ color: '#dff0f5' }));
    glass.position.set(side * (width / 2 - 0.14), top * (i / 5) + 2.5, (-depth * i) / 5);
    glass.rotation.y = -side * Math.PI / 2;
    scene.add(glass);
    for (let bar = -2; bar <= 2; bar++) box(0.04, 1.5, 0.04, side * (width / 2 - 0.17), glass.position.y, glass.position.z + bar * 0.34, dark);
  }
  box(width * 0.7, 0.22, 2.6, 0, 0.11, -1.6, wood);
  box(0.75, 1.15, 0.55, -width * 0.2, 0.8, -2.2, dark);

  const board = document.createElement('canvas');
  board.width = 1024; board.height = 340;
  const pen = board.getContext('2d');
  pen.fillStyle = '#f8f7f3'; pen.fillRect(0, 0, 1024, 340);
  pen.textAlign = 'center'; pen.fillStyle = '#23324a';
  pen.font = '700 62px "Bricolage Grotesque Variable", sans-serif';
  pen.fillText(name, 512, 150, 960);
  pen.font = '500 36px "Bricolage Grotesque Variable", sans-serif';
  pen.fillText(unit ?? '', 512, 224, 940);
  const texture = new THREE.CanvasTexture(board);
  texture.colorSpace = THREE.SRGBColorSpace;
  const boardWidth = Math.min(9, width * 0.6);
  box(boardWidth + 0.24, boardWidth / 3 + 0.24, 0.08, 0, 2.6, -0.16, dark);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(boardWidth, boardWidth / 3), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.4 }));
  face.position.set(0, 2.6, -0.21); face.rotation.y = Math.PI;
  scene.add(face);

  const aisle = 0.95;
  const bench = (width - aisle * 3 - 0.6) / 2;
  const seats = [];
  for (let r = 0; r < rows; r++) {
    const y = front + r * step, height = (r + 1) * rise;
    box(width, height, step, 0, height / 2, -(y + step / 2), floor);
    for (const side of [-1, 1]) {
      const x = side * (aisle / 2 + bench / 2);
      box(bench, 0.06, 0.38, x, height + 0.76, -(y + 0.2), wood);
      box(bench, 0.5, 0.04, x, height + 0.5, -(y + 0.04), wood);
      box(bench, 0.06, 0.36, x, height + 0.44, -(y + 0.82), wood);
      for (let s = 0; s < Math.floor(bench / 0.62); s++) seats.push(1);
    }
  }
  for (const z of [0.3, 0.65]) for (const x of [-0.26, 0.26]) {
    const lamp = new THREE.PointLight('#ffe6c2', 34, 26, 1.7);
    lamp.position.set(x * width, tall - 0.5, -depth * z);
    scene.add(lamp);
    box(2.2, 0.08, 0.35, x * width, tall - 0.14, -depth * z, new THREE.MeshBasicMaterial({ color: '#fff3dc' }));
  }

  const solid = (x, y) => {
    if (Math.abs(x) > width / 2 - 0.55 || y < 0.6 || y > depth - 0.6) return true;
    const row = (y - front) / step;
    return row >= 0 && row < rows && Math.abs(x) > aisle / 2 - 0.08 && Math.abs(x) < aisle / 2 + bench + 0.12;
  };
  return {
    scene, places: [], inside: true, seats: seats.length,
    hit: solid,
    wall: (x, y) => Math.abs(x) > width / 2 - 0.4 || y < 0.4 || y > depth - 0.4,
    free: (x, y) => [x, y],
    floor: (x, y) => (y < front ? (y < 2.9 && Math.abs(x) < width * 0.35 ? 0.22 : 0) : Math.min(rows, Math.floor((y - front) / step) + 1) * rise),
    ceiling: tall - 0.5,
    /** A desk top within reach of the aisle, for `random` in 0 to 1. */
    desk(random) {
      const row = Math.min(rows - 1, Math.floor(random() * rows));
      return [(random() < 0.5 ? -1 : 1) * (aisle / 2 + 0.35 + random() * 0.8), front + row * step + 0.2, (row + 1) * rise + 0.79];
    },
    start: [0, depth - 5.2],
    atDoor: (x, y) => y > depth - 6,
    radius: 999,
    setHour() {}, followSun() {},
    dispose() { scene.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); }); },
  };
}
