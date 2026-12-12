// 08 · Carbon burning in oxygen (Feynman Vol. I, ch. 1, section 1-4, figure 1-8)
//
// A lump of coal (carbon atoms in graphite's layers, held in place) under pure
// oxygen. Cold, the oxygen just bounces off. Strike a match and an oxygen
// molecule hits hard enough to react: two carbon monoxide molecules fly off
// fast, heating the gas, so more oxygen hits hard enough... a fire.
// The reaction rule and its energies are in src/engine/burning.ts.
// This file: 1) the physics set-up, 2) the match and the cooling walls,
// 3) drawing, 4) graphs and controls, 5) the loop.

import * as THREE from "three";
import { Burner, COAL, KIND, MolecularSystem, O2, Probe, Random, RattleVerlet, Vec3, World, type Molecule, type Snapshot } from "../../engine";
import { Graph, InstancedSpheres, createStage, type Stage } from "../../render";
import { buttons } from "../../ui";
import start from "./start.json";

// ---------------------------------------------------------------------------
// 1) The physics
// ---------------------------------------------------------------------------

// start.json: two layers of graphite (672 carbon atoms, a patch 3 nm square)
// with 20 oxygen molecules above it at 300 K, settled for 4 ps (scratch code).
// The box's sides wrap around, so the coal is really an endless flat surface.
const START = start as unknown as Snapshot;
const ROOM = 300; // K
const BURN = { barrier: 20, heat: 221 }; // kJ/mol, see burning.ts

let sys: MolecularSystem;
let burner: Burner;
const integrator = new RattleVerlet(() => sys.constraints);
const world = new World([], integrator, null, 0.002); // 2 fs steps
const rnd = new Random(11);
let gas: Molecule[] = [];
let matchUntil = -1; // time (ps) the match goes out

function restart() {
  sys = MolecularSystem.fromSnapshot(START);
  burner = new Burner(sys, BURN);
  moleculesChanged();
  world.time = 0;
  matchUntil = -1;
  lastReactions = 0;
  lastReactionTime = -Infinity;
  temps.length = 0;
  steps = 0;
  sinceSample = 0;
  probeTemp.clear();
  probeGas.clear();
}

/** After molecules appear or disappear, tell the stepper. */
function moleculesChanged() {
  gas = sys.molecules.filter((m) => m.recipe !== COAL);
  world.bodies = sys.bodies;
  world.accel = sys.forces();
  integrator.reset();
}

// ---------------------------------------------------------------------------
// 2) The match, and the walls that let heat escape
// ---------------------------------------------------------------------------

// The box's walls stay at room temperature and slowly take heat out of the
// gas (every step everyone's speed is nudged toward 300 K, gently: it would
// take about 30 ps to lose most of the heat). While the match burns (2 ps),
// the gas is instead nudged hard toward 1500 K, like a flame held to it.
world.afterStep = () => {
  const lit = world.time < matchUntil;
  const target = lit ? 1500 : ROOM, tau = lit ? 0.2 : 30;
  const now = sys.temperature(gas);
  if (now > 0) sys.scaleVelocities(gas, Math.sqrt(Math.max(0.5, Math.min(2, 1 + (world.dt / tau) * (target / now - 1)))));
};

function strikeMatch() {
  matchUntil = world.time + 2;
}

/** Adds `n` oxygen molecules near the top of the box, at room temperature. */
function addOxygen(n: number) {
  const [X, H, Z] = sys.size;
  const added: Molecule[] = [];
  for (let tries = 0; added.length < n && tries < 2000; tries++) {
    const p = new Vec3(rnd.next() * X, H - 0.4 - rnd.next() * 0.8, rnd.next() * Z);
    const m = sys.addRandomlyTurned(O2, p, rnd, 0.4);
    if (m) added.push(m);
  }
  sys.thermalize(added, ROOM, rnd);
  moleculesChanged();
}

// ---------------------------------------------------------------------------
// 3) Drawing (1 unit = 1 nm)
// ---------------------------------------------------------------------------

const readout = document.getElementById("readout")!;
const [X, H, Z] = START.size;
let stage: Stage;
try {
  stage = createStage(document.getElementById("sim")!, {
    gridPlane: "none", axesLength: 0, cameraPosition: [X / 2 + 3.2, H / 2 + 2.4, Z / 2 + 5.4], target: [X / 2, H / 2 - 0.4, Z / 2],
  });
} catch (err) {
  readout.textContent = `Could not start 3D view: ${err instanceof Error ? err.message : String(err)}`;
  throw err;
}

