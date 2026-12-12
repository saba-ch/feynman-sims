// 07 · Salt dissolving in water (Feynman Vol. I, ch. 1, section 1-3, figures 1-6 and 1-7)
//
// A small crystal of salt (sodium and chloride ions, src/engine/salt.ts) in
// the same real water as 03 to 06. The water's charges pull the ions out of
// the crystal one by one, and each freed ion wears a coat of water.
// This file: 1) the physics set-up, 2) heater and "who is where", 3) drawing,
// 4) graphs and controls, 5) the loop.

import * as THREE from "three";
import { KIND, MolecularSystem, Probe, RattleVerlet, Vec3, World, saltPieces, watersTouchingIons, type Snapshot } from "../../engine";
import { Graph, InstancedSpheres, createStage, type Stage } from "../../render";
import { buttons, checkbox, slider } from "../../ui";
import start from "./start.json";

// ---------------------------------------------------------------------------
// 1) The physics
// ---------------------------------------------------------------------------

// start.json: a 3 x 3 x 3 cube of salt with one corner sodium left out, so
// there are 13 of each and the charges add up to zero (26 ions), in the
// middle of a 2.2 nm box of 268 water molecules. The water was left to
// settle around the crystal at 300 K for 4 ps while the ions were held still
// (scratch code, not part of the page). The box's sides wrap around, as in 03.
const START = start as unknown as Snapshot;

const settings = {
  heater: 420, // K: hot, so you don't have to wait too long (see the page)
  showAllWater: false, // false: water not touching an ion is drawn dim
};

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
  outSince.clear();
  cameBack = 0;
  probeTemp.clear();
  probeIons.clear();
  look();
}

// ---------------------------------------------------------------------------
// 2) The heater, and who is where
// ---------------------------------------------------------------------------

// Nudge everyone's speed toward the heater's temperature (as in 04).
world.afterStep = () => {
  const now = sys.temperature(sys.molecules);
  if (now > 0) sys.scaleVelocities(sys.molecules, Math.sqrt(1 + (world.dt / 1) * (settings.heater / now - 1)));
};

let inCrystal: boolean[] = [];
let touching = new Set<number>();
let out = 0; // ions in the water right now
// An ion right at the crystal's edge can wobble across the 0.36 nm line many
// times a picosecond, so "came back" only counts ions that were properly out
// in the water for at least 1 ps before sticking again.
const outSince = new Map<number, number>(); // ion -> time it left
let cameBack = 0;
function look() {
  ({ inCrystal } = saltPieces(sys));
  touching = watersTouchingIons(sys);
  out = inCrystal.filter((x) => !x).length;
  inCrystal.forEach((now, i) => {
    if (!now && !outSince.has(i)) outSince.set(i, world.time);
    if (now && outSince.has(i)) {
      if (world.time - outSince.get(i)! >= 1) cameBack++;
      outSince.delete(i);
    }
  });
}

// ---------------------------------------------------------------------------
// 3) Drawing (1 unit = 1 nm)
// ---------------------------------------------------------------------------

const readout = document.getElementById("readout")!;
const [L] = START.size;
let stage: Stage;
try {
  stage = createStage(document.getElementById("sim")!, {
    gridPlane: "none", axesLength: 0, cameraPosition: [L / 2 + 2.6, L / 2 + 1.8, L / 2 + 4.3], target: [L / 2, L / 2, L / 2],
  });
} catch (err) {
  readout.textContent = `Could not start 3D view: ${err instanceof Error ? err.message : String(err)}`;
  throw err;
}

const box = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(L, L, L)),
  new THREE.LineBasicMaterial({ color: 0x8b949e, transparent: true, opacity: 0.5 }),
);
box.position.set(L / 2, L / 2, L / 2);
stage.scene.add(box);

// Sizes roughly as the model has them: sodium small, chloride big.
const COLORS = {
  sodium: 0xb392f0, chloride: 0x7ee787,
  oxygen: 0xff6b6b, hydrogen: 0xf0f0f0, dimWater: 0x8b5a5e,
};
const ionCount = START.molecules.filter(([name]) => name !== "H2O").length;
const waterCount = START.molecules.length - ionCount;
const sodiums = new InstancedSpheres(stage.scene, ionCount, 0.1, COLORS.sodium);
const chlorides = new InstancedSpheres(stage.scene, ionCount, 0.18, COLORS.chloride);
const oxygens = new InstancedSpheres(stage.scene, waterCount, 0.11, COLORS.oxygen);
const hydrogens = new InstancedSpheres(stage.scene, 2 * waterCount, 0.07, COLORS.hydrogen);
// Water not touching any ion: just a small dot where its oxygen is, so you
// can see through it to the crystal.
const dots = new InstancedSpheres(stage.scene, waterCount, 0.035, COLORS.dimWater);

