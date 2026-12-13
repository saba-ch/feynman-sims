// 10 · Solid, liquid, gas: a playground.
//
// What makes atoms a solid, a liquid or a gas, and why does one turn into
// another? 240 argon atoms in a flat box, pulling and pushing each other with
// the Lennard-Jones force. Heat them, cool them, follow one, and watch the
// measures change.
//
// The parts:
//   physics.ts   forces and motion (nothing about drawing)
//   measure.ts   neighbours, wandering, and the solid/liquid/gas label
//   units.ts     atom units -> nm, ps, K for argon
//   draw.ts      the picture
//   graphs.ts    the three graphs
//   questions.ts the predict-then-try cards
// This file wires them together: 1) set-up, 2) heater, 3) following an atom,
// 4) the loop, 5) controls.

import { Atoms, crystal, spreadOut } from "./physics";
import { LAG_PS, Measures, SAMPLE } from "./measure";
import { TAU_PS, fromKelvin, kJmol, kelvin } from "./units";
import { View, type Follow } from "./draw";
import liquidStart from "./liquid.json";
import { HeatGraph, StateGraph, WanderGraph } from "./graphs";
import { questionCards, type Lab } from "./questions";
import { buttons, checkbox, select, slider } from "../../ui";

// ---------------------------------------------------------------------------
// 1) Set-up
// ---------------------------------------------------------------------------

const WIDTH = 64, HEIGHT = 44; // box size in sigma (about 22 x 15 nm)
const COLS = 16, ROWS = 15; // the starting crystal: 240 atoms
const START_K = 12; // starting temperature, kelvin
const DT = 0.005; // time step, tau (about 11 femtoseconds)
const SPACING = 1.11; // crystal spacing in sigma, for "atom spacings"
const GRAVITY = 0.02;
const HEAT_UNIT = 0.004; // heater "x1": epsilon per atom per tau

// Velocities start at twice the temperature: about half the kinetic energy
// soon goes into stretching the springs between atoms, so it settles near START_K.
let atoms: Atoms = crystal(COLS, ROWS, WIDTH, HEIGHT, fromKelvin(2 * START_K));
let measures = new Measures(atoms);
let nextSample = SAMPLE;
let nextPoint = 0;

// ---------------------------------------------------------------------------
// 2) The heater: either a steady flow of heat in or out, or holding a temperature
// ---------------------------------------------------------------------------

const heater = { mode: "flow" as "flow" | "hold", rate: 0, holdK: 50, relax: 2, recent: 0 };

function runHeater(): void {
  const q = heater.mode === "flow"
    ? atoms.addHeat(heater.rate * HEAT_UNIT * atoms.n * DT)
    : atoms.holdTemperature(fromKelvin(heater.holdK), DT, heater.relax);
  // For the glow on the box edge: heat per atom per tau, smoothed.
  heater.recent += 0.01 * (q / atoms.n / DT / (3 * HEAT_UNIT) - heater.recent);
}

// ---------------------------------------------------------------------------
// 3) Following one atom
// ---------------------------------------------------------------------------

let follow: Follow | null = null;
/** The followed atom's neighbours at each sample, for "new neighbours in the last 10 ps". */
let pastNeighbours: Set<number>[] = [];
const TRAIL_SAMPLES = Math.round(60 / TAU_PS / SAMPLE); // 60 ps of trail
const LAG_SAMPLES = Math.round(LAG_PS / TAU_PS / SAMPLE);

function followAtom(i: number): void {
  follow = { atom: i, trail: [], home: { x: atoms.x[i], y: atoms.y[i] }, neighbours: measures.neighboursOf(i) };
  pastNeighbours = [];
}

/** The atom in the middle of the starting crystal. */
const middleAtom = () => Math.floor(ROWS / 2) * COLS + Math.floor(COLS / 2);

