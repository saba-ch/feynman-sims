// 02 · Atoms that stick (Feynman Vol. I, ch. 1, section 1-2: matter is made of atoms)
//
// Part 1 again, plus one new thing: a force between atoms that pulls them
// together at a distance and pushes them apart up close (Lennard-Jones, see
// src/engine/lennardJones.ts). With it, cooling makes a solid, warming makes
// a liquid, and heating more makes a gas.
//
// Read top to bottom: 1) the physics, 2) measuring, 3) drawing, 4) controls,
// 5) the loop.

import * as THREE from "three";
import {
  Probe, Random, Vec3, VelocityVerlet, World, applyThermostat, averageNeighbours, bounceInBox, createBody, euler,
  kineticEnergy, lennardJonesEnergy, lennardJonesForces, ljPairEnergy, temperatureOf, type Body, type LennardJones,
} from "../../engine";
import { Graph, InstancedSpheres, createStage, type Stage } from "../../render";
import { buttons, checkbox, select, slider } from "../../ui";

// Units: an atom's size (sigma), how strongly two atoms stick (epsilon) and
// an atom's mass are all 1. Temperature 1 means each atom's jiggling energy
// is about as big as the energy holding two atoms together.
const HALF = 7; // the box runs from -7 to +7 on each axis
const LJ: LennardJones = { epsilon: 1, sigma: 1, cutoff: 2.5, half: HALF };
const DRAW_RADIUS = 0.5; // half an atom size, so neighbours in a crystal just touch

const settings = {
  latticeCells: 4, // the starting crystal is 4 x 4 x 4 cubes of 4 atoms = 256 atoms
  roomTemperature: 0.2, // target temperature of the thermostat
  thermostat: true,
  interactions: true,
  integrator: "verlet" as "verlet" | "euler",
  simSpeed: 1.5, // simulated time units per real second
};

// ---------------------------------------------------------------------------
// 1) The physics
// ---------------------------------------------------------------------------

const random = new Random(2);
const verlet = new VelocityVerlet();
const atomForces = lennardJonesForces(LJ);
const noForces = (bodies: readonly Body[]) => bodies.map(() => Vec3.zero());

// dt = 0.005 time units. Atoms vibrate in a crystal with a period of roughly
// 0.3 to 0.5 units, so that's about 100 steps per wobble: small enough to
// follow the motion smoothly.
const world = new World([], verlet, atomForces, 0.005);

/**
 * A face-centred cubic crystal (the way many atoms pack, like stacked
 * oranges), centred in the box. Neighbours sit 2^(1/6) apart, where the
 * force between them is zero.
 */
function makeCrystal(cells: number): Body[] {
  const a = 2 ** (1 / 6) * Math.SQRT2; // size of one cube of the lattice
  const corner = (-cells * a) / 2 + a / 4;
  const offsets = [[0, 0, 0], [0.5, 0.5, 0], [0.5, 0, 0.5], [0, 0.5, 0.5]];
  const bodies: Body[] = [];
  for (let x = 0; x < cells; x++)
    for (let y = 0; y < cells; y++)
      for (let z = 0; z < cells; z++)
        for (const [ox, oy, oz] of offsets) {
          bodies.push(createBody({
            id: String(bodies.length),
            radius: DRAW_RADIUS,
            position: new Vec3(corner + (x + ox) * a, corner + (y + oy) * a, corner + (z + oz) * a),
            // Random directions with speeds that match the room temperature: (3/2) T = v^2 / 2.
            velocity: random.direction().scale(Math.sqrt(3 * settings.roomTemperature)),
          }));
        }
  // Take out any overall drift so the crystal doesn't float off.
  const drift = bodies.reduce((s, b) => s.add(b.velocity), Vec3.zero()).scale(1 / bodies.length);
  for (const b of bodies) b.velocity = b.velocity.sub(drift);
  return bodies;
}

let blownUp = false;

function restart() {
  blownUp = false;
  world.bodies = makeCrystal(settings.latticeCells);
  world.time = 0;
  world.clearBacklog();
  verlet.reset();
  probeEnergy.clear();
  probeTemp.clear();
}

// After every step: bounce off the walls, then let the "room" nudge the temperature.
world.afterStep = (w) => {
  bounceInBox(w.bodies, HALF);
  if (settings.thermostat) applyThermostat(w.bodies, settings.roomTemperature, w.dt, 0.5);
};

function applyChoices() {
  if (blownUp) restart(); // the old state is NaN, so start fresh
  world.accel = settings.interactions ? atomForces : noForces;
  world.integrator = settings.integrator === "verlet" ? verlet : euler;
  verlet.reset(); // forces changed, so the remembered acceleration is stale
}

// ---------------------------------------------------------------------------
// 2) Measuring
// ---------------------------------------------------------------------------

/** Energies per atom, so the numbers don't depend on how many atoms there are. */
function energies() {
  const n = world.bodies.length;
  const kinetic = kineticEnergy(world.bodies) / n;
  const potential = settings.interactions ? lennardJonesEnergy(LJ, world.bodies) / n : 0;
  return { kinetic, potential, total: kinetic + potential };
}


// ---------------------------------------------------------------------------
// 3) Drawing
// ---------------------------------------------------------------------------

const readout = document.getElementById("readout")!;
let stage: Stage;
try {
  stage = createStage(document.getElementById("sim")!, { gridPlane: "none", axesLength: 0, cameraPosition: [13, 10, 17] });
} catch (err) {
  readout.textContent = `Could not start 3D view: ${err instanceof Error ? err.message : String(err)}`;
  throw err;
}

