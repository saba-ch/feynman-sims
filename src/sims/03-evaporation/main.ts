// 03 · Water evaporating (Feynman Vol. I, ch. 1, section 1-3, figure 1-5)
//
// Real molecules this time: water (H2O), nitrogen (N2) and oxygen (O2), with
// real charges, sizes and masses, in real units (nm, ps, K). The physics is in
// src/engine/molecules.ts (forces), src/engine/rattle.ts (rigid molecules) and
// src/engine/evaporation.ts (who has left the water). This file: 1) the
// physics set-up, 2) stove and blowing, 3) drawing, 4) graphs and controls,
// 5) the loop.

import * as THREE from "three";
import { EvaporationCounter, KIND, MolecularSystem, Probe, RattleVerlet, World, type Molecule, type Snapshot } from "../../engine";
import { Graph, InstancedSpheres, createStage, type Stage } from "../../render";
import { buttons, checkbox, slider } from "../../ui";
import start from "./start.json";

// ---------------------------------------------------------------------------
// 1) The physics
// ---------------------------------------------------------------------------

// start.json is water that has already settled at 500 K under air, saved by
// scratch code that heated it up from a neat grid of molecules for ~70 ps.
const START = start as unknown as Snapshot;

const settings = {
  stove: false, // when on, the stove gently holds the water at `stoveTemperature`
  stoveTemperature: 500, // K
  blowing: false,
  highlightVapour: true,
};

let sys: MolecularSystem;
let counter: EvaporationCounter;
let blownAway = 0;
// RATTLE: velocity Verlet plus "keep every bond its exact length". The bonds
// list is read fresh each step, because blowing removes molecules.
const integrator = new RattleVerlet(() => sys.constraints);
// 2 femtoseconds (0.002 ps) per step: the fastest motion left (a water
// molecule spinning) takes about 20 steps per wobble.
const world = new World([], integrator, null, 0.002);

function restart() {
  sys = MolecularSystem.fromSnapshot(START);
  counter = new EvaporationCounter(sys);
  blownAway = 0;
  world.bodies = sys.bodies;
  world.accel = sys.forces();
  world.time = 0;
  integrator.reset();
  temps.length = 0;
  stepsSinceCheck = 0;
  sinceSample = 0;
  probeTemp.clear();
  probeCounts.clear();
  check();
}

// The latest answer to "who is in the water, who is in the air".
let state = { inWater: [] as Molecule[], inAir: [] as Molecule[], surface: 0 };

/** Checks who has left or come back (every 25 steps: it takes a little time). */
function check() {
  state = counter.update();
}

// ---------------------------------------------------------------------------
// 2) Stove and blowing
// ---------------------------------------------------------------------------

world.afterStep = () => {
  sys.wrap(); // molecules leaving one side come back in the other
  if (settings.stove && state.inWater.length) {
    // The stove: each step, nudge the water's temperature a little toward the
    // stove's (Berendsen thermostat, 0.5 ps time constant). Only the water is
    // heated; the air warms up by being hit by water molecules.
    const now = sys.temperature(state.inWater);
    if (now > 0) sys.scaleVelocities(state.inWater, Math.sqrt(1 + (world.dt / 0.5) * (settings.stoveTemperature / now - 1)));
  }
};

/** Blowing: a breeze carries off water molecules 0.3 nm or more above the surface. */
function blow() {
  const gone = new Set(state.inAir.filter((m) => sys.bodies[m.first].position.y > state.surface + 0.3));
  if (gone.size === 0) return;
  sys.remove(gone);
  counter.forget([...gone].map((m) => m.id));
  blownAway += gone.size;
  world.bodies = sys.bodies; // remove() made new arrays
  integrator.reset();
  state.inAir = state.inAir.filter((m) => !gone.has(m));
}

// ---------------------------------------------------------------------------
// 3) Drawing (1 unit in the 3D scene = 1 nm)
// ---------------------------------------------------------------------------