/** An atom deep inside the liquid: touching at least 4 others, nearest the middle of the puddle. */
function middleOfLiquid(): number {
  let cx = 0, cy = 0, count = 0;
  for (let i = 0; i < atoms.n; i++) {
    if (measures.neighbourCount[i] >= 3) { cx += atoms.x[i]; cy += atoms.y[i]; count++; }
  }
  cx /= count; cy /= count;
  let best = 0, bestD = Infinity;
  for (let i = 0; i < atoms.n; i++) {
    const d = (atoms.x[i] - cx) ** 2 + (atoms.y[i] - cy) ** 2;
    if (measures.neighbourCount[i] >= 4 && d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function sampleFollow(): void {
  if (!follow) return;
  const i = follow.atom;
  follow.trail.push({ x: atoms.x[i], y: atoms.y[i] });
  if (follow.trail.length > TRAIL_SAMPLES) follow.trail.shift();
  follow.neighbours = measures.neighboursOf(i);
  pastNeighbours.push(new Set(follow.neighbours));
  if (pastNeighbours.length > LAG_SAMPLES + 1) pastNeighbours.shift();
}

/** Atoms touching the followed atom now that weren't touching it 10 ps ago. */
function newNeighbours(): number {
  if (!follow || !pastNeighbours.length) return 0;
  const old = pastNeighbours[0];
  return follow.neighbours.filter((j) => !old.has(j)).length;
}

// ---------------------------------------------------------------------------
// 4) The loop
// ---------------------------------------------------------------------------

let paused = false;
let speed = 40; // simulated picoseconds per real second
let carry = 0; // fraction of a step left over from the last frame
let tSum = 0, tCount = 0; // temperature averaged between graph points
const recentT: number[] = [];

/** Run the physics forward by `tau` (in tau units), measuring as we go. */
function advance(tau: number): void {
  carry += tau / DT;
  const steps = Math.floor(carry);
  carry -= steps;
  for (let s = 0; s < steps; s++) {
    atoms.step(DT);
    runHeater();
    tSum += atoms.temperature();
    tCount++;
    if (atoms.time >= nextSample) {
      nextSample += SAMPLE;
      measures.sample(atoms);
      sampleFollow();
    }
    if (atoms.time >= nextPoint) {
      nextPoint += 1 / TAU_PS; // a graph point every 1 ps
      addGraphPoints();
    }
  }
}

const container = document.getElementById("sim")!;
const view = new View(container, WIDTH, HEIGHT, () => [document.querySelector(".panel"), document.getElementById("graphs")]);
const graphBox = document.getElementById("graphs")!;
const heatGraph = new HeatGraph(graphBox);
const wanderGraph = new WanderGraph(graphBox);
const stateGraph = new StateGraph(graphBox, COLS * ROWS);
view.resize(); // the graphs now take their space, so fit the box between the panels again

function addGraphPoints(): void {
  const t = atoms.time * TAU_PS;
  // Temperature averaged over the last 5 ps: with only 240 atoms it jitters a lot from moment to moment.
  recentT.push(tCount ? tSum / tCount : atoms.temperature());
  if (recentT.length > 5) recentT.shift();
  tSum = tCount = 0;
  const temp = recentT.reduce((a, b) => a + b, 0) / recentT.length;
  heatGraph.push(kJmol(atoms.heatAdded / atoms.n), kelvin(temp));
  const mine = follow ? Math.max(0.03, measures.wander[follow.atom] / SPACING) : null;
  wanderGraph.push(t, Math.max(0.03, measures.meanWander() / SPACING), mine, 1);
  const [s, l, g] = measures.counts();
  stateGraph.push(t, s, l, g);
}

let colorBy: "state" | "speed" = "state";
const readout = document.getElementById("readout")!;
let lastText = 0, lastGraphs = 0, lastFrame = performance.now();

function frame(now: number): void {
  const elapsed = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!paused) advance((speed * elapsed) / TAU_PS);
  render();
  if (now - lastText > 150) { lastText = now; showReadout(); }
  if (now - lastGraphs > 250) { lastGraphs = now; refreshGraphs(); }
  requestAnimationFrame(frame);
}

function render(): void {
  view.draw(atoms, measures, { colorBy, follow, heater: heater.recent });
}

function refreshGraphs(): void {
  heatGraph.refresh();
  wanderGraph.refresh();
  stateGraph.refresh();
}

function showReadout(): void {
  const t = atoms.temperature();
  const lines = [
    `Temperature: <b>${kelvin(t).toFixed(0)} K</b>`,
    `Jiggle vs pull: kT is <b>${(t / atoms.pull).toFixed(2)}</b> times the pull's depth`,
    `Heat put in: ${kJmol(atoms.heatAdded / atoms.n).toFixed(2)} kJ/mol per atom`,
    `Touching per atom: ${measures.meanNeighbours().toFixed(1)} (crystal 6, liquid 4 to 5, gas about 0)`,
    `Time: ${(atoms.time * TAU_PS).toFixed(0)} ps`,
  ];
  if (follow) {
    const i = follow.atom;
    const state = ["solid", "liquid", "gas"][measures.state[i]];
    const away = Math.hypot(atoms.x[i] - follow.home.x, atoms.y[i] - follow.home.y) / SPACING;
    lines.push(
      `<span style="color:#f2cc60">Your atom</span>: <b>${state}</b>, touching ${follow.neighbours.length}, ` +
      `${newNeighbours()} new neighbour${newNeighbours() === 1 ? "" : "s"} in the last 10 ps, ` +
      `${away.toFixed(1)} spacings from the cross`,
    );
  }
  readout.innerHTML = lines.join("<br>");
}

// ---------------------------------------------------------------------------
// 5) Controls, and the lab the questions use
// ---------------------------------------------------------------------------

const controls = document.getElementById("controls")!;
const setMode = select(controls, "Heater", [
  { value: "flow", text: "steady heat in or out" },
  { value: "hold", text: "hold a temperature" },
], "flow", (v) => { heater.mode = v; heater.relax = 2; showModeRows(); });
const flowRow = document.createElement("div");
const holdRow = document.createElement("div");
controls.append(flowRow, holdRow);
const setRate = slider(flowRow, {
  label: "Heat flow (left cools, right heats)", min: -3, max: 3, step: 0.25, value: 0,
  format: (v) => (v === 0 ? "off" : v > 0 ? `heating x${v}` : `cooling x${-v}`),
  onInput: (v) => (heater.rate = v),
});
const setHold = slider(holdRow, {
  label: "Hold at", min: 5, max: 150, step: 1, value: heater.holdK,
  format: (v) => `${v} K`,
  onInput: (v) => { heater.holdK = v; heater.relax = 2; },
});
function showModeRows(): void {
  flowRow.hidden = heater.mode !== "flow";
  holdRow.hidden = heater.mode !== "hold";
}
showModeRows();

const startLabel = document.createElement("p");
startLabel.textContent = "Start again as:";
controls.appendChild(startLabel);
buttons(controls, [
  { text: "Crystal", onClick: () => lab.crystal() },
  { text: "Liquid", onClick: () => lab.liquid() },
  { text: "Gas", onClick: () => lab.gas() },
]);
const pauseButton = buttons(controls, [
  { text: "Cool fast", onClick: () => lab.quench() },
  { text: "Pause", onClick: () => setPaused(!paused) },
])[1];
function setPaused(p: boolean): void {
  paused = p;
  pauseButton.textContent = p ? "Play" : "Pause";
}

slider(controls, {
  label: "Speed", min: 5, max: 200, step: 5, value: speed,
  format: (v) => `${v} ps per second`,
  onInput: (v) => (speed = v),
});
const setPull = slider(controls, {
  label: "Pull strength", min: 0.5, max: 2, step: 0.05, value: 1,
  format: (v) => `x${v.toFixed(2)}`,
  onInput: (v) => { atoms.pull = v; atoms.computeForces(); },
});
const gravityBox = document.createElement("div");
controls.appendChild(gravityBox);
function gravityCheckbox(on: boolean): void {
  gravityBox.innerHTML = "";
  checkbox(gravityBox, "Gravity (pulls atoms toward the floor)", on, (v) => { atoms.gravity = v ? GRAVITY : 0; atoms.computeForces(); });
}
gravityCheckbox(true);
select(controls, "Colour atoms by", [
  { value: "state", text: "solid / liquid / gas" },
  { value: "speed", text: "speed (blue slow, red fast)" },
], colorBy, (v) => { colorBy = v; render(); });

/** Start again from `fresh`. With `settle`, run 10 ps first so "how far atoms moved in 10 ps" means something straight away, and the crystal has shared its energy out evenly. */
function restart(fresh: Atoms, settle = false): void {
  const pull = atoms.pull, gravity = atoms.gravity;
  atoms = fresh;
  atoms.pull = pull;
  atoms.gravity = gravity;
  atoms.computeForces();
  measures = new Measures(atoms);
  nextSample = SAMPLE;
  nextPoint = 0;
  carry = tSum = tCount = 0;
  recentT.length = 0;
  heater.recent = 0;
  heatGraph.clear();
  wanderGraph.clear();
  stateGraph.clear();
  setPaused(false);
  if (settle) {
    // Heater off while settling; the graphs and the heat count start after it.
    const saved = { ...heater };
    heater.mode = "flow";
    heater.rate = 0;
    advance(LAG_PS / TAU_PS);
    Object.assign(heater, saved);
    atoms.heatAdded = 0;
    heatGraph.clear();
    wanderGraph.clear();
    stateGraph.clear();
    recentT.length = 0;
    addGraphPoints();
  }
}

function flow(rate: number): void {
  heater.mode = "flow";
  heater.rate = rate;
  setMode("flow");
  setRate(rate);
  showModeRows();
}

function hold(k: number, relax = 2): void {
  heater.mode = "hold";
  heater.holdK = k;
  heater.relax = relax;
  setMode("hold");
  setHold(k);
  showModeRows();
}

const lab: Lab = {
  defaults() { lab.pull(1); lab.gravity(true); },
  crystal() {
    restart(crystal(COLS, ROWS, WIDTH, HEIGHT, fromKelvin(2 * START_K)), true);
    followAtom(middleAtom());
    flow(0);
  },
  liquid() {
    const a = new Atoms(COLS * ROWS, WIDTH, HEIGHT);
    a.x.set(liquidStart.x); a.y.set(liquidStart.y); a.vx.set(liquidStart.vx); a.vy.set(liquidStart.vy);
    restart(a, true);
    followAtom(middleOfLiquid());
    hold(liquidStart.kelvin);
  },
  gas() {
    const a = new Atoms(COLS * ROWS, WIDTH, HEIGHT);
    spreadOut(a, fromKelvin(120));
    restart(a, true);
    followAtom(middleAtom());
    hold(120);
  },
  heat: flow,
  hold: (k) => hold(k),
  quench: () => hold(5, 0.5),
  gravity(on) { atoms.gravity = on ? GRAVITY : 0; atoms.computeForces(); gravityCheckbox(on); },
  pull(x) { atoms.pull = x; atoms.computeForces(); setPull(x); },
};

questionCards(document.getElementById("questions")!, lab);

// Click an atom to follow it.
view.canvas.addEventListener("click", (e) => {
  const p = view.toWorld(e.offsetX, e.offsetY);
  let best = -1, bestD = 2.5 ** 2;
  for (let i = 0; i < atoms.n; i++) {
    const d = (atoms.x[i] - p.x) ** 2 + (atoms.y[i] - p.y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best >= 0) { followAtom(best); render(); }
});

lab.crystal();
refreshGraphs();
requestAnimationFrame(frame);

// Hooks for scripted screenshots (scripts and tests only).
declare global { interface Window { sim: unknown } }
window.sim = {
  lab,
  get atoms() { return atoms; },
  get measures() { return measures; },
  /** Run `psTotal` picoseconds of physics now, without drawing each step. */
  simulate(psTotal: number) { advance(psTotal / TAU_PS); render(); showReadout(); refreshGraphs(); },
  pause: () => setPaused(true),
  follow: followAtom,
};