const box = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * HALF, 2 * HALF, 2 * HALF)),
  new THREE.LineBasicMaterial({ color: 0x8b949e }),
);
stage.scene.add(box);

// Colour by speed: blue is slow (cold), white is medium, red is fast (hot).
const atoms = new InstancedSpheres(stage.scene, 2000, DRAW_RADIUS);
const slow = new THREE.Color(0x58a6ff);
const mid = new THREE.Color(0xe6edf3);
const fast = new THREE.Color(0xff6b4a);
const tint = new THREE.Color();
function recolor() {
  world.bodies.forEach((b, i) => {
    const f = Math.min(1, b.velocity.length() / 2.6); // 0 = still, 1 = very fast
    if (f < 0.5) tint.copy(slow).lerp(mid, f * 2);
    else tint.copy(mid).lerp(fast, (f - 0.5) * 2);
    atoms.setColor(i, tint);
  });
}

const graphs = document.getElementById("graphs")!;
const probeEnergy = new Probe(["kinetic", "potential", "total"], 400);
const probeTemp = new Probe(["measured", "room"], 400);
const energyGraph = new Graph(graphs, probeEnergy, [
  { label: "kinetic", color: "#ff6b4a" },
  { label: "potential", color: "#58a6ff" },
  { label: "total", color: "#e6edf3" },
], { title: "Energy per atom", height: 150 });
const tempGraph = new Graph(graphs, probeTemp, [
  { label: "temperature", color: "#d29922" },
  { label: "room", color: "#8b949e", dash: [6, 4] },
], { title: "Temperature", height: 120, yFromZero: true });

// A fixed chart of the force rule itself: energy of two atoms vs their distance.
const curve = new Probe(["energy of a pair"], 200);
for (let r = 0.92; r <= 2.6; r += 0.01) curve.push(r, ljPairEnergy(LJ, r));
new Graph(graphs, curve, [{ label: "pair energy: down = they attract", color: "#3fb950" }], {
  title: "The force rule: energy vs distance",
  xLabel: "distance between two atoms",
  height: 140,
  yRange: [-1.2, 1.5],
}).refresh();

// ---------------------------------------------------------------------------
// 4) Controls
// ---------------------------------------------------------------------------

const controls = document.getElementById("controls")!;
const setRoom = slider(controls, {
  label: "Room temperature", min: 0.05, max: 2.5, step: 0.05, value: settings.roomTemperature,
  format: (v) => v.toFixed(2),
  onInput: (v) => (settings.roomTemperature = v),
});
buttons(controls, [
  { text: "Freeze (0.1)", onClick: () => { settings.roomTemperature = 0.1; setRoom(0.1); } },
  { text: "Melt (0.6)", onClick: () => { settings.roomTemperature = 0.6; setRoom(0.6); } },
  { text: "Boil (1.8)", onClick: () => { settings.roomTemperature = 1.8; setRoom(1.8); } },
]);
checkbox(controls, "Room on (thermostat adds or removes heat)", settings.thermostat, (v) => (settings.thermostat = v));
checkbox(controls, "Atoms attract and repel each other", settings.interactions, (v) => {
  settings.interactions = v;
  applyChoices();
});
select(controls, "Time step method", [
  { value: "verlet", text: "Velocity Verlet" },
  { value: "euler", text: "Euler (watch the energy)" },
], settings.integrator, (v) => {
  settings.integrator = v;
  applyChoices();
});
select(controls, "Atoms (restarts as a crystal)", [
  { value: "3", text: "108" },
  { value: "4", text: "256" },
  { value: "5", text: "500" },
  { value: "6", text: "864" },
], "4", (v) => {
  settings.latticeCells = Number(v);
  restart();
});
let paused = false;
buttons(controls, [
  { text: "Pause", onClick: (b) => { paused = !paused; b.textContent = paused ? "Play" : "Pause"; world.clearBacklog(); } },
  { text: "Restart", onClick: () => restart() },
]);

// ---------------------------------------------------------------------------
// 5) The loop
// ---------------------------------------------------------------------------

restart();
applyChoices();

let sinceReadout = 0;
stage.run((dt) => {
  if (blownUp) return;
  // At most 12 physics steps per frame, so a big system slows down instead of freezing the page.
  if (!paused) world.advance(dt * settings.simSpeed, 12);

  // Euler with the room off pumps in energy until the numbers overflow to NaN (not a number).
  // Stop there instead of drawing garbage, and say what happened.
  if (!world.bodies.every((b) => Number.isFinite(b.position.x + b.position.y + b.position.z))) {
    blownUp = true;
    readout.innerHTML =
      "The numbers blew up: the Euler step kept adding energy until the speeds overflowed.<br>" +
      "Press Restart, or switch the time step method back to Velocity Verlet.";
    return;
  }
  atoms.update(world.bodies.map((b) => b.position));

  sinceReadout += dt;
  if (sinceReadout > 0.15 && !paused) {
    sinceReadout = 0;
    recolor();
    const e = energies();
    const t = temperatureOf(world.bodies);
    probeEnergy.push(world.time, e.kinetic, e.potential, e.total);
    probeTemp.push(world.time, t, settings.thermostat ? settings.roomTemperature : null);
    energyGraph.refresh();
    tempGraph.refresh();
    const n = averageNeighbours(world.bodies, 1.5, HALF);
    readout.innerHTML =
      `${world.bodies.length} atoms · temperature ${t.toFixed(2)}<br>` +
      `${n.toFixed(1)} close neighbours per atom (12 inside a crystal, fewer in a liquid, near 0 in a gas)`;
  }
});
