// 01 · Atoms in motion (Feynman Vol. I, ch. 1)
//
// A gas of atoms in a box. Each atom flies in a straight line and bounces off
// the walls. There are no forces between atoms yet (they arrive in ch. 39),
// so between bounces nothing changes an atom's velocity.
//
// Read this file top to bottom: 1) the physics, 2) measuring temperature and
// pressure, 3) drawing, 4) controls, 5) the loop that ties it together.

import * as THREE from "three";
import { Probe, Random, Vec3, World, bounceInBox, createBody, euler, kineticEnergy, type Body } from "../../engine";
import { Graph, InstancedSpheres, createStage, type Stage } from "../../render";
import { buttons, slider } from "../../ui";

const MAX_ATOMS = 2000;
const ATOM_RADIUS = 0.04;
/** Starting settings. `half` is half the box width: the walls sit at -half and +half. */
const settings = { count: 400, speed: 1, half: 2 };

// ---------------------------------------------------------------------------
// 1) The physics
// ---------------------------------------------------------------------------

// A fixed seed, so every page load starts with the same "random" gas.
const random = new Random(1);

// Forces decide accelerations (F = m a). Here there are none, so every
// acceleration is zero and each atom keeps its velocity until it hits a wall.
const noForces = (bodies: readonly Body[]) => bodies.map(() => Vec3.zero());

// The world steps 240 times per simulated second (dt = 1/240 s), whatever
// the screen's frame rate. A smaller dt means smaller jumps per step.
const world = new World([], euler, noForces, 1 / 240);

/** One atom at a random spot, moving in a random direction. Speeds vary from 0.5x to 1.5x. */
function makeAtom(i: number): Body {
  const h = settings.half - ATOM_RADIUS;
  return createBody({
    id: String(i),
    radius: ATOM_RADIUS,
    position: new Vec3(random.range(-h, h), random.range(-h, h), random.range(-h, h)),
    velocity: random.direction().scale(settings.speed * random.range(0.5, 1.5)),
  });
}

function setCount(n: number) {
  while (world.bodies.length < n) world.bodies.push(makeAtom(world.bodies.length));
  world.bodies.length = n;
}
setCount(settings.count);

// After every step, bounce atoms off the walls and remember the push they gave.
const wallLog: { t: number; hits: number; impulse: number }[] = [];
world.afterStep = (w) => {
  const { hits, impulse } = bounceInBox(w.bodies, settings.half);
  wallLog.push({ t: w.time, hits, impulse });
};

// ---------------------------------------------------------------------------
// 2) Measuring temperature and pressure
// ---------------------------------------------------------------------------

/** Average kinetic energy per atom. Temperature is proportional to this. */
function temperature(): number {
  return kineticEnergy(world.bodies) / world.bodies.length;
}

/**
 * Pressure = total push on the walls, per second, per unit of wall area.
 * Averaged over the last simulated second, because single hits are jumpy.
 */
function measureWalls(): { pressure: number; hitsPerSecond: number } {
  const window = 1;
  while (wallLog.length && wallLog[0].t < world.time - window) wallLog.shift();
  const span = Math.min(window, world.time) || 1;
  const side = 2 * settings.half;
  const wallArea = 6 * side * side;
  const impulse = wallLog.reduce((s, e) => s + e.impulse, 0);
  const hits = wallLog.reduce((s, e) => s + e.hits, 0);
  return { pressure: impulse / span / wallArea, hitsPerSecond: hits / span };
}

/**
 * What the pressure should be, from the formula you'll derive in ch. 39:
 * pressure x volume = 2/3 x total kinetic energy.
 */
function predictedPressure(): number {
  const volume = (2 * settings.half) ** 3;
  return ((2 / 3) * kineticEnergy(world.bodies)) / volume;
}

// ---------------------------------------------------------------------------
// 3) Drawing (Three.js only draws; it never moves the atoms)
// ---------------------------------------------------------------------------

const readout = document.getElementById("readout")!;
let stage: Stage;
try {
  stage = createStage(document.getElementById("sim")!, { gridPlane: "none", axesLength: 0, cameraPosition: [5.6, 4.4, 7.6] });
} catch (err) {
  readout.textContent = `Could not start 3D view: ${err instanceof Error ? err.message : String(err)}`;
  throw err;
}

