/**
 * Records numbers over time (pressure, energy, anything) so they can be
 * plotted. Keeps at most `capacity` samples and drops the oldest.
 *
 * Plain data, no drawing: render/graph.ts turns a probe into a chart.
 */
export class Probe {
  /** columns[0] is time, the rest are one array per named series (null = no value, a gap in the line). */
  readonly columns: (number | null)[][];

  constructor(
    public readonly names: string[],
    public readonly capacity = 2000,
  ) {
    this.columns = [[], ...names.map(() => [])];
  }

  push(t: number, ...values: (number | null)[]): void {
    this.columns[0].push(t);
    values.forEach((v, i) => this.columns[i + 1].push(v));
    if (this.columns[0].length > this.capacity) {
      for (const c of this.columns) c.shift();
    }
  }

  clear(): void {
    for (const c of this.columns) c.length = 0;
  }

  get length(): number {
    return this.columns[0].length;
  }
}
