// 05 · Air under a piston (Feynman Vol. I, ch. 1, section 1-2, figure 1-3)
//
// Real air (nitrogen and oxygen molecules, src/engine/molecules.ts) in a
// cylinder with a piston on top. The molecules' hits on the piston add up to
// a steady push: pressure. Push the piston in and the gas gets hotter; pull it
// out and it cools; pump in more air and the pressure goes up.
// This file: 1) the physics set-up, 2) the piston and the walls, 3) drawing,
// 4) graphs and controls, 5) the loop.

import * as THREE from "three";
import { K_B, KIND, MolecularSystem, N2, O2, Probe, Random, RattleVerlet, Vec3, World, type Molecule, type Snapshot } from "../../engine";
import { Graph, InstancedSpheres, createStage, type Stage } from "../../render";
import { buttons, checkbox, slider } from "../../ui";
import start from "./start.json";

// ---------------------------------------------------------------------------
// 1) The physics
// ---------------------------------------------------------------------------

// start.json: 125 N2 + 35 O2 (air is about 78% nitrogen, 21% oxygen) in a
// cylinder 8 x 8 nm across and 10 nm tall, settled at 300 K for 50 ps.
const START = start as unknown as Snapshot;
const WIDE = START.size[0]; // nm, the cylinder's width (square, to keep it simple)
const TALLEST = 14; // nm, how far the piston can be pulled out
const BAR = 16.6054; // 1 kJ/mol per nm^3 is 16.6 bar
const GAP = MolecularSystem.wallGap; // an atom's centre stays about this far from any wall

const settings = {
  pistonTarget: START.size[1], // nm: where the piston is heading
  speed: 30, // m/s: how fast the piston moves (1 m/s = 0.001 nm/ps)
  insulated: true, // no heat in or out through the walls
  wallTemperature: 300, // K, used when the walls aren't insulated
};

let sys: MolecularSystem;
const integrator = new RattleVerlet(() => sys.constraints);
const world = new World([], integrator, null, 0.002); // 2 fs steps
const rnd = new Random(11);

function restart() {
  sys = MolecularSystem.fromSnapshot(START);
  settings.pistonTarget = START.size[1];
  setPistonSlider?.(settings.pistonTarget);
  moleculesChanged();
  world.time = 0;
  bins.length = 0;
  hitsLastPs.length = 0;
  probePressure.clear();
  probeTemp.clear();
  touching.clear();
  rememberStart();
}

/** After adding or removing molecules: hand the new atom list to the stepper. */
function moleculesChanged() {
  world.bodies = sys.bodies;
  world.accel = sys.forces();
  integrator.reset(); // its remembered acceleration belongs to the old atom list
}

const height = () => sys.size[1];
/** The space the molecules' centres can move in (nm^3): the box minus a thin skin by each wall. */
const volume = () => (WIDE - 2 * GAP) ** 2 * (height() - 2 * GAP);
const wallArea = () => 2 * WIDE * WIDE + 4 * WIDE * height();

// ---------------------------------------------------------------------------
// 2) The piston and the walls
// ---------------------------------------------------------------------------

// The piston is the top wall of the box. Moving it just moves that wall: a
// molecule that hits it while it's coming down bounces back faster (like a
// ball hit by a bat), and one that hits it while it's going up comes back
// slower. That's all there is to "compressing heats a gas".
//
// Insulated walls: nothing else changes the molecules' energy. Otherwise every
// step nudges the molecules' speeds a little toward the wall temperature
// (Berendsen thermostat, 0.5 ps), as if heat flowed in or out through the walls.
const touching = new Set<number>(); // molecules touching the piston right now
let hitsThisBin = 0;
world.afterStep = () => {
  const step = settings.speed * 0.001 * world.dt; // nm moved this step
  const h = height(), goal = settings.pistonTarget;
  if (h !== goal) sys.size[1] = h < goal ? Math.min(goal, h + step) : Math.max(goal, h - step);

  if (!settings.insulated) {
    const now = sys.temperature(sys.molecules);
    if (now > 0) sys.scaleVelocities(sys.molecules, Math.sqrt(1 + (world.dt / 0.5) * (settings.wallTemperature / now - 1)));
  }

  // Count hits: a molecule that comes within reach of the piston counts once,
  // until it has moved away again.
  const top = height() - GAP;
  for (const m of sys.molecules) {
    const near = sys.atomsOf(m).some((b) => b.position.y > top);
    if (near && !touching.has(m.id)) { touching.add(m.id); hitsThisBin++; }
    else if (!near) touching.delete(m.id);
  }

  pistonSum += sys.ceilingPush;
  wallsSum += sys.wallPush;
  stepsThisBin++;
};

// Every 0.25 ps the sums above become one "bin": the average push on the
// piston and on all the walls, and the temperature. Only about 2 molecules hit
// the piston each picosecond, each a sharp knock, so even 2.5 ps of the piston
// alone jumps around; the pressure is the average over many more hits.
const BIN = 0.25; // ps
type Bin = { piston: number; walls: number; T: number; hits: number };
const bins: Bin[] = [];
const hitsLastPs: number[] = [];
let pistonSum = 0, wallsSum = 0, stepsThisBin = 0;

