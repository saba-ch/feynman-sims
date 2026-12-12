// Carbon burning in oxygen (Feynman Vol. I, ch. 1, section 1-4, figure 1-8).
//
// A lump of coal is carbon atoms in layers (graphite). Oxygen molecules
// bounce off it, unless one hits hard enough: then it breaks apart and each
// of its two oxygen atoms snaps onto a carbon atom, and two carbon monoxide
// molecules (CO) fly off. Making those two bonds releases energy, so they fly
// off fast: that is the heat of a fire.
//
// How atoms snap together is quantum mechanics, which this engine doesn't
// do. So the reaction here is a rule, with the real energy it releases:
//   * an O2 molecule arriving at the coal's surface reacts only if its speed
//     toward the surface carries more energy than a "barrier" (the hill
//     it has to climb before the bonds can rearrange);
//   * O2 + 2 C (from the surface) -> 2 CO, releasing 221 kJ per mole of O2
//     (the real value for carbon burning to carbon monoxide), which is given
//     to the two CO molecules as speed.
// Momentum isn't kept exactly (the coal takes up the difference), energy is.

import { COAL, CO, type Molecule, type MolecularSystem, type Rotation } from "./molecules";
import { Random } from "./random";
import { Vec3 } from "./vec3";

/** Graphite: carbon atoms 0.142 nm apart in flat six-sided rings; layers 0.335 nm apart. */
export const GRAPHITE_A = 0.246; // repeat along x (nm)
export const GRAPHITE_LAYER = 0.335;

/** The size of nx by nz of graphite's rectangular repeat (a by sqrt(3) a), for choosing a box. */
export function coalSize(nx: number, nz: number): [number, number] {
  return [nx * GRAPHITE_A, nz * Math.sqrt(3) * GRAPHITE_A];
}

/**
 * Adds `layers` sheets of graphite, nx by nz repeats each (4 atoms per
 * repeat), the bottom sheet at height y0, stacked the way graphite stacks
 * (every other sheet shifted). Returns the height of the top sheet.
 */
export function addCoal(sys: MolecularSystem, nx: number, nz: number, layers: number, y0: number): number {
  const a = GRAPHITE_A, b = Math.sqrt(3) * a, d = a / Math.sqrt(3); // d: C-C bond, 0.142 nm
  // One rectangular repeat holds 4 atoms of the honeycomb.
  const cell: [number, number][] = [[0, 0], [a / 2, d / 2], [a / 2, b / 2], [0, b / 2 + d / 2]];
  for (let l = 0; l < layers; l++)
    for (let i = 0; i < nx; i++)
      for (let k = 0; k < nz; k++)
        for (const [x, z] of cell)
          sys.add(COAL, new Vec3(i * a + x + 0.05, y0 + l * GRAPHITE_LAYER, k * b + z + (l % 2) * d + 0.05));
  return y0 + (layers - 1) * GRAPHITE_LAYER;
}

/** Turns a two-atom molecule from lying along x to standing along y (its first atom at the bottom). */
const UPRIGHT: Rotation = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];

export interface BurnSettings {
  /** kJ/mol: how much energy (from its speed toward the surface) an O2 needs to react. */
  barrier: number;
  /** kJ/mol released per reaction (per O2 used). */
  heat: number;
}

/**
 * Watches oxygen molecules arriving at the coal and makes them react when
 * they hit hard enough. Call `check()` every few steps.
 */
export class Burner {
  reactions = 0;
  /** O2 molecules that reached the surface but bounced off (too slow). */
  bounces = 0;
  private near = new Set<number>(); // ids of O2 molecules now close to the surface
  private random = new Random(7);

  constructor(public sys: MolecularSystem, public settings: BurnSettings) {}

  /** Carbon atoms with nothing above them: the ones an O2 can reach. */
  private surface(): { m: Molecule; p: Vec3 }[] {
    const sys = this.sys;
    const coal = sys.molecules.filter((m) => m.recipe === COAL).map((m) => ({ m, p: sys.bodies[m.first].position }));
    return coal.filter((c) => !coal.some((o) => o.p.y > c.p.y + 0.1 && this.lateral2(o.p, c.p) < 0.2 * 0.2));
  }