const readout = document.getElementById("readout")!;
const [LX, LY, LZ] = START.size;
let stage: Stage;
try {
  stage = createStage(document.getElementById("sim")!, {
    gridPlane: "none", axesLength: 0, cameraPosition: [LX / 2 + 5.6, 4.4, LZ / 2 + 7.8], target: [LX / 2, 2.7, LZ / 2],
  });
} catch (err) {
  readout.textContent = `Could not start 3D view: ${err instanceof Error ? err.message : String(err)}`;
  throw err;
}

// The box edges, and the bottom of the pot (it glows orange while the stove is on).
const box = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(LX, LY, LZ)),
  new THREE.LineBasicMaterial({ color: 0x8b949e, transparent: true, opacity: 0.5 }),
);
box.position.set(LX / 2, LY / 2, LZ / 2);
stage.scene.add(box);
const plateMaterial = new THREE.MeshStandardMaterial({ color: 0x30363d, emissive: 0x000000 });
const plate = new THREE.Mesh(new THREE.BoxGeometry(LX, 0.06, LZ), plateMaterial);
plate.position.set(LX / 2, -0.03, LZ / 2);
stage.scene.add(plate);

// One set of spheres per kind of atom. The radii are a bit under the atoms'
// real sizes (an oxygen atom is about 0.15 nm), so you can see between them.
const COLORS = { oxygen: 0xff6b6b, hydrogen: 0xf0f0f0, nitrogen: 0x6c8cff, vapour: 0xf0b429 };
const waterO = new InstancedSpheres(stage.scene, 400, 0.13, COLORS.oxygen);
const waterH = new InstancedSpheres(stage.scene, 800, 0.085, COLORS.hydrogen);
const airN = new InstancedSpheres(stage.scene, 100, 0.13, COLORS.nitrogen);
const airO = new InstancedSpheres(stage.scene, 100, 0.13, COLORS.oxygen);

// The breeze: a few arrows across the top while blowing.
const wind = new THREE.Group();
for (let k = 0; k < 6; k++) {
  const arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.2, 3 + (k % 3) * 0.9, 0.4 + (k % 2) * 1.6), 1.6, 0x58a6ff, 0.25, 0.15);
  wind.add(arrow);
}
stage.scene.add(wind);

function draw() {
  const kinds = sys.bodies.map((b) => b.kind);
  const pick = (kind: number) => sys.bodies.filter((_, i) => kinds[i] === kind).map((b) => b.position);
  const oPositions = pick(KIND.waterO);
  waterO.update(oPositions);
  waterH.update(pick(KIND.waterH));
  airN.update(pick(KIND.nitrogen));
  airO.update(pick(KIND.oxygen));
  // Water molecules out in the air: oxygen drawn yellow.
  const out = new Set(state.inAir.map((m) => m.id));
  let i = 0;
  for (const m of sys.molecules) {
    if (m.recipe.name !== "H2O") continue;
    waterO.setColor(i++, settings.highlightVapour && out.has(m.id) ? COLORS.vapour : COLORS.oxygen);
  }
  plateMaterial.emissive.set(settings.stove ? 0x7a2a00 : 0x000000);
  wind.visible = settings.blowing;
}

// ---------------------------------------------------------------------------
// 4) Graphs and controls
// ---------------------------------------------------------------------------

const graphs = document.getElementById("graphs")!;
const probeTemp = new Probe(["water", "stove"], 600);
const probeCounts = new Probe(["left", "came back", "blown away"], 600);
const tempGraph = new Graph(graphs, probeTemp, [
  { label: "water (averaged over 2 ps)", color: "#ff6b4a" },
  { label: "stove", color: "#8b949e", dash: [6, 4] },
], { title: "Water temperature (K)", xLabel: "time (ps)", height: 150 });
const countGraph = new Graph(graphs, probeCounts, [
  { label: "left the water", color: "#f0b429" },
  { label: "came back", color: "#58a6ff" },
  { label: "blown away", color: "#8b949e", dash: [6, 4] },
], { title: "Water molecules, total so far", xLabel: "time (ps)", height: 150, yFromZero: true });

