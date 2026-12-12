// 06 · Ice (Feynman Vol. I, ch. 1, section 1-2, figure 1-4)
//
// The same real water molecules as 03 and 04, now locked into the pattern of
// ordinary ice. Warm it and it melts from the surface inward.
// This file: 1) the physics set-up, 2) heater and "is it ice?", 3) drawing,
// 4) graphs and controls, 5) the loop.

import * as THREE from "three";
import { KIND, MolecularSystem, Probe, RattleVerlet, Vec3, World, iceLikeness, type Snapshot } from "../../engine";
import { Graph, InstancedSpheres, createStage, type Stage } from "../../render";
import { buttons, slider } from "../../ui";
import start from "./start.json";

// ---------------------------------------------------------------------------
// 1) The physics
// ---------------------------------------------------------------------------

// start.json: a slab of ice, 240 molecules, built by iceCrystal() in
// src/engine/ice.ts (5 x 2 x 3 of ice's repeating boxes), then left to settle
// at 170 K for 6 ps. The box's sides wrap around (as in 03), so the slab
// is really an endless sheet of ice: what leaves on the left comes back on
// the right. It sits on a floor, with empty space above.
const START = start as unknown as Snapshot;

const settings = { heater: 170 }; // K

let sys: MolecularSystem;
const integrator = new RattleVerlet(() => sys.constraints);
const world = new World([], integrator, null, 0.002); // 2 fs steps

function restart() {
  sys = MolecularSystem.fromSnapshot(START);
  world.bodies = sys.bodies;
  world.accel = sys.forces();
  world.time = 0;
  integrator.reset();
  temps.length = 0;
  steps = 0;
  sinceSample = 0;
  probeTemp.clear();
  probeIce.clear();
  order = new Float64Array(sys.molecules.length).fill(1); // it starts as ice
  look();
}

// ---------------------------------------------------------------------------
// 2) The heater, and "is this molecule in ice?"
// ---------------------------------------------------------------------------

// Nudge everyone's speed toward the heater's temperature (as in 04).
world.afterStep = () => {
  const now = sys.temperature(sys.molecules);
  if (now > 0) sys.scaleVelocities(sys.molecules, Math.sqrt(1 + (world.dt / 1) * (settings.heater / now - 1)));
};

// In ice every molecule has 4 neighbours at the corners of a tetrahedron. In
// liquid water the neighbours keep changing, at all sorts of angles.
// iceLikeness() scores that from 0 to 1 (see src/engine/ice.ts). Even in ice
// the score jiggles, so each molecule's score is averaged over about 1 ps,
// and above 0.8 counts as ice.
const ICE_SCORE = 0.8;
let order = new Float64Array(0);
let inIce = 0;
function look() {
  const now = iceLikeness(sys);
  inIce = 0;
  for (let i = 0; i < now.length; i++) {
    order[i] += (now[i] - order[i]) * 0.05; // looks every 0.05 ps, so this remembers about 1 ps
    if (order[i] > ICE_SCORE) inIce++;
  }
}

// ---------------------------------------------------------------------------
// 3) Drawing (1 unit = 1 nm)
// ---------------------------------------------------------------------------

const readout = document.getElementById("readout")!;
const [LX, LY, LZ] = START.size;
// The simulated slab is only about 2.2 nm across, so we draw it 3 times in
// each wrapping direction, side by side: that is exactly what "wrapping
// around" means, and it makes the pattern easier to see. Only the middle
// copy (inside the grey box) is computed; the others are copies of it.
const COPIES_X = [-1, 0, 1];
const COPIES_Z = [0];
const ON_SCREEN = COPIES_X.length * COPIES_Z.length;
let stage: Stage;
try {
  stage = createStage(document.getElementById("sim")!, {
    gridPlane: "none", axesLength: 0,
    // Looking straight along z, down the six-sided channels.
    cameraPosition: [LX / 2, 1.1, LZ + 16], target: [LX / 2, 1.1, 0],
  });
  // A narrow, far-away view, so the channels near and far line up (a wide
  // view up close would make the far ends look smaller and hide the holes).
  stage.camera.fov = 16;
  stage.camera.updateProjectionMatrix();
} catch (err) {
  readout.textContent = `Could not start 3D view: ${err instanceof Error ? err.message : String(err)}`;
  throw err;
}

