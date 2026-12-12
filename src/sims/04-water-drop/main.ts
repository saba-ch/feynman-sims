// 04 · A drop of water, and steam (Feynman Vol. I, ch. 1, section 1-2, figures 1-1 and 1-2)
//
// The same real water molecules as 03 (src/engine/molecules.ts), now as a
// drop floating in a closed box. Heat it and it turns to steam; cool it and
// the steam condenses; switch off the charges and it falls apart.
// This file: 1) the physics set-up, 2) heater, 3) drawing, 4) graphs and
// controls, 5) the loop.

import * as THREE from "three";
import { KIND, MolecularSystem, Probe, RattleVerlet, World, findClusters, type Snapshot } from "../../engine";
import { Graph, InstancedSpheres, createStage, type Stage } from "../../render";
import { buttons, checkbox, slider } from "../../ui";
import start from "./start.json";

// ---------------------------------------------------------------------------
// 1) The physics
// ---------------------------------------------------------------------------

// start.json: 200 water molecules cut out of a neat grid as a ball, then left
// to settle at 300 K for 13 ps (scratch code, not part of the page).
const START = start as unknown as Snapshot;

const settings = {
  heater: 300, // K: the temperature the molecules are nudged toward
  electricPull: true, // the charges on the atoms (and so hydrogen bonds)
};

let sys: MolecularSystem;
const integrator = new RattleVerlet(() => sys.constraints);
const world = new World([], integrator, null, 0.002); // 2 fs steps, as in 03

function restart() {
  sys = MolecularSystem.fromSnapshot(START);
  sys.chargeScale = settings.electricPull ? 1 : 0;
  world.bodies = sys.bodies;
  world.accel = sys.forces();
  world.time = 0;
  integrator.reset();
  temps.length = 0;
  stepsSinceCheck = 0;
  sinceSample = 0;
  probeTemp.clear();
  probeGroups.clear();
  check();
}

function setElectricPull(on: boolean) {
  settings.electricPull = on;
  sys.chargeScale = on ? 1 : 0;
  world.accel = sys.forces(); // the forces changed...
  integrator.reset(); // ...so the remembered acceleration is stale
}

// ---------------------------------------------------------------------------
// 2) The heater
// ---------------------------------------------------------------------------

// After every step, nudge everyone's speed a little toward the heater's
// temperature (Berendsen thermostat, 1 ps time constant: gentle enough that
// you can watch the temperature climb).
world.afterStep = () => {
  const now = sys.temperature(sys.molecules);
  if (now > 0) sys.scaleVelocities(sys.molecules, Math.sqrt(1 + (world.dt / 1) * (settings.heater / now - 1)));
};

// Who is where: in the biggest drop, in a small droplet (5 or more molecules
// stuck together), or on their own (steam, which may include pairs and
// threes that just bumped into each other).
const SMALL = 5;
let groups = { drop: 0, droplets: 0, steam: 0, alone: new Set<number>() };
function check() {
  const { water, size } = findClusters(sys);
  let biggest = 0;
  for (const s of size) biggest = Math.max(biggest, s);
  const alone = new Set<number>();
  let drop = 0, droplets = 0, steam = 0;
  water.forEach((m, i) => {
    if (size[i] === biggest && biggest >= SMALL) drop++;
    else if (size[i] >= SMALL) droplets++;
    else { steam++; alone.add(m.id); }
  });
  groups = { drop, droplets, steam, alone };
}

/** A few words for what the water is doing right now. */
function describe(): string {
  const n = sys.molecules.length;
  if (groups.steam > 0.95 * n) return "steam (a gas)";
  if (groups.steam > 0.6 * n) return "mostly steam, a little liquid left";
  if (groups.drop > 0.9 * n) return groups.steam > 0 ? "a drop, giving off a little steam" : "a liquid drop";
  if (groups.droplets > groups.drop) return "steam and little droplets";
  if (groups.droplets > groups.steam) return "a drop and some little droplets";
  return "a drop and steam";
}

// ---------------------------------------------------------------------------
// 3) Drawing (1 unit = 1 nm)
// ---------------------------------------------------------------------------