  private lateral2(a: Vec3, b: Vec3): number {
    const [Lx, , Lz] = this.sys.size;
    let dx = a.x - b.x, dz = a.z - b.z;
    if (this.sys.periodicSides) { dx -= Lx * Math.round(dx / Lx); dz -= Lz * Math.round(dz / Lz); }
    return dx * dx + dz * dz;
  }

  /** Looks at every O2 near the coal; returns how many reacted just now. */
  check(): number {
    const sys = this.sys;
    const coal = sys.molecules.filter((m) => m.recipe === COAL);
    if (!coal.length) return 0;
    let top = -Infinity;
    for (const m of coal) top = Math.max(top, sys.bodies[m.first].position.y);
    const surface = this.surface();
    const used = new Set<Molecule>();
    const born: { at: Vec3; v: Vec3 }[] = [];
    const stillNear = new Set<number>();
    for (const m of sys.molecules) {
      if (m.recipe.name !== "O2") continue;
      const c = sys.centerOf(m);
      // "Arriving": its centre is within 0.45 nm above the highest local
      // carbon, which is about where the push of the carbon atoms starts.
      const below = surface.filter((s) => this.lateral2(s.p, c) < 0.35 * 0.35);
      const localTop = below.length ? Math.max(...below.map((s) => s.p.y)) : top;
      if (c.y > localTop + 0.45) continue;
      stillNear.add(m.id);
      if (this.near.has(m.id)) continue; // only judge each arrival once
      const [A, B] = sys.atomsOf(m);
      const mass = A.mass + B.mass;
      const vy = (A.mass * A.velocity.y + B.mass * B.velocity.y) / mass;
      const hit = vy < 0 ? 0.5 * mass * vy * vy : 0; // kJ/mol (amu x (nm/ps)^2)
      // The two closest free surface carbons under it.
      const free = below.filter((s) => !used.has(s.m)).sort((s, t) => this.lateral2(s.p, c) - this.lateral2(t.p, c));
      if (hit < this.settings.barrier || free.length < 2) { this.bounces++; continue; }
      // React. Energy the products get: the O2's own kinetic energy plus the heat released.
      let ke = 0;
      for (const atom of [A, B]) ke += 0.5 * atom.mass * atom.velocity.lengthSq();
      const share = (ke + this.settings.heat) / 2; // per CO
      const speed = Math.sqrt((2 * share) / (12.011 + 15.999));
      // Where the two CO molecules start: standing up (carbon down) 0.4 nm
      // above the two carbons' middle, 0.44 nm apart, so they don't overlap
      // the coal, each other, or (we check) anything else.
      const [s1, s2] = free;
      const mid = new Vec3((s1.p.x + s2.p.x) / 2, Math.max(s1.p.y, s2.p.y) + 0.4, (s1.p.z + s2.p.z) / 2);
      let ax = s2.p.x - s1.p.x, az = s2.p.z - s1.p.z;
      const len = Math.hypot(ax, az) || 1;
      ax /= len; az /= len;
      const spots = [new Vec3(mid.x - 0.22 * ax, mid.y, mid.z - 0.22 * az), new Vec3(mid.x + 0.22 * ax, mid.y, mid.z + 0.22 * az)];
      const crowded = spots.some((p) => sys.bodies.some((b, i) => !(i >= m.first && i < m.first + 2) && this.lateral2(b.position, p) + (b.position.y - p.y) ** 2 < 0.28 * 0.28));
      if (crowded) { this.bounces++; continue; }
      used.add(m);
      for (const [n, s] of [s1, s2].entries()) {
        used.add(s.m);
        // Fly off upward in a random direction.
        let dir: Vec3;
        do dir = new Vec3(this.random.gaussian(), Math.abs(this.random.gaussian()) + 0.5, this.random.gaussian()); while (dir.lengthSq() < 1e-6);
        born.push({ at: spots[n], v: dir.normalize().scale(speed) });
      }
      this.reactions++;
    }
    this.near = stillNear;
    if (!used.size) return 0;
    sys.remove(used);
    for (const { at, v } of born) {
      const co = sys.add(CO, at, UPRIGHT);
      for (const atom of sys.atomsOf(co)) atom.velocity.copy(v);
    }
    return born.length / 2;
  }
}

