// Measuring which atoms are solid, liquid or gas. No drawing here.
//
// Three things tell the states apart, and the page shows all of them:
//  1) Neighbours: how many atoms are touching this one (closer than TOUCH).
//     In the crystal it is 6, in a liquid 4 to 5 and changing, in a gas 0.
//  2) Wandering: how far the atom got in the last LAG_PS picoseconds,
//     compared with the atoms around it. In a solid it only rattles around
//     its spot (about a tenth of a spacing); in a liquid it drifts off by an
//     atom or more; in a gas it flies.
//  3) Pattern: whether its neighbours sit at the six-fold angles of the
//     crystal (0, 60, 120 ... degrees) and stay there over time.

import type { Atoms } from "./physics";
import { TAU_PS } from "./units";

/** Two atoms closer than this (in sigma) count as touching: the gap between the first and second ring of neighbours. */
export const TOUCH = 1.5;
/** "Wandering" looks back this far. */
export const LAG_PS = 10;
/** How often positions are saved for the look-back, in tau. */
export const SAMPLE = 0.2;
const LAG_SAMPLES = Math.round(LAG_PS / TAU_PS / SAMPLE);
const MAX_NEIGHBOURS = 12;

export const SOLID = 0, LIQUID = 1, GAS = 2;
export type State = typeof SOLID | typeof LIQUID | typeof GAS;

export class Measures {
  readonly n: number;
  /** Atoms touching each atom right now: neighbourList[i*12 .. i*12+count-1]. */
  readonly neighbourCount: Int32Array;
  readonly neighbourList: Int32Array;
  /** Neighbour count averaged over the last tau or so (smooths out brief touches). */
  readonly smoothNeighbours: Float64Array;
  /** How far each atom got in the last LAG_PS, compared with the atoms touching it (sigma). */
  readonly wander: Float64Array;
  /** How crystal-like and steady its neighbour pattern is, 0 to 1. */
  readonly pattern: Float64Array;
  readonly state: Uint8Array;
  /** False until LAG_PS has passed since the start (wander is measured over less time until then). */
  warm = false;

  private patternRe: Float64Array;
  private patternIm: Float64Array;
  private history: Float64Array[] = [];

  constructor(atoms: Atoms) {
    const n = (this.n = atoms.n);
    this.neighbourCount = new Int32Array(n);
    this.neighbourList = new Int32Array(n * MAX_NEIGHBOURS);
    this.smoothNeighbours = new Float64Array(n);
    this.wander = new Float64Array(n);
    this.pattern = new Float64Array(n);
    this.state = new Uint8Array(n);
    this.patternRe = new Float64Array(n);
    this.patternIm = new Float64Array(n);
    this.sample(atoms, true);
  }

  /** Forget the past (after a reset or after moving atoms by hand). */
  reset(atoms: Atoms): void {
    this.history = [];
    this.warm = false;
    this.sample(atoms, true);
  }