function closeBin() {
  const n = Math.max(1, stepsThisBin);
  bins.push({
    piston: (pistonSum / n / (WIDE * WIDE)) * BAR,
    walls: (wallsSum / n / wallArea()) * BAR,
    T: sys.temperature(sys.molecules),
    hits: hitsThisBin,
  });
  if (bins.length > 40) bins.shift(); // keep 40 bins = 10 ps
  pistonSum = wallsSum = stepsThisBin = hitsThisBin = 0;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const last = (k: number) => bins.slice(-k);
/** Temperature averaged over the last 1 ps (4 bins). */
const temperature = () => mean(last(4).map((b) => b.T));
/** Pressure on the piston alone, averaged over the last 2.5 ps (10 bins). */
const pistonPressure = () => mean(last(10).map((b) => b.piston));
/** Pressure on all the walls, averaged over the last 10 ps (bar). */
const pressure = () => mean(bins.map((b) => b.walls));
/** Feynman's rule from chapter 39: p = N k T / V (bar). */
const ruleP = () => (sys.molecules.length * K_B * temperature() / volume()) * BAR;

// Feynman's other rule for a gas squeezed or let out slowly with insulated
// walls (chapter 39): T x V^(gamma-1) stays the same, with gamma = 1.4 for air
// (its molecules can move 3 ways and spin 2 ways, 5 in all, so gamma = 7/5).
let startT = 300, startV = 1;
function rememberStart() {
  startT = sys.temperature(sys.molecules);
  startV = volume();
}
const expectedT = () => (settings.insulated ? startT * (startV / volume()) ** 0.4 : settings.wallTemperature);

/** Pump in `n` more air molecules at the gas's temperature, in empty spots. */
function pumpIn(n: number) {
  const T = temperature() || sys.temperature(sys.molecules);
  const added: Molecule[] = [];
  for (let k = 0, tries = 0; k < n && tries < 5000; tries++) {
    const p = new Vec3(0.4 + rnd.next() * (WIDE - 0.8), 0.4 + rnd.next() * (height() - 0.8), 0.4 + rnd.next() * (WIDE - 0.8));
    if (sys.bodies.some((b) => Math.hypot(b.position.x - p.x, b.position.y - p.y, b.position.z - p.z) < 0.45)) continue;
    const m = sys.addRandomlyTurned(k % 5 === 4 ? O2 : N2, p, rnd, 0);
    if (m) { added.push(m); k++; }
  }
  sys.thermalize(added, T, rnd);
  moleculesChanged();
  rememberStart();
}

/** Let `n` molecules out (picked at random). */
function letOut(n: number) {
  const gone = new Set<Molecule>();
  const all = sys.molecules;
  while (gone.size < Math.min(n, all.length - 20)) gone.add(all[Math.floor(rnd.next() * all.length)]);
  sys.remove(gone);
  for (const m of gone) touching.delete(m.id);
  moleculesChanged();
  rememberStart();
}

// ---------------------------------------------------------------------------
// 3) Drawing (1 unit = 1 nm)
// ---------------------------------------------------------------------------

const readout = document.getElementById("readout")!;
let stage: Stage;
try {
  stage = createStage(document.getElementById("sim")!, {
    gridPlane: "none", axesLength: 0, cameraPosition: [WIDE / 2 + 13, 10, WIDE / 2 + 21], target: [WIDE / 2 - 3.2, 6.8, WIDE / 2],
  });
} catch (err) {
  readout.textContent = `Could not start 3D view: ${err instanceof Error ? err.message : String(err)}`;
  throw err;
}

// The cylinder: an outline as tall as the piston can go.
const cylinder = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(WIDE, TALLEST, WIDE)),
  new THREE.LineBasicMaterial({ color: 0x8b949e, transparent: true, opacity: 0.45 }),
);
cylinder.position.set(WIDE / 2, TALLEST / 2, WIDE / 2);
stage.scene.add(cylinder);

// The piston: a thick grey plate with a rod sticking up out of the cylinder.
const steel = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.6, roughness: 0.35, transparent: true, opacity: 0.55 });
const piston = new THREE.Group();
const plate = new THREE.Mesh(new THREE.BoxGeometry(WIDE, 0.3, WIDE), steel);
plate.position.y = 0.15;
const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, TALLEST, 24), steel);
rod.position.y = 0.3 + TALLEST / 2;
piston.add(plate, rod);
stage.scene.add(piston);

const COLORS = { nitrogen: 0x6e9cff, oxygen: 0xff6b6b };
const nitrogens = new InstancedSpheres(stage.scene, 1000, 0.155, COLORS.nitrogen);
const oxygens = new InstancedSpheres(stage.scene, 400, 0.15, COLORS.oxygen);

function draw() {
  nitrogens.update(sys.bodies.filter((b) => b.kind === KIND.nitrogen).map((b) => b.position));
  oxygens.update(sys.bodies.filter((b) => b.kind === KIND.oxygen).map((b) => b.position));
  piston.position.set(WIDE / 2, height(), WIDE / 2);
}

