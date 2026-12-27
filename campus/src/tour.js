import { buildGate, createRoutes, createTrail } from './arrival.js';

/** The walk through a campus: gate, own faculty, halls that hide something, sports ground. */
export function createTour({ campus, world, finds, home }) {
  const built = world.gate && buildGate(world.gate, campus.name);
  if (built) world.scene.add(built.group);
  const trail = createTrail(world.scene, createRoutes(world.roads));
  const begin = built ? { ...built.start, look: world.gate.look } : { x: world.start[0], y: world.start[1], look: world.start[2] };
  const doorOf = (place) => ({ x: place.door?.x ?? place.x, y: place.door?.y ?? place.y });

  const stops = [];
  if (home) stops.push({ name: home.name, place: home, ...doorOf(home) });
  // Each next hall is the nearest one left, so the walk does not double back.
  let from = stops[0] ?? begin;
  const left = finds.stops.map((stop) => ({ ...stop, ...(stop.place ? doorOf(stop.place) : {}) }));
  while (left.length) {
    left.sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y));
    from = left.shift();
    if (from.place && from.place === home) Object.assign(stops[0], { hides: true, rows: from.rows });
    else stops.push(from);
  }
  if (finds.sign) stops.push({ name: finds.sign.label, x: finds.sign.front.x, y: finds.sign.front.y, look: finds.sign.front.look });

  let step = 0;
  const aim = () => trail.to(stops[step] ?? null);
  aim();
  const next = () => { step++; aim(); };
  return {
    begin, stand: built?.stand ?? null, next,
    get stop() { return stops[step] ?? null; },
    get left() { return trail.left; },
    get step() { return step; },
    count: stops.length,
    /** Moves on once the student is there; a stop that hides something waits for it. */
    update(x, y) {
      trail.update(x, y);
      const stop = stops[step];
      if (stop && !stop.hides && Math.hypot(stop.x - x, stop.y - y) < 9) next();
    },
    /** A find was taken: leave its stop when nothing more is hidden there. */
    taken(row) {
      for (const stop of stops) if (stop.rows) { stop.rows = stop.rows.filter((one) => one !== row); if (!stop.rows.length) stop.hides = false; }
      if (stops[step]?.rows && !stops[step].rows.length) next();
    },
  };
}