function draw() {
  sodiums.update(sys.bodies.filter((b) => b.kind === KIND.sodium).map((b) => b.position));
  chlorides.update(sys.bodies.filter((b) => b.kind === KIND.chloride).map((b) => b.position));
  const os: Vec3[] = [], hs: Vec3[] = [], far: Vec3[] = [];
  sys.molecules.forEach((m, i) => {
    if (m.recipe.name !== "H2O") return;
    if (settings.showAllWater || touching.has(i)) {
      os.push(sys.bodies[m.first].position);
      hs.push(sys.bodies[m.first + 1].position, sys.bodies[m.first + 2].position);
    } else far.push(sys.bodies[m.first].position);
  });
  oxygens.update(os);
  hydrogens.update(hs);
  dots.update(far);
}

// ---------------------------------------------------------------------------
// 4) Graphs and controls
// ---------------------------------------------------------------------------

const graphs = document.getElementById("graphs")!;
const probeTemp = new Probe(["water", "heater"], 800);
const probeIons = new Probe(["out"], 800);
const tempGraph = new Graph(graphs, probeTemp, [
  { label: "the molecules (averaged over 1 ps)", color: "#ff6b4a" },
  { label: "heater", color: "#8b949e", dash: [6, 4] },
], { title: "Temperature (K)", xLabel: "time (ps)", height: 150 });
const ionGraph = new Graph(graphs, probeIons, [
  { label: "ions in the water", color: "#7ee787" },
], { title: `Ions pulled out of the crystal (out of ${ionCount})`, xLabel: "time (ps)", height: 150, yRange: [0, ionCount] });

const temps: number[] = [];

const controls = document.getElementById("controls")!;
const setHeater = slider(controls, {
  label: "Heater", min: 280, max: 480, step: 10, value: settings.heater,
  format: (v) => `${v} K (${Math.round(v - 273)} °C)`,
  onInput: (v) => (settings.heater = v),
});
const heatTo = (T: number) => { settings.heater = T; setHeater(T); };
buttons(controls, [
  { text: "Room (300 K)", onClick: () => heatTo(300) },
  { text: "Hot (420 K)", onClick: () => heatTo(420) },
  { text: "Very hot (470 K)", onClick: () => heatTo(470) },
]);
checkbox(controls, "Show all the water (not just the water touching ions)", settings.showAllWater, (on) => (settings.showAllWater = on));
let paused = false;
buttons(controls, [
  { text: "Pause", onClick: (b) => { paused = !paused; b.textContent = paused ? "Play" : "Pause"; } },
  { text: "New crystal", onClick: () => restart() },
]);

let steps = 0;
let sinceSample = 0;
/** One physics step; every 25 steps (0.05 ps) a look at which ions are where. */
function stepOnce() {
  world.step();
  steps++;
  if (steps % 100 === 0) sys.wrap();
  if (steps % 25 === 0) {
    look();
    temps.push(sys.temperature(sys.molecules));
    if (temps.length > 20) temps.shift(); // 20 looks x 0.05 ps = 1 ps
    sinceSample += 25 * world.dt;
    if (sinceSample >= 0.25) {
      sinceSample = 0;
      probeTemp.push(world.time, average(temps), settings.heater);
      probeIons.push(world.time, out);
    }
  }
}

const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function simulate(ps: number) {
  const count = Math.round(ps / world.dt);
  for (let k = 0; k < count; k++) stepOnce();
}

function showNumbers() {
  const T = average(temps);
  readout.innerHTML =
    `time ${world.time.toFixed(1)} ps · ${T.toFixed(0)} K (${Math.round(T - 273) || 0} °C)<br>` +
    `<b>${ionCount - out}</b> ions in the crystal, <b>${out}</b> in the water` +
    (cameBack ? ` · ${cameBack} came back and stuck again` : "") + `<br>` +
    `${touching.size} water molecules touching an ion`;
  tempGraph.refresh();
  ionGraph.refresh();
}

// ---------------------------------------------------------------------------
// 5) The loop
// ---------------------------------------------------------------------------

restart();
draw();

// Each frame: as many steps as fit in about 20 ms. This page has more atoms
// than 04, and dissolving is slow, so it spends a bit more of each frame on
// physics (the picture updates about 40 times a second instead of 60).
let sinceReadout = 0;
stage.run((dt) => {
  if (!paused) {
    const t0 = performance.now();
    for (let k = 0; k < 50 && performance.now() - t0 < 20; k++) stepOnce();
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
    showAllWater: (on: boolean) => { settings.showAllWater = on; draw(); },
  },
});