const box = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(X, H, Z)),
  new THREE.LineBasicMaterial({ color: 0x8b949e, transparent: true, opacity: 0.45 }),
);
box.position.set(X / 2, H / 2, Z / 2);
stage.scene.add(box);

const COLORS = { coal: 0x3d434b, carbon: 0x9aa4b2, oxygen: 0xff6b6b };
const coal = new InstancedSpheres(stage.scene, 1000, 0.1, COLORS.coal);
const carbons = new InstancedSpheres(stage.scene, 400, 0.15, COLORS.carbon); // carbon in CO
const oxygens = new InstancedSpheres(stage.scene, 800, 0.15, COLORS.oxygen);

function draw() {
  const pick = (kind: number) => sys.bodies.filter((b) => b.kind === kind).map((b) => b.position);
  coal.update(pick(KIND.coal));
  carbons.update(pick(KIND.carbonInCO));
  oxygens.update(pick(KIND.oxygen));
}

// ---------------------------------------------------------------------------
// 4) Graphs and controls
// ---------------------------------------------------------------------------

const graphs = document.getElementById("graphs")!;
const probeTemp = new Probe(["gas", "walls"], 800);
const probeGas = new Probe(["O2", "CO"], 800);
const tempGraph = new Graph(graphs, probeTemp, [
  { label: "the gas (averaged over 1 ps)", color: "#ff6b4a" },
  { label: "walls (room temperature)", color: "#8b949e", dash: [6, 4] },
], { title: "Temperature (K)", xLabel: "time (ps)", height: 150 });
const gasGraph = new Graph(graphs, probeGas, [
  { label: "oxygen molecules left (O₂)", color: "#ff6b6b" },
  { label: "carbon monoxide made (CO)", color: "#9aa4b2" },
], { title: "Molecules", xLabel: "time (ps)", height: 150 });

const temps: number[] = [];

const controls = document.getElementById("controls")!;
buttons(controls, [
  { text: "Strike a match", onClick: () => strikeMatch() },
  { text: "Add 10 oxygen", onClick: () => addOxygen(10) },
]);
let paused = false;
buttons(controls, [
  { text: "Pause", onClick: (b) => { paused = !paused; b.textContent = paused ? "Play" : "Pause"; } },
  { text: "Restart", onClick: () => restart() },
]);

let steps = 0;
let sinceSample = 0;
/** One physics step; every 5 steps, see whether any oxygen hit the coal hard enough. */
function stepOnce() {
  world.step();
  steps++;
  if (steps % 100 === 0) sys.wrap();
  if (steps % 5 === 0 && burner.check() > 0) moleculesChanged();
  if (steps % 25 === 0) {
    temps.push(sys.temperature(gas));
    if (temps.length > 20) temps.shift(); // 20 looks x 0.05 ps = 1 ps
    sinceSample += 25 * world.dt;
    if (sinceSample >= 0.25) {
      sinceSample = 0;
      probeTemp.push(world.time, average(temps), ROOM);
      probeGas.push(world.time, count("O2"), count("CO"));
    }
  }
}

const count = (name: string) => gas.filter((m) => m.recipe.name === name).length;
const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function simulate(ps: number) {
  const n = Math.round(ps / world.dt);
  for (let k = 0; k < n; k++) stepOnce();
}

let lastReactions = 0, lastReactionTime = -Infinity;
function describe(T: number): string {
  if (burner.reactions > lastReactions) { lastReactions = burner.reactions; lastReactionTime = world.time; }
  if (world.time < matchUntil) return "the match is lit";
  if (count("O2") === 0) return burner.reactions ? "out: all the oxygen is used up" : "no oxygen";
  if (world.time - lastReactionTime < 3) return "burning!";
  if (burner.reactions && T > 600) return "hot, but no reaction for a while";
  return "cold: the oxygen just bounces off";
}

function showNumbers() {
  const T = average(temps);
  readout.innerHTML =
    `time ${world.time.toFixed(1)} ps · gas ${T.toFixed(0)} K<br>` +
    `now: <b>${describe(T)}</b><br>` +
    `${count("O2")} O₂ left, ${count("CO")} CO made · ${burner.bounces} bounces off the coal`;
  tempGraph.refresh();
  gasGraph.refresh();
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
    match: () => strikeMatch(),
    addOxygen: (n: number) => addOxygen(n),
    restart: () => restart(),
  },
});
