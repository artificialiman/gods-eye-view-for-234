import * as THREE from 'three';

const KEYS = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

function person() {
  const group = new THREE.Group();
  const box = (w, h, d, color, x, y, z, parent = group) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color }));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const limb = (x, y) => {
    const joint = new THREE.Group();
    joint.position.set(x, y, 0);
    group.add(joint);
    return joint;
  };
  const skin = '#6b4128';
  box(0.46, 0.62, 0.26, '#f3ead8', 0, 1.16, 0);
  box(0.34, 0.44, 0.16, '#8f4b34', 0, 1.2, 0.2);
  box(0.13, 0.1, 0.13, skin, 0, 1.5, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10), new THREE.MeshStandardMaterial({ color: skin }));
  head.position.set(0, 1.67, 0);
  head.castShadow = true;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.178, 14, 8, 0, 6.3, 0, 1.45), new THREE.MeshStandardMaterial({ color: '#1c1411' }));
  hair.position.set(0, 1.69, 0.015);
  group.add(head, hair);
  const legs = [limb(-0.12, 0.86), limb(0.12, 0.86)];
  const arms = [limb(-0.29, 1.42), limb(0.29, 1.42)];
  for (const leg of legs) { box(0.18, 0.78, 0.2, '#2f3f56', 0, -0.39, 0, leg); box(0.18, 0.1, 0.29, '#f3ead8', 0, -0.81, -0.04, leg); }
  for (const arm of arms) { box(0.12, 0.28, 0.15, '#f3ead8', 0, -0.13, 0, arm); box(0.1, 0.36, 0.11, skin, 0, -0.44, 0, arm); }
  return { group, legs, arms };
}

/** Third-person walking: keys, drag to look, on-screen stick. */
export function createWalker(stick) {
  const camera = new THREE.PerspectiveCamera(58, 1, 0.2, 6000);
  const { group, legs, arms } = person();
  const held = new Set();
  const push = { x: 0, y: 0 };
  let world = null;
  let x = 0, y = 0, yaw = 0, pitch = 0.26, facing = 0, stride = 0, pace = 0, reach = 6.5, boom = 6.5, level = 0;

  addEventListener('keydown', (event) => {
    if (event.target.matches?.('input')) return;
    if (KEYS[event.code] || event.key === 'Shift') { held.add(event.code); if (world) event.preventDefault(); }
  });
  addEventListener('keyup', (event) => held.delete(event.code));
  addEventListener('blur', () => held.clear());

  let finger = null;
  const knob = stick.firstElementChild;
  const move = (event) => {
    if (event.pointerId !== finger) return;
    const box = stick.getBoundingClientRect();
    let dx = (event.clientX - box.left) / box.width * 2 - 1, dy = (event.clientY - box.top) / box.height * 2 - 1;
    const d = Math.max(1, Math.hypot(dx, dy));
    dx /= d; dy /= d;
    push.x = dx; push.y = -dy;
    knob.style.transform = `translate(${dx * 33}px, ${dy * 33}px)`;
  };
  const drop = (event) => {
    if (event.pointerId !== finger) return;
    finger = null; push.x = push.y = 0; knob.style.transform = '';
  };
  stick.addEventListener('pointerdown', (event) => { finger = event.pointerId; stick.setPointerCapture(finger); move(event); });
  stick.addEventListener('pointermove', move);
  stick.addEventListener('pointerup', drop);
  stick.addEventListener('pointercancel', drop);

  return {
    camera,
    get x() { return x; },
    get y() { return y; },
    get yaw() { return yaw; },
    enter(next, at) {
      world = next;
      world.scene.add(group);
      this.place(...(at ?? world.start));
      held.clear();
    },
    /** Swap the ground under the walker without moving house. */
    leave() { group.removeFromParent(); world = null; },
    /** Stand at the free spot nearest a point, facing it. */
    place(px, py, look) {
      [x, y] = world.free(px, py);
      if (look !== undefined) yaw = look;
      else if (Math.hypot(px - x, py - y) > 1) yaw = Math.atan2(-(px - x), py - y);
      facing = yaw;
      boom = 1;
    },
    look(dx, dy) {
      yaw -= dx * 0.0052;
      pitch = THREE.MathUtils.clamp(pitch + dy * 0.004, -0.12, 1.25);
    },
    zoom(factor) { reach = THREE.MathUtils.clamp(reach * factor, 3, 60); },
    update(dt) {
      let dx = push.x, dy = push.y;
      for (const code of held) if (KEYS[code]) { dx += KEYS[code][0]; dy += KEYS[code][1]; }
      const force = Math.min(1, Math.hypot(dx, dy));
      const run = held.has('ShiftLeft') || held.has('ShiftRight') || Math.hypot(push.x, push.y) > 0.92;
      pace += ((force > 0.08 ? force * (run ? 9 : 4) : 0) - pace) * Math.min(1, dt * 9);
      if (force > 0.08) {
        const heading = yaw - Math.atan2(dx, dy);
        facing += Math.atan2(Math.sin(heading - facing), Math.cos(heading - facing)) * Math.min(1, dt * 11);
        const sx = -Math.sin(heading) * pace * dt, sy = Math.cos(heading) * pace * dt;
        const ok = (px, py) => !world.hit(px, py) && Math.hypot(px, py) < world.radius;
        if (ok(x + sx, y)) x += sx;
        if (ok(x, y + sy)) y += sy;
      }
      stride += dt * pace * 1.9;
      const swing = Math.sin(stride) * Math.min(0.75, pace * 0.17);
      legs[0].rotation.x = arms[1].rotation.x = swing;
      legs[1].rotation.x = arms[0].rotation.x = -swing;
      const ground = world.floor?.(x, y) ?? 0;
      level += (ground - level) * Math.min(1, dt * 12);
      group.position.set(x, level + Math.abs(Math.cos(stride)) * Math.min(0.05, pace * 0.01), -y);
      group.rotation.y = facing;

      // Pull the camera in when a wall stands between it and the walker.
      const flat = Math.cos(pitch);
      let clear = reach;
      for (let d = 0.8; d < reach; d += 0.4)
        if ((world.inside || 1.6 + Math.sin(pitch) * d < 9) && (world.wall ?? world.solid ?? world.hit)(x + Math.sin(yaw) * flat * d, y - Math.cos(yaw) * flat * d, 0.3)) { clear = Math.max(0.9, d - 0.5); break; }
      boom += (clear - boom) * Math.min(1, dt * (clear < boom ? 22 : 4));
      camera.position.set(x + Math.sin(yaw) * flat * boom, Math.min(world.ceiling ?? 1e4, Math.max(level + 0.35, level + 1.6 + Math.sin(pitch) * boom)), -(y - Math.cos(yaw) * flat * boom));
      camera.lookAt(x, level + 1.6, -y);
      world.followSun(x, -y);
    },
  };
}
