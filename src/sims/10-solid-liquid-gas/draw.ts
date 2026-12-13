// Drawing the atoms on a flat canvas. No physics here: it only reads
// positions (physics.ts) and states (measure.ts).

import type { Atoms } from "./physics";
import { GAS, LIQUID, SOLID, type Measures } from "./measure";

export const COLORS = { [SOLID]: "#58a6ff", [LIQUID]: "#3fb950", [GAS]: "#f0883e" } as Record<number, string>;
export const FOLLOW_COLOR = "#f2cc60";
const STATE_NAMES = ["solid", "liquid", "gas"];

export interface Follow {
  atom: number;
  trail: { x: number; y: number }[];
  home: { x: number; y: number };
  neighbours: number[];
}

export interface DrawOptions {
  colorBy: "state" | "speed";
  follow: Follow | null;
  /** Heat flowing in (+) or out (-), to tint the box edge: -1..1. */
  heater: number;
}

export class View {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private scale = 1; // pixels per sigma
  private left = 0; // pixel position of the box's left edge
  private bottom = 0; // pixel position of the floor

  constructor(
    private container: HTMLElement,
    private worldW: number,
    private worldH: number,
    /** Elements drawn over the canvas (side panels); the box is fitted into the space between them. */
    private overlays: () => (HTMLElement | null)[],
  ) {
    this.canvas = document.createElement("canvas");
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d")!;
    new ResizeObserver(() => this.resize()).observe(container);
    addEventListener("resize", () => this.resize());
    this.resize();
  }

  resize(): void {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const dpr = devicePixelRatio || 1;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Free space: between the left panel and the graphs, if there is room.
    let x0 = 16, x1 = w - 16;
    const [leftPanel, rightPanel] = this.overlays();
    const l = leftPanel?.getBoundingClientRect(), r = rightPanel?.getBoundingClientRect();
    if (l && r && r.left - l.right > 320) {
      x0 = l.right + 16;
      x1 = r.left - 16;
    }
    const y0 = 20, y1 = h - 70; // room under the box for the state bar
    this.scale = Math.min((x1 - x0) / this.worldW, (y1 - y0) / this.worldH);
    this.left = (x0 + x1) / 2 - (this.worldW * this.scale) / 2;
    this.bottom = (y0 + y1) / 2 + (this.worldH * this.scale) / 2;
  }

  /** Box coordinates (sigma, y up) to pixels. */
  px(x: number): number { return this.left + x * this.scale; }
  py(y: number): number { return this.bottom - y * this.scale; }

  /** Pixels to box coordinates. */
  toWorld(px: number, py: number): { x: number; y: number } {
    return { x: (px - this.left) / this.scale, y: (this.bottom - py) / this.scale };
  }