// ---------------------------------------------------------------------------
// 4) Graphs and controls
// ---------------------------------------------------------------------------

const graphs = document.getElementById("graphs")!;
const probePressure = new Probe(["piston", "walls", "rule"], 1200);
const probeTemp = new Probe(["gas", "expected"], 1200);
const pressureGraph = new Graph(graphs, probePressure, [
  { label: "piston alone, last 2.5 ps", color: "#8b949e" },
  { label: "all walls, last 10 ps", color: "#58a6ff" },
  { label: "p = NkT/V", color: "#f0b429", dash: [6, 4] },
], { title: "Pressure (bar)", xLabel: "time (ps)", height: 150, yFromZero: true });
const tempGraph = new Graph(graphs, probeTemp, [
  { label: "gas (averaged over 1 ps)", color: "#ff6b4a" },
  { label: "expected for a slow push", color: "#8b949e", dash: [6, 4] },
], { title: "Temperature (K)", xLabel: "time (ps)", height: 150 });

const controls = document.getElementById("controls")!;
let setPistonSlider: ((v: number) => void) | undefined;
setPistonSlider = slider(controls, {
  label: "Piston height", min: 3, max: TALLEST, step: 0.5, value: settings.pistonTarget,
  format: (v) => `${v.toFixed(1)} nm`,
  onInput: (v) => (settings.pistonTarget = v),
});
const moveTo = (h: number) => { settings.pistonTarget = h; setPistonSlider?.(h); };
buttons(controls, [
  { text: "Squeeze to half (5 nm)", onClick: () => moveTo(5) },
  { text: "Back to 10 nm", onClick: () => moveTo(10) },
]);
slider(controls, {
  label: "Piston speed", min: 10, max: 300, step: 10, value: settings.speed,
  format: (v) => `${v} m/s`,
  onInput: (v) => (settings.speed = v),
});
buttons(controls, [
  { text: "Pump in 40 more", onClick: () => pumpIn(40) },
  { text: "Let 40 out", onClick: () => letOut(40) },
]);
checkbox(controls, "Insulated walls (no heat in or out)", settings.insulated, (v) => {
  settings.insulated = v;
  rememberStart();
});
slider(controls, {
  label: "Wall temperature (when not insulated)", min: 150, max: 600, step: 10, value: settings.wallTemperature,
  format: (v) => `${v} K`,
  onInput: (v) => (settings.wallTemperature = v),
});
let paused = false;
buttons(controls, [
  { text: "Pause", onClick: (b) => { paused = !paused; b.textContent = paused ? "Play" : "Pause"; } },
  { text: "Restart", onClick: () => restart() },
]);

let stepsSinceBin = 0;
function stepOnce() {
  world.step();
  if (++stepsSinceBin >= Math.round(BIN / world.dt)) {
    stepsSinceBin = 0;
    closeBin();
    const b = bins[bins.length - 1];
    hitsLastPs.push(b.hits);
    if (hitsLastPs.length > 4) hitsLastPs.shift();
    if (bins.length < 10) return; // wait for 2.5 ps of hits before drawing the averages
    probePressure.push(world.time, pistonPressure(), pressure(), ruleP());
    probeTemp.push(world.time, temperature(), expectedT());
  }
}

function simulate(ps: number) {
  const steps = Math.round(ps / world.dt);
  for (let k = 0; k < steps; k++) stepOnce();
}

function showNumbers() {
  const T = temperature();
  const hits = hitsLastPs.reduce((a, b) => a + b, 0);
  const moving = Math.abs(height() - settings.pistonTarget) > 1e-9 ? " (moving)" : "";
  readout.innerHTML =
    `time ${world.time.toFixed(0)} ps · piston at ${height().toFixed(2)} nm${moving}<br>` +
    `${sys.molecules.length} molecules · ${T.toFixed(0)} K (${(T - 273).toFixed(0)} °C)<br>` +
    `pressure <b>${pressure().toFixed(1)} bar</b> · NkT/V says ${ruleP().toFixed(1)} bar<br>` +
    `hits on the piston in the last 1 ps: ${hits}`;
  pressureGraph.refresh();
  tempGraph.refresh();
}

// ---------------------------------------------------------------------------
// 5) The loop
// ---------------------------------------------------------------------------

restart();
draw();

// Each frame: as many steps as fit in about 12 ms.
let sinceReadout = 0;
stage.run((dt) => {
  if (!paused) {
    const t0 = performance.now();
    for (let k = 0; k < 400 && performance.now() - t0 < 12; k += 5) for (let j = 0; j < 5; j++) stepOnce();
  }
  draw();
  sinceReadout += dt;
  if (sinceReadout > 0.2) {
    sinceReadout = 0;
    showNumbers();
  }
});

// For the screenshot script: jump ahead and set things from code.
Object.assign(window, {
  sim: {
    simulate: (ps: number) => { simulate(ps); draw(); showNumbers(); },
    pause: () => { paused = true; },
    moveTo,
    speed: (v: number) => { settings.speed = v; },
    pumpIn, letOut,
    insulate: (v: boolean) => { settings.insulated = v; rememberStart(); },
    restart: () => restart(),
  },
});