const readout = document.getElementById("readout")!;
const [L] = START.size;
let stage: Stage;
try {
  stage = createStage(document.getElementById("sim")!, {
    gridPlane: "none", axesLength: 0, cameraPosition: [L / 2 + 4.2, L / 2 + 2.6, L / 2 + 6.2], target: [L / 2, L / 2, L / 2],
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

const COLORS = { oxygen: 0xff6b6b, hydrogen: 0xf0f0f0, steam: 0xf0b429 };
const oxygens = new InstancedSpheres(stage.scene, 400, 0.13, COLORS.oxygen);
const hydrogens = new InstancedSpheres(stage.scene, 800, 0.085, COLORS.hydrogen);

function draw() {
  oxygens.update(sys.bodies.filter((b) => b.kind === KIND.waterO).map((b) => b.position));
  hydrogens.update(sys.bodies.filter((b) => b.kind === KIND.waterH).map((b) => b.position));
  sys.molecules.forEach((m, i) => oxygens.setColor(i, groups.alone.has(m.id) ? COLORS.steam : COLORS.oxygen));
}

// ---------------------------------------------------------------------------
// 4) Graphs and controls
// ---------------------------------------------------------------------------

const graphs = document.getElementById("graphs")!;
const probeTemp = new Probe(["water", "heater"], 800);
const probeGroups = new Probe(["drop", "droplets", "steam"], 800);
const tempGraph = new Graph(graphs, probeTemp, [
  { label: "water (averaged over 1 ps)", color: "#ff6b4a" },
  { label: "heater", color: "#8b949e", dash: [6, 4] },
], { title: "Temperature (K)", xLabel: "time (ps)", height: 150 });
const groupGraph = new Graph(graphs, probeGroups, [
  { label: "in the drop", color: "#ff6b6b" },
  { label: "in small droplets", color: "#58a6ff" },
  { label: "on their own (steam)", color: "#f0b429" },
], { title: "Where the 200 molecules are", xLabel: "time (ps)", height: 150, yRange: [0, 200] });

// One moment's temperature of 200 molecules jiggles by about ±15 K, so the
// graph and readout show the average of the last 1 ps.
const temps: number[] = [];

const controls = document.getElementById("controls")!;
const setHeater = slider(controls, {
  label: "Heater", min: 250, max: 700, step: 10, value: settings.heater,
  format: (v) => `${v} K (${Math.round(v - 273)} °C)`,
  onInput: (v) => (settings.heater = v),
});
const heatTo = (T: number) => { settings.heater = T; setHeater(T); };
buttons(controls, [
  { text: "Room (300 K)", onClick: () => heatTo(300) },
  { text: "Hot (500 K)", onClick: () => heatTo(500) },
  { text: "Steam (680 K)", onClick: () => heatTo(680) },
]);
checkbox(controls, "Electric pull between molecules (hydrogen bonds)", settings.electricPull, setElectricPull);
let paused = false;
buttons(controls, [
  { text: "Pause", onClick: (b) => { paused = !paused; b.textContent = paused ? "Play" : "Pause"; } },
  { text: "Restart", onClick: () => restart() },
]);

let stepsSinceCheck = 0;
let sinceSample = 0;
/** One physics step, and every 25 steps (0.05 ps) a look at who is where. */
function stepOnce() {
  world.step();
  if (++stepsSinceCheck >= 25) {
    stepsSinceCheck = 0;
    check();
    temps.push(sys.temperature(sys.molecules));
    if (temps.length > 20) temps.shift(); // 20 looks x 0.05 ps = 1 ps
    sinceSample += 25 * world.dt;
    if (sinceSample >= 0.25) {
      sinceSample = 0;
      probeTemp.push(world.time, average(temps), settings.heater);
      probeGroups.push(world.time, groups.drop, groups.droplets, groups.steam);
    }
  }
}

const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function simulate(ps: number) {
  const steps = Math.round(ps / world.dt);
  for (let k = 0; k < steps; k++) stepOnce();
}

function showNumbers() {
  const T = average(temps);
  readout.innerHTML =
    `time ${world.time.toFixed(1)} ps · ${T.toFixed(0)} K (${(T - 273).toFixed(0)} °C)<br>` +
    `now: <b>${describe()}</b><br>` +
    `${groups.drop} in the drop, ${groups.droplets} in small droplets, ${groups.steam} on their own`;
  tempGraph.refresh();
  groupGraph.refresh();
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
    electricPull: (on: boolean) => setElectricPull(on),
  },
});
