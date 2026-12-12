import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import type { Probe } from "../engine";

export interface GraphSeries {
  label: string;
  color: string;
  dash?: number[];
}

export interface GraphOptions {
  title: string;
  xLabel?: string;
  width?: number;
  height?: number;
  /** Fixed y range; by default the axis fits the data. */
  yRange?: [number, number];
  /** Start the y axis at 0 (for things that can't go negative, like pressure). */
  yFromZero?: boolean;
}

/**
 * A live line chart (uPlot) of a probe's data. Call `refresh()` a few times a
 * second; redrawing every frame is wasted work.
 */
export class Graph {
  private plot: uPlot;

  constructor(
    container: HTMLElement,
    private probe: Probe,
    series: GraphSeries[],
    opts: GraphOptions,
  ) {
    const axis = { stroke: "#9da7b3", grid: { stroke: "#30363d", width: 1 }, ticks: { stroke: "#30363d" } };
    this.plot = new uPlot(
      {
        title: opts.title,
        width: opts.width ?? 340,
        height: opts.height ?? 180,
        legend: { show: true, live: false },
        cursor: { show: false },
        scales: {
          x: { time: false },
          y: opts.yRange
            ? { range: opts.yRange }
            : opts.yFromZero
              ? { range: (_u, _min, max) => [0, max > 0 ? max * 1.25 : 1] }
              : { auto: true },
        },
        axes: [{ ...axis, label: opts.xLabel }, { ...axis, size: 50 }],
        series: [{}, ...series.map((s) => ({ label: s.label, stroke: s.color, width: 1.5, dash: s.dash }))],
      },
      probe.columns as uPlot.AlignedData,
      container,
    );
  }

  refresh(): void {
    this.plot.setData(this.probe.columns.map((c) => c.slice()) as uPlot.AlignedData);
  }

  setYRange(range: [number, number]): void {
    this.plot.setScale("y", { min: range[0], max: range[1] });
  }
}