// The box: just its 12 edges, scaled to the current size.
const box = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
  new THREE.LineBasicMaterial({ color: 0x8b949e }),
);
stage.scene.add(box);
const sizeBox = () => box.scale.setScalar(2 * settings.half);
sizeBox();

// Atoms coloured by speed: blue for slow, through white, to red for fast.
const atoms = new InstancedSpheres(stage.scene, MAX_ATOMS, ATOM_RADIUS);
const slow = new THREE.Color(0x58a6ff);
const mid = new THREE.Color(0xe6edf3);
const fast = new THREE.Color(0xff6b4a);
const tint = new THREE.Color();
function recolor() {
  world.bodies.forEach((b, i) => {
    const f = Math.min(1, Math.max(0, b.velocity.length() / settings.speed - 0.5)); // 0 = slowest, 1 = fastest
    if (f < 0.5) tint.copy(slow).lerp(mid, f * 2);
    else tint.copy(mid).lerp(fast, (f - 0.5) * 2);
    atoms.setColor(i, tint);
  });
}
recolor();

const probe = new Probe(["measured", "predicted"], 600);
const graph = new Graph(
  document.getElementById("graphs")!,
  probe,
  [
    { label: "measured from wall hits", color: "#d29922" },
    { label: "predicted (ch. 39)", color: "#8b949e", dash: [6, 4] },
  ],
  { title: "Pressure on the walls", xLabel: "time (s)", height: 180, yFromZero: true },
);

// ---------------------------------------------------------------------------
// 4) Controls
// ---------------------------------------------------------------------------

const controls = document.getElementById("controls")!;
slider(controls, {
  label: "Number of atoms", min: 50, max: MAX_ATOMS, step: 50, value: settings.count,
  onInput: (v) => {
    settings.count = v;
    setCount(v);
    recolor();
  },
});
slider(controls, {
  label: "Speed (heat it up)", min: 0.25, max: 3, step: 0.25, value: settings.speed, format: (v) => `${v.toFixed(2)}x`,
  onInput: (v) => {
    // Multiply every velocity by the same factor, so the mix of speeds stays the same.
    const k = v / settings.speed;
    for (const b of world.bodies) b.velocity = b.velocity.scale(k);
    settings.speed = v;
  },
});
slider(controls, {
  label: "Box size (squeeze it)", min: 1, max: 3, step: 0.25, value: settings.half, format: (v) => `${(2 * v).toFixed(1)} wide`,
  onInput: (v) => {
    settings.half = v;
    sizeBox();
    // Atoms left outside a smaller box are moved back onto the wall.
    const limit = v - ATOM_RADIUS;
    for (const b of world.bodies) {
      for (const axis of ["x", "y", "z"] as const) b.position[axis] = Math.max(-limit, Math.min(limit, b.position[axis]));
    }
  },
});
let paused = false;
buttons(controls, [
  { text: "Pause", onClick: (b) => { paused = !paused; b.textContent = paused ? "Play" : "Pause"; world.clearBacklog(); } },
  { text: "Clear graph", onClick: () => probe.clear() },
]);

// ---------------------------------------------------------------------------
// 5) The loop: step the physics, draw, and update the numbers 10 times a second
// ---------------------------------------------------------------------------

let sinceReadout = 0;
stage.run((dt) => {
  if (!paused) world.advance(dt);
  atoms.update(world.bodies.map((b) => b.position));

  sinceReadout += dt;
  if (sinceReadout > 0.1 && !paused) {
    sinceReadout = 0;
    const { pressure, hitsPerSecond } = measureWalls();
    probe.push(world.time, pressure, predictedPressure());
    graph.refresh();
    readout.innerHTML =
      `${world.bodies.length} atoms · ${hitsPerSecond.toFixed(0)} wall hits per second<br>` +
      `temperature (avg kinetic energy) ${temperature().toFixed(3)} · pressure ${pressure.toFixed(3)}`;
  }
});
