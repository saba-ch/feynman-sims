import type { Body } from "./body";
import type { Molecule, MolecularSystem } from "./molecules";
import { forEachClosePairIn } from "./neighbours";

/**
 * Which water molecules are in the water, and which are out in the air?
 *
 * Two water molecules "touch" when their oxygens are closer than 0.35 nm:
 * that's the distance of the first neighbours in liquid water (where
 * hydrogen bonds form). Molecules that touch, and molecules that touch
 * those, and so on, form a cluster. The biggest cluster is the body of water.
 *
 * A molecule counts as having LEFT the water (evaporated) once it's out of
 * that cluster and more than 0.6 nm from every molecule in it, so a molecule
 * that only bobs at the surface doesn't count. It has COME BACK once it
 * touches the cluster again. The two distances being different (0.35 to
 * rejoin, 0.6 to leave) stops a molecule hovering near the edge from being
 * counted as leaving and returning over and over.
 */
export class EvaporationCounter {
  /** How many times a molecule has left the water so far. */
  left = 0;
  /** How many times a molecule has come back. */
  returned = 0;
  /** Molecules (by id) currently counted as out in the air. */
  private inAir = new Set<number>();
  private seen = new Set<number>();

  static TOUCH = 0.35;
  static AWAY = 0.6;

  constructor(private sys: MolecularSystem) {}

  /** Call every so often (not every step: it's slowish). Returns the molecules in the water. */
  update(): { inWater: Molecule[]; inAir: Molecule[]; surface: number } {
    const water = this.sys.molecules.filter((m) => m.recipe.name === "H2O");
    const oxygens: Body[] = water.map((m) => this.sys.bodies[m.first]); // a water molecule's first atom is its O
    const n = oxygens.length;

    // 1) Clusters of touching molecules (union-find: each molecule points to
    //    a "parent" until we reach the cluster's root).
    const parent = Int32Array.from({ length: n }, (_, i) => i);
    const root = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
    const size = this.sys.size;
    const wraps: [boolean, boolean, boolean] = [this.sys.periodicSides, false, this.sys.periodicSides];
    forEachClosePairIn(oxygens, EvaporationCounter.TOUCH, [0, 0, 0], size, (i, j) => {
      parent[root(i)] = root(j);
    }, wraps);
    const count = new Map<number, number>();
    for (let i = 0; i < n; i++) count.set(root(i), (count.get(root(i)) ?? 0) + 1);
    let biggest = -1, most = 0;
    for (const [r, c] of count) if (c > most) [biggest, most] = [r, c];
    const inCluster = (i: number) => root(i) === biggest;

    // 2) Which molecules outside the cluster are still close to it.
    const near = new Uint8Array(n);
    forEachClosePairIn(oxygens, EvaporationCounter.AWAY, [0, 0, 0], size, (i, j) => {
      if (inCluster(i) && !inCluster(j)) near[j] = 1;
      if (inCluster(j) && !inCluster(i)) near[i] = 1;
    }, wraps);

    // 3) Update each molecule's state and count the changes.
    const inWater: Molecule[] = [], inAir: Molecule[] = [];
    const heights: number[] = [];
    water.forEach((m, i) => {
      const wasInAir = this.inAir.has(m.id);
      if (!this.seen.has(m.id)) {
        this.seen.add(m.id);
        if (!inCluster(i) && !near[i]) this.inAir.add(m.id);
      } else if (!wasInAir && !inCluster(i) && !near[i]) {
        this.inAir.add(m.id);
        this.left++;
      } else if (wasInAir && inCluster(i)) {
        this.inAir.delete(m.id);
        this.returned++;
      }
      if (this.inAir.has(m.id)) inAir.push(m);
      else {
        inWater.push(m);
        if (inCluster(i)) heights.push(oxygens[i].position.y);
      }
    });
    // The water's surface: the height below which 95% of the water's molecules sit.
    heights.sort((a, b) => a - b);
    const surface = heights.length ? heights[Math.floor(0.95 * (heights.length - 1))] : 0;
    return { inWater, inAir, surface };
  }

  /** Forget molecules that were taken out of the box. */
  forget(ids: Iterable<number>): void {
    for (const id of ids) {
      this.inAir.delete(id);
      this.seen.delete(id);
    }
  }
}