  /** Call every SAMPLE tau of simulated time. */
  sample(atoms: Atoms, first = false): void {
    const { n } = this;
    const { x, y } = atoms;
    this.findNeighbours(atoms);

    // Remember positions for the look-back.
    const snap = new Float64Array(2 * n);
    for (let i = 0; i < n; i++) { snap[2 * i] = x[i]; snap[2 * i + 1] = y[i]; }
    this.history.push(snap);
    if (this.history.length > LAG_SAMPLES + 1) this.history.shift();
    this.warm = this.history.length > LAG_SAMPLES;
    const old = this.history[0];

    // Smoothing: each sample moves the average a share `a` of the way to the new value.
    const aCount = first ? 1 : SAMPLE / 1; // over about 1 tau
    const aPattern = first ? 1 : SAMPLE / 3; // over about 3 tau
    // How far each atom moved over the look-back...
    const mx = new Float64Array(n), my = new Float64Array(n);
    for (let i = 0; i < n; i++) { mx[i] = x[i] - old[2 * i]; my[i] = y[i] - old[2 * i + 1]; }
    for (let i = 0; i < n; i++) {
      // ...compared with the atoms touching it now. A whole crystal can sway or
      // slide a little without any atom leaving its spot; this ignores that.
      const c = this.neighbourCount[i];
      let ax = 0, ay = 0;
      for (let k = 0; k < c; k++) {
        const j = this.neighbourList[i * MAX_NEIGHBOURS + k];
        ax += mx[j]; ay += my[j];
      }
      if (c > 0) { ax /= c; ay /= c; }
      this.wander[i] = Math.hypot(mx[i] - ax, my[i] - ay);
      this.smoothNeighbours[i] += aCount * (this.neighbourCount[i] - this.smoothNeighbours[i]);

      // Six-fold pattern: add up e^(6 i angle) over the neighbours. If they sit
      // at multiples of 60 degrees these all point the same way and the sum is
      // long; if the angles are random they cancel. Averaging the sum over
      // time also asks "does the pattern stay put?", which a liquid's doesn't.
      let re = 0, im = 0;
      for (let k = 0; k < c; k++) {
        const j = this.neighbourList[i * MAX_NEIGHBOURS + k];
        const angle = Math.atan2(y[j] - y[i], x[j] - x[i]);
        re += Math.cos(6 * angle);
        im += Math.sin(6 * angle);
      }
      if (c > 0) { re /= c; im /= c; }
      this.patternRe[i] += aPattern * (re - this.patternRe[i]);
      this.patternIm[i] += aPattern * (im - this.patternIm[i]);
      this.pattern[i] = Math.hypot(this.patternRe[i], this.patternIm[i]);

      this.state[i] = classify(this.smoothNeighbours[i], this.wander[i], this.pattern[i]);
    }
  }

  /** How many atoms are in each state. */
  counts(): [number, number, number] {
    const c: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < this.n; i++) c[this.state[i]]++;
    return c;
  }

  /** Average neighbours per atom, right now. */
  meanNeighbours(): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.neighbourCount[i];
    return s / this.n;
  }

  /** Average distance an atom got in the last LAG_PS (sigma). */
  meanWander(): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.wander[i];
    return s / this.n;
  }

  neighboursOf(i: number): number[] {
    return Array.from(this.neighbourList.subarray(i * MAX_NEIGHBOURS, i * MAX_NEIGHBOURS + this.neighbourCount[i]));
  }

  private findNeighbours(atoms: Atoms): void {
    const { n } = this;
    const { x, y } = atoms;
    const t2 = TOUCH * TOUCH;
    this.neighbourCount.fill(0);
    // Every pair (a few tens of thousands for 240 atoms): plenty fast, and simple.
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = x[i] - x[j];
        if (dx > TOUCH || dx < -TOUCH) continue;
        const dy = y[i] - y[j];
        if (dx * dx + dy * dy >= t2) continue;
        this.addNeighbour(i, j);
        this.addNeighbour(j, i);
      }
    }
  }

  private addNeighbour(i: number, j: number): void {
    const c = this.neighbourCount[i];
    if (c < MAX_NEIGHBOURS) this.neighbourList[i * MAX_NEIGHBOURS + c] = j;
    this.neighbourCount[i] = Math.min(c + 1, MAX_NEIGHBOURS);
  }
}

/**
 * The rule for naming an atom's state.
 *  - gas: touching fewer than 1.5 atoms on average (free most of the time)
 *  - solid: touching others, stayed within 0.45 of a spacing for LAG_PS, and its neighbours keep the crystal pattern
 *  - liquid: everything else (touching others, but moving on)
 */
export function classify(neighbours: number, wander: number, pattern: number): State {
  if (neighbours < 1.5) return GAS;
  if (wander < 0.45 && pattern > 0.5 && neighbours >= 2.5) return SOLID;
  return LIQUID;
}