  draw(atoms: Atoms, m: Measures, o: DrawOptions): void {
    const { ctx, scale } = this;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    ctx.clearRect(0, 0, w, h);

    // The box. Its edge glows red while heat flows in, blue while it flows out.
    const bw = this.worldW * scale, bh = this.worldH * scale;
    ctx.fillStyle = "#11161d";
    ctx.fillRect(this.left, this.bottom - bh, bw, bh);
    const glow = Math.min(1, Math.abs(o.heater));
    ctx.lineWidth = 2;
    ctx.strokeStyle = glow < 0.05 ? "#30363d" : o.heater > 0 ? `rgba(248, 81, 73, ${0.35 + 0.65 * glow})` : `rgba(88, 166, 255, ${0.35 + 0.65 * glow})`;
    ctx.strokeRect(this.left, this.bottom - bh, bw, bh);
    ctx.fillStyle = "#484f58";
    ctx.fillRect(this.left, this.bottom, bw, 4); // the floor

    // Trail of the followed atom: older parts fainter.
    const f = o.follow;
    if (f && f.trail.length > 1) {
      ctx.lineWidth = Math.max(1.5, scale * 0.12);
      ctx.lineCap = ctx.lineJoin = "round";
      const t = f.trail;
      const chunk = 8;
      for (let s = 0; s < t.length - 1; s += chunk) {
        ctx.strokeStyle = `rgba(242, 204, 96, ${0.1 + 0.8 * (s / t.length)})`;
        ctx.beginPath();
        ctx.moveTo(this.px(t[s].x), this.py(t[s].y));
        for (let k = s + 1; k <= Math.min(s + chunk, t.length - 1); k++) ctx.lineTo(this.px(t[k].x), this.py(t[k].y));
        ctx.stroke();
      }
      // Where it was when you started following it: a small cross.
      const hx = this.px(f.home.x), hy = this.py(f.home.y), c = Math.max(3, scale * 0.3);
      ctx.strokeStyle = "rgba(242, 204, 96, 0.9)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(hx - c, hy - c); ctx.lineTo(hx + c, hy + c);
      ctx.moveTo(hx - c, hy + c); ctx.lineTo(hx + c, hy - c);
      ctx.stroke();
    }

    // Atoms, one path per colour (fast). Drawn one atom across (sigma); they touch at about 1.1.
    const r = Math.max(1.5, scale * 0.5);
    const groups = new Map<string, number[]>();
    const tAvg = Math.max(1e-6, atoms.temperature());
    for (let i = 0; i < atoms.n; i++) {
      const color = o.colorBy === "state" ? COLORS[m.state[i]] : speedColor((atoms.vx[i] ** 2 + atoms.vy[i] ** 2) / (2 * tAvg));
      let g = groups.get(color);
      if (!g) groups.set(color, (g = []));
      g.push(i);
    }
    for (const [color, list] of groups) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const i of list) {
        const x = this.px(atoms.x[i]), y = this.py(atoms.y[i]);
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, 2 * Math.PI);
      }
      ctx.fill();
    }

    // The followed atom and the atoms touching it.
    if (f) {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1.2, scale * 0.12);
      ctx.beginPath();
      for (const j of f.neighbours) {
        const x = this.px(atoms.x[j]), y = this.py(atoms.y[j]);
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, 2 * Math.PI);
      }
      ctx.stroke();
      const x = this.px(atoms.x[f.atom]), y = this.py(atoms.y[f.atom]);
      ctx.fillStyle = FOLLOW_COLOR;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.25, 0, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = "#0e1117";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    this.drawStateBar(m, bw);
  }

  /** Under the box: a bar split into how many atoms are solid, liquid and gas. */
  private drawStateBar(m: Measures, bw: number): void {
    const { ctx } = this;
    const counts = m.counts();
    const y = this.bottom + 18, hgt = 14;
    let x = this.left;
    for (const s of [SOLID, LIQUID, GAS]) {
      const width = (counts[s] / m.n) * bw;
      ctx.fillStyle = COLORS[s];
      ctx.fillRect(x, y, width, hgt);
      x += width;
    }
    ctx.font = "13px system-ui, -apple-system, sans-serif";
    ctx.textBaseline = "top";
    let tx = this.left;
    for (const s of [SOLID, LIQUID, GAS]) {
      const label = `${STATE_NAMES[s]} ${counts[s]}`;
      ctx.fillStyle = COLORS[s];
      ctx.fillRect(tx, y + hgt + 9, 10, 10);
      ctx.fillStyle = "#c9d1d9";
      ctx.fillText(label, tx + 15, y + hgt + 7);
      tx += ctx.measureText(label).width + 36;
    }
  }
}

/** Colour for how fast an atom moves compared with the average: blue (slow) to white to red (fast). */
function speedColor(ratio: number): string {
  // ratio = this atom's kinetic energy / the average; bucket it so atoms share a few colours.
  const t = Math.min(1, Math.round(Math.min(ratio, 3) * 4) / 12);
  const lerp = (a: number, b: number, u: number) => Math.round(a + (b - a) * u);
  if (t < 0.33) {
    const u = t / 0.33;
    return `rgb(${lerp(56, 200, u)}, ${lerp(110, 210, u)}, ${lerp(220, 230, u)})`;
  }
  const u = (t - 0.33) / 0.67;
  return `rgb(${lerp(200, 248, u)}, ${lerp(210, 81, u)}, ${lerp(230, 73, u)})`;
}