// The temperature of 200 molecules jiggles by about ±15 K from moment to
// moment, so the graph shows the average of the last 2 ps.
const temps: number[] = [];

const controls = document.getElementById("controls")!;
const [blowButton] = buttons(controls, [{
  text: "Blow away the vapour",
  onClick: (b) => {
    settings.blowing = !settings.blowing;
    b.textContent = settings.blowing ? "Stop blowing" : "Blow away the vapour";
  },
}]);
checkbox(controls, "Stove on (holds the water at the temperature below)", settings.stove, (v) => (settings.stove = v));
slider(controls, {
  label: "Stove temperature", min: 400, max: 560, step: 10, value: settings.stoveTemperature,
  format: (v) => `${v} K (${Math.round(v - 273)} °C)`,
  onInput: (v) => (settings.stoveTemperature = v),
});
checkbox(controls, "Show escaped water molecules in yellow", settings.highlightVapour, (v) => (settings.highlightVapour = v));
let paused = false;
buttons(controls, [
  { text: "Pause", onClick: (b) => { paused = !paused; b.textContent = paused ? "Play" : "Pause"; } },
  {
    text: "Restart",
    onClick: () => {
      settings.blowing = false;
      blowButton.textContent = "Blow away the vapour";
      restart();
    },
  },
]);

/** One physics step, and every 25 steps (0.05 ps) a check of who has left. */
let stepsSinceCheck = 0;
function stepOnce() {
  world.step();
  if (++stepsSinceCheck >= 25) {
    stepsSinceCheck = 0;
    afterCheck();
  }
}

/** Advances the simulation by `ps` picoseconds (used by the screenshot script). */
function simulate(ps: number) {
  const steps = Math.round(ps / world.dt);
  for (let k = 0; k < steps; k++) stepOnce();
}

let sinceSample = 0;
function afterCheck() {
  check();
  if (settings.blowing) blow();
  // Note the water temperature every check (0.05 ps); add a graph point every 0.25 ps.
  sinceSample += 25 * world.dt;
  temps.push(sys.temperature(state.inWater));
  if (temps.length > 40) temps.shift(); // 40 checks x 0.05 ps = 2 ps
  if (sinceSample >= 0.25) {
    sinceSample = 0;
    const avg = temps.reduce((a, b) => a + b, 0) / temps.length;
    probeTemp.push(world.time, avg, settings.stove ? settings.stoveTemperature : null);
    probeCounts.push(world.time, counter.left, counter.returned, blownAway);
  }
}

function showNumbers() {
  const avg = temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : 0;
  readout.innerHTML =
    `time ${world.time.toFixed(1)} ps · water ${avg.toFixed(0)} K (${(avg - 273).toFixed(0)} °C)<br>` +
    `${state.inWater.length} water molecules in the water, ${state.inAir.length} in the air<br>` +
    `left the water ${counter.left} times, came back ${counter.returned} times` +
    (blownAway ? `<br>blown away: ${blownAway}` : "");
  tempGraph.refresh();
  countGraph.refresh();
}

// ---------------------------------------------------------------------------
// 5) The loop
// ---------------------------------------------------------------------------

restart();
draw();

// Each frame, run as many steps as fit in about 12 ms, so the page stays smooth
// on slow computers and runs faster on fast ones.
let sinceReadout = 0;
stage.run((dt) => {
  if (!paused) {
    const t0 = performance.now();
    let k = 0;
    while (performance.now() - t0 < 12 && k < 50) {
      for (let j = 0; j < 5; j++) stepOnce();
      k += 5;
    }
  }
  draw();
  sinceReadout += dt;
  if (sinceReadout > 0.2) {
    sinceReadout = 0;
    showNumbers();
  }
});

// For the screenshot script (scripts/stages.mjs): jump ahead and press buttons from code.
Object.assign(window, {
  sim: {
    simulate: (ps: number) => { simulate(ps); draw(); showNumbers(); },
    pause: () => { paused = true; },
    blow: () => blowButton.click(),
  },
});