const box = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(LX, LY, LZ)),
  new THREE.LineBasicMaterial({ color: 0x8b949e, transparent: true, opacity: 0.5 }),
);
box.position.set(LX / 2, LY / 2, LZ / 2);
stage.scene.add(box);
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(3 * LX, LZ),
  new THREE.MeshBasicMaterial({ color: 0x30363d, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.set(LX / 2, 0, LZ / 2);
stage.scene.add(floor);

const COLORS = { ice: 0x9fd8ff, liquid: 0xff6b6b, hydrogen: 0xf0f0f0 };
const n = START.molecules.length;
// Smaller balls than in 04, so you can see through the channels.
const oxygens = new InstancedSpheres(stage.scene, n * ON_SCREEN, 0.09, COLORS.ice);
const hydrogens = new InstancedSpheres(stage.scene, 2 * n * ON_SCREEN, 0.055, COLORS.hydrogen);
const oPos = Array.from({ length: n * ON_SCREEN }, () => new Vec3());
const hPos = Array.from({ length: 2 * n * ON_SCREEN }, () => new Vec3());

function draw() {
  const os = sys.bodies.filter((b) => b.kind === KIND.waterO);
  const hs = sys.bodies.filter((b) => b.kind === KIND.waterH);
  let k = 0, h = 0;
  for (const cx of COPIES_X)
    for (const cz of COPIES_Z) {
      os.forEach((b, i) => {
        oPos[k].set(b.position.x + cx * LX, b.position.y, b.position.z + cz * LZ);
        oxygens.setColor(k++, order[i] > ICE_SCORE ? COLORS.ice : COLORS.liquid);
      });
      for (const b of hs) hPos[h++].set(b.position.x + cx * LX, b.position.y, b.position.z + cz * LZ);
    }
  oxygens.update(oPos.slice(0, k));
  hydrogens.update(hPos.slice(0, h));
}

// ---------------------------------------------------------------------------
// 4) Graphs and controls
// ---------------------------------------------------------------------------

const graphs = document.getElementById("graphs")!;
const probeTemp = new Probe(["water", "heater"], 800);
const probeIce = new Probe(["ice"], 800);
const tempGraph = new Graph(graphs, probeTemp, [
  { label: "the molecules (averaged over 1 ps)", color: "#ff6b4a" },
  { label: "heater", color: "#8b949e", dash: [6, 4] },
], { title: "Temperature (K)", xLabel: "time (ps)", height: 150 });
const iceGraph = new Graph(graphs, probeIce, [
  { label: "in the ice pattern", color: "#9fd8ff" },
], { title: `Molecules still in ice (out of ${n})`, xLabel: "time (ps)", height: 150, yRange: [0, n] });

const temps: number[] = [];

const controls = document.getElementById("controls")!;
const setHeater = slider(controls, {
  label: "Heater", min: 100, max: 350, step: 5, value: settings.heater,
  format: (v) => `${v} K (${Math.round(v - 273)} °C)`,
  onInput: (v) => (settings.heater = v),
});
const heatTo = (T: number) => { settings.heater = T; setHeater(T); };
buttons(controls, [
  { text: "Deep freeze (120 K)", onClick: () => heatTo(120) },
  { text: "Model's melting point (215 K)", onClick: () => heatTo(215) },
  { text: "Warm (300 K)", onClick: () => heatTo(300) },
]);
let paused = false;
buttons(controls, [
  { text: "Pause", onClick: (b) => { paused = !paused; b.textContent = paused ? "Play" : "Pause"; } },
  { text: "Restart", onClick: () => restart() },
]);

let steps = 0;
let sinceSample = 0;
/** One physics step; every 25 steps (0.05 ps) a look at who is still in ice. */
function stepOnce() {
  world.step();
  steps++;
  if (steps % 100 === 0) sys.wrap(); // bring molecules that drifted out the side back in the other side
  if (steps % 25 === 0) {
    look();
    temps.push(sys.temperature(sys.molecules));
    if (temps.length > 20) temps.shift(); // 20 looks x 0.05 ps = 1 ps
    sinceSample += 25 * world.dt;
    if (sinceSample >= 0.25) {
      sinceSample = 0;
      probeTemp.push(world.time, average(temps), settings.heater);
      probeIce.push(world.time, inIce);
    }
  }
}

const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function simulate(ps: number) {
  const count = Math.round(ps / world.dt);
  for (let k = 0; k < count; k++) stepOnce();
}

function describe(): string {
  if (inIce > 0.75 * n) return "ice";
  if (inIce > 0.45 * n) return "ice, melting at the surface";
  if (inIce > 0.1 * n) return "mostly melted (a few molecules ice-like)";
  return "liquid water";
}

function showNumbers() {
  const T = average(temps);
  readout.innerHTML =
    `time ${world.time.toFixed(1)} ps · ${T.toFixed(0)} K (${Math.round(T - 273) || 0} °C)<br>` +
    `now: <b>${describe()}</b><br>` +
    `${inIce} of ${n} molecules in the ice pattern`;
  tempGraph.refresh();
  iceGraph.refresh();
}

// ---------------------------------------------------------------------------
// 5) The loop
// ---------------------------------------------------------------------------

restart();
draw();

let sinceReadout = 0;
stage.run((dt) => {
  if (!paused) {
    const t0 = performance.now();
    for (let k = 0; k < 50 && performance.now() - t0 < 12; k += 5) for (let j = 0; j < 5; j++) stepOnce();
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
    heat: (T: number) => heatTo(T),
    restart: () => restart(),
  },
});
