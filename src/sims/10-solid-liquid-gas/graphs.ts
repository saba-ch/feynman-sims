// The three live graphs on the right (uPlot). No physics here.

import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { COLORS, FOLLOW_COLOR } from "./draw";
import { GAS, LIQUID, SOLID } from "./measure";

const axis = { stroke: "#9da7b3", grid: { stroke: "#30363d", width: 1 }, ticks: { stroke: "#30363d" }, space: 24 };
const WIDTH = 340, HEIGHT = 150;

/** Keep at most `max` points, dropping every other one when full (keeps the whole history, coarser). */
function thin(cols: number[][], max: number): void {
  if (cols[0].length <= max) return;
  for (const c of cols) {
    const kept = c.filter((_, i) => i % 2 === 0);
    c.length = 0;
    c.push(...kept);
  }
}

/** Temperature against all the heat put in since the reset. Flat stretches = heat going into breaking atoms apart. */
export class HeatGraph {
  private plot: uPlot;
  private data: number[][] = [[], []];

  constructor(parent: HTMLElement) {
    // x can go back and forth (cooling takes heat out), so set its range by hand.
    const range = (vals: number[], pad: number): [number, number] => {
      let lo = Infinity, hi = -Infinity;
      for (const v of vals) { if (v < lo) lo = v; if (v > hi) hi = v; }
      if (!isFinite(lo)) return [0, 1];
      if (hi - lo < pad) hi = lo + pad;
      return [lo, hi + (hi - lo) * 0.05];
    };
    this.plot = new uPlot({
      title: "Temperature vs heat put in",
      width: WIDTH, height: HEIGHT + 20,
      legend: { show: false },
      cursor: { show: false },
      scales: {
        x: { time: false, range: () => range(this.data[0], 0.5) },
        y: { range: () => { const [lo, hi] = range(this.data[1], 20); return [Math.max(0, lo - 5), hi + 5]; } },
      },
      axes: [{ ...axis, label: "heat put in, kJ/mol per atom", labelSize: 18, size: 40 }, { ...axis, label: "K", labelSize: 14, size: 50 }],
      series: [{}, { stroke: "#ff7b72", width: 1.5, points: { show: false } }],
    }, this.data as uPlot.AlignedData, parent);
  }

  push(heat: number, kelvin: number): void {
    this.data[0].push(heat);
    this.data[1].push(kelvin);
    thin(this.data, 1500);
  }

  clear(): void { for (const c of this.data) c.length = 0; }
  refresh(): void { this.plot.setData(this.data as uPlot.AlignedData); }
}

/** A graph against time that shows only the last `window` picoseconds. */
class TimeGraph {
  protected plot: uPlot;
  protected data: (number | null)[][];

  constructor(parent: HTMLElement, opts: uPlot.Options, nSeries: number, private window = 300) {
    this.data = [[], ...Array.from({ length: nSeries }, () => [])];
    this.plot = new uPlot(opts, this.data as uPlot.AlignedData, parent);
  }

  push(t: number, ...values: (number | null)[]): void {
    this.data[0].push(t);
    values.forEach((v, i) => this.data[i + 1].push(v));
    while ((this.data[0][0] as number) < t - this.window) for (const c of this.data) c.shift();
  }

  clear(): void { for (const c of this.data) c.length = 0; }
  refresh(): void { this.plot.setData(this.data as uPlot.AlignedData); }
}

/** How far atoms got in the last 10 ps, on a log scale: rattling (0.1), wandering (1), flying (10). */
export class WanderGraph extends TimeGraph {
  constructor(parent: HTMLElement) {
    super(parent, {
      title: "How far an atom moves from its neighbours in 10 ps",
      width: WIDTH, height: HEIGHT + 20,
      legend: { show: true, live: false },
      cursor: { show: false },
      scales: { x: { time: false }, y: { distr: 3, range: [0.03, 30] } },
      axes: [{ ...axis, label: "time, ps", labelSize: 18, size: 40 }, { ...axis, label: "atom spacings", labelSize: 14, size: 50, values: (_u, v) => v.map((x) => (x == null ? "" : x >= 1 ? String(x) : x.toFixed(x >= 0.1 ? 1 : 2))) }],
      series: [{},
        { label: "average atom", stroke: "#c9d1d9", width: 1.5 },
        { label: "your atom", stroke: FOLLOW_COLOR, width: 1.5 },
        { label: "one spacing", stroke: "#6e7681", width: 1, dash: [4, 4] }],
    }, 3);
  }
}

/** How many atoms are solid, liquid and gas. */
export class StateGraph extends TimeGraph {
  constructor(parent: HTMLElement, atoms: number) {
    super(parent, {
      title: "Atoms in each state",
      width: WIDTH, height: HEIGHT,
      legend: { show: true, live: false },
      cursor: { show: false },
      scales: { x: { time: false }, y: { range: [0, atoms] } },
      axes: [{ ...axis, size: 30 }, { ...axis, size: 50 }],
      series: [{},
        { label: "solid", stroke: COLORS[SOLID], width: 1.5 },
        { label: "liquid", stroke: COLORS[LIQUID], width: 1.5 },
        { label: "gas", stroke: COLORS[GAS], width: 1.5 }],
    }, 3);
  }
}
