import { createBody, type Body } from "./body";
import type { AccelerationFn } from "./integrator";
import type { Random } from "./random";
import { removeBondVelocities, type Constraint } from "./rattle";
import { Vec3 } from "./vec3";

/*
 * Real molecules in real units (the units chemists' simulation programs use):
 *   length: nanometres (nm, a billionth of a metre; a water molecule is about 0.3 nm wide)
 *   time: picoseconds (ps, a trillionth of a second)
 *   mass: atomic mass units (a hydrogen atom is about 1)
 *   energy: kilojoules per mole (kJ/mol)
 *   temperature: kelvin (K)
 * In these units, force / mass comes out directly in nm/ps², so no
 * conversion factors are needed in the physics.
 */

/** Boltzmann's constant: each way an atom can move carries (1/2) kB T of energy on average. */
export const K_B = 0.0083144626; // kJ/mol per K
/** Coulomb's constant: energy of two charges of size e at 1 nm is 138.9 kJ/mol. */
export const COULOMB = 138.935458; // kJ/mol · nm / e²

/**
 * Each kind of atom: its mass, its electric charge (as a fraction of an
 * electron's), and its Lennard-Jones size and stickiness (the same
 * push-pull force as sim 02, see lennardJones.ts).
 *
 * Water uses the SPC/E model, a standard simplified water: the oxygen
 * carries a bit of negative charge, each hydrogen a bit of positive, and
 * the attraction between one molecule's hydrogens and another's oxygen is
 * what holds liquid water together (what chemists call hydrogen bonds).
 * Hydrogens have no size of their own here; they hide inside the oxygen's.
 * Air molecules (N2, O2) are two uncharged balls each, fitted to the real
 * gases' behaviour.
 */
export interface AtomKind {
  name: string;
  mass: number;
  charge: number;
  sigma: number;
  epsilon: number;
  /**
   * Atoms of a fixed kind don't move: they are a solid held in place (like
   * the carbon of a lump of coal). They push and pull on everything else, but
   * not on each other, which saves a lot of work.
   */
  fixed?: boolean;
}

export const KIND = { waterO: 0, waterH: 1, nitrogen: 2, oxygen: 3, sodium: 4, chloride: 5, coal: 6, carbonInCO: 7,
  ch3: 8, ch2: 9, ch: 10, cBare: 11, chDouble: 12, cDouble: 13, cKetone: 14, oKetone: 15 } as const;

export const ATOM_KINDS: readonly AtomKind[] = [
  { name: "oxygen (in water)", mass: 15.9994, charge: -0.8476, sigma: 0.3166, epsilon: 0.65 },
  { name: "hydrogen (in water)", mass: 1.008, charge: 0.4238, sigma: 0, epsilon: 0 },
  { name: "nitrogen (in N2)", mass: 14.007, charge: 0, sigma: 0.331, epsilon: 0.31 },
  { name: "oxygen (in O2)", mass: 15.999, charge: 0, sigma: 0.302, epsilon: 0.407 },
  // Salt's two ions, fitted to go with SPC/E water (Joung and Cheatham, 2008):
  // a sodium atom that has given away one electron (charge +1), and a
  // chlorine atom that has taken it (charge -1). Losing an electron makes
  // sodium small; gaining one makes chlorine big.
  { name: "sodium ion (Na+)", mass: 22.99, charge: 1, sigma: 0.2159538, epsilon: 1.475465 },
  { name: "chloride ion (Cl-)", mass: 35.453, charge: -1, sigma: 0.4830453, epsilon: 0.0534924 },
  // Carbon in a solid lump (graphite's usual size and stickiness, Steele 1973), held in place.
  { name: "carbon (in coal)", mass: 12.011, charge: 0, sigma: 0.34, epsilon: 0.233, fixed: true },
  // Carbon monoxide is two uncharged balls like N2 and O2; its oxygen is the same as O2's.
  { name: "carbon (in CO)", mass: 12.011, charge: 0, sigma: 0.33, epsilon: 0.33 },
  // Big carbon molecules (like the smell of violets, violets.ts) use the
  // "united atom" trick: each carbon and the hydrogens stuck to it count as
  // one ball, a little bigger and heavier than the carbon alone. Sizes and
  // stickiness are the TraPPE values (Martin and Siepmann 1998 to 2004),
  // fitted so liquids made of them boil at the right temperature.
  { name: "CH3 group", mass: 15.035, charge: 0, sigma: 0.375, epsilon: 0.8148 },
  { name: "CH2 group", mass: 14.027, charge: 0, sigma: 0.395, epsilon: 0.3825 },
  { name: "CH group", mass: 13.019, charge: 0, sigma: 0.468, epsilon: 0.0831 },
  { name: "carbon with no hydrogen", mass: 12.011, charge: 0, sigma: 0.64, epsilon: 0.0042 },
  { name: "=CH group (double bond)", mass: 13.019, charge: 0, sigma: 0.373, epsilon: 0.3908 },
  { name: "=C (double bond, no hydrogen)", mass: 12.011, charge: 0, sigma: 0.385, epsilon: 0.1663 },
  // In C=O the oxygen pulls the shared electrons toward itself, so it ends up a bit - and the carbon a bit +.
  { name: "carbon (of C=O)", mass: 12.011, charge: 0.424, sigma: 0.382, epsilon: 0.3326 },
  { name: "oxygen (of C=O)", mass: 15.999, charge: -0.424, sigma: 0.305, epsilon: 0.6568 },
];

/** A molecule's recipe: its atoms in place around (0, 0, 0), and which pairs are bonded. */
export interface Recipe {
  name: string;
  atoms: { kind: number; at: [number, number, number] }[];
  /** Pairs of atom numbers (within this molecule) held at a fixed distance. */
  bonds: [number, number][];
  /**
   * True for a molecule held completely rigid by more rods than it strictly
   * needs (see violets.ts). Then it can move 6 ways (3 along, 3 turning),
   * whatever the number of rods.
   */
  rigid?: boolean;
}

const HOH = (109.47 * Math.PI) / 180; // the angle between the two O-H bonds in SPC/E
const OH = 0.1; // O-H bond length, nm

export const WATER: Recipe = {
  name: "H2O",
  atoms: [
    { kind: KIND.waterO, at: [0, 0, 0] },
    { kind: KIND.waterH, at: [OH * Math.sin(HOH / 2), OH * Math.cos(HOH / 2), 0] },
    { kind: KIND.waterH, at: [-OH * Math.sin(HOH / 2), OH * Math.cos(HOH / 2), 0] },
  ],
  // Fixing all three distances (O-H, O-H and H-H) fixes the angle too: a rigid triangle.
  bonds: [[0, 1], [0, 2], [1, 2]],
};

export const N2: Recipe = {
  name: "N2",
  atoms: [{ kind: KIND.nitrogen, at: [-0.055, 0, 0] }, { kind: KIND.nitrogen, at: [0.055, 0, 0] }],
  bonds: [[0, 1]],
};

export const O2: Recipe = {
  name: "O2",
  atoms: [{ kind: KIND.oxygen, at: [-0.0605, 0, 0] }, { kind: KIND.oxygen, at: [0.0605, 0, 0] }],
  bonds: [[0, 1]],
};

/** Carbon monoxide: a carbon and an oxygen 0.113 nm apart. */
export const CO: Recipe = {
  name: "CO",
  atoms: [{ kind: KIND.carbonInCO, at: [-0.0645, 0, 0] }, { kind: KIND.oxygen, at: [0.0483, 0, 0] }],
  bonds: [[0, 1]],
};

/** One carbon atom of a solid, held in place. */
export const COAL: Recipe = { name: "C", atoms: [{ kind: KIND.coal, at: [0, 0, 0] }], bonds: [] };

/** Single ions: one atom each, nothing to hold rigid. */
export const NA: Recipe = { name: "Na+", atoms: [{ kind: KIND.sodium, at: [0, 0, 0] }], bonds: [] };
export const CL: Recipe = { name: "Cl-", atoms: [{ kind: KIND.chloride, at: [0, 0, 0] }], bonds: [] };

const RECIPES: Record<string, Recipe> = { H2O: WATER, N2, O2, "Na+": NA, "Cl-": CL, CO, C: COAL };

/** Lets other files add recipes (like violets.ts), so snapshots can name them. */
export function registerRecipe(recipe: Recipe): void {
  RECIPES[recipe.name] = recipe;
}

/**
 * A saved moment of a MolecularSystem: the box, and for each molecule its
 * recipe's name and each atom's [x, y, z, vx, vy, vz]. Small enough to ship
 * with a page as JSON, so the page can start from water that has already
 * settled instead of making you wait for it.
 */
export interface Snapshot {
  size: [number, number, number];
  cutoff: number;
  periodicSides: boolean;
  glassStickiness: number;
  molecules: [string, number[][]][];
}

export interface Molecule {
  /** A number that stays with the molecule for its whole life, for keeping track of it. */
  id: number;
  recipe: Recipe;
  /** Index of its first atom in `bodies`; its atoms are stored next to each other. */
  first: number;
}

/** Ways a molecule can move: 3 per atom, minus 1 per rigid bond (water 6, N2 and O2 5). */
export function freedoms(recipe: Recipe): number {
  if (recipe.rigid) return 6;
  return 3 * recipe.atoms.length - recipe.bonds.length;
}

/**
 * A box of molecules: the atoms (as bodies for the engine), which molecule
 * each atom belongs to, the rigid bonds, and the forces between them.
 * The box runs from (0, 0, 0) to `size`, with y pointing up.
 */
export class MolecularSystem {
  bodies: Body[] = [];
  molecules: Molecule[] = [];
  constraints: Constraint[] = [];
  /** molOf[atom] = which molecule the atom is in. Atoms in the same molecule don't push or pull each other. */
  molOf = new Int32Array(0);
  /** Atoms of fixed kinds (see AtomKind.fixed). */
  fixed: number[] = [];

  private nextId = 0;

  /**
   * How hard the glass (the floor, and the side walls if there are any) pulls
   * on water, in kJ/mol; 0 for none. Glass attracts water, which is why water
   * wets a glass.
   */
  glassStickiness = 4;

  /**
   * When true there are no side walls: the box's sides wrap around, so a
   * molecule that leaves through the right side comes back in through the left,
   * and molecules near the right edge feel the ones near the left edge. The box
   * then stands for one small square patch of a big lake or pot, with copies of
   * itself on every side. (Real side walls only 2 nm apart change how the
   * water behaves: it pulls away from them or climbs them.)
   */
  periodicSides = false;

  /**
   * Multiplies every charge's effect: 1 is real water, 0 switches off the
   * electric pull between molecules (and so the hydrogen bonds), leaving only
   * the Lennard-Jones push and pull.
   */
  get chargeScale(): number {
    return this._chargeScale;
  }
  set chargeScale(v: number) {
    this._chargeScale = v;
    this.tables = null; // rebuild the pair tables with the new charges
  }
  private _chargeScale = 1;

  constructor(
    public size: [number, number, number],
    /** Atoms farther apart than this (nm) are ignored. */
    public cutoff = 0.9,
  ) {}

  add(recipe: Recipe, center: Vec3, rotation: Rotation = IDENTITY): Molecule {
    const m: Molecule = { id: this.nextId++, recipe, first: this.bodies.length };
    for (const a of recipe.atoms) {
      const p = rotate(rotation, a.at);
      this.bodies.push(createBody({
        id: String(this.bodies.length),
        kind: a.kind,
        mass: ATOM_KINDS[a.kind].mass,
        position: new Vec3(center.x + p[0], center.y + p[1], center.z + p[2]),
      }));
    }
    this.molecules.push(m);
    this.reindex();
    return m;
  }

  /**
   * Adds a molecule at a random angle, trying a few angles until none of its
   * atoms is closer than `minDistance` to an atom already there. Returns null
   * if no angle fits (the spot is too crowded).
   */
  addRandomlyTurned(recipe: Recipe, center: Vec3, random: Random, minDistance = 0.24): Molecule | null {
    for (let attempt = 0; attempt < 50; attempt++) {
      const q = randomRotation(random);
      const fits = recipe.atoms.every((a) => {
        const p = rotate(q, a.at);
        const x = center.x + p[0], y = center.y + p[1], z = center.z + p[2];
        const [Lx, , Lz] = this.size;
        return this.bodies.every((b) => {
          let dx = b.position.x - x, dz = b.position.z - z;
          // With wrapping sides, an atom just past the right edge is right next to one at the left edge.
          if (this.periodicSides) { dx -= Lx * Math.round(dx / Lx); dz -= Lz * Math.round(dz / Lz); }
          return dx * dx + (b.position.y - y) ** 2 + dz * dz >= minDistance ** 2;
        });
      });
      if (fits) return this.add(recipe, center, q);
    }
    return null;
  }

  /** Takes molecules out of the box (e.g. vapour blown away). */
  remove(toRemove: ReadonlySet<Molecule>): void {
    if (toRemove.size === 0) return;
    const bodies: Body[] = [];
    const molecules: Molecule[] = [];
    for (const m of this.molecules) {
      if (toRemove.has(m)) continue;
      const first = bodies.length;
      for (let k = 0; k < m.recipe.atoms.length; k++) bodies.push(this.bodies[m.first + k]);
      m.first = first;
      molecules.push(m);
    }
    this.bodies = bodies;
    this.molecules = molecules;
    this.reindex();
  }

  /** Saves positions and velocities, rounded to `digits` decimals. */
  snapshot(digits = 5): Snapshot {
    const r = (v: number) => +v.toFixed(digits);
    return {
      size: [...this.size],
      cutoff: this.cutoff,
      periodicSides: this.periodicSides,
      glassStickiness: this.glassStickiness,
      molecules: this.molecules.map((m) => [
        m.recipe.name,
        this.atomsOf(m).map((b) => [b.position.x, b.position.y, b.position.z, b.velocity.x, b.velocity.y, b.velocity.z].map(r)),
      ]),
    };
  }

  /** Builds a system from a snapshot. */
  static fromSnapshot(snap: Snapshot): MolecularSystem {
    const sys = new MolecularSystem([...snap.size], snap.cutoff);
    sys.periodicSides = snap.periodicSides;
    sys.glassStickiness = snap.glassStickiness;
    for (const [name, atoms] of snap.molecules) {
      const recipe = RECIPES[name];
      if (!recipe) throw new Error(`unknown molecule ${name}`);
      const m = sys.add(recipe, new Vec3(0, 0, 0));
      sys.atomsOf(m).forEach((b, k) => {
        const a = atoms[k];
        b.position.set(a[0], a[1], a[2]);
        b.velocity.set(a[3], a[4], a[5]);
      });
    }
    return sys;
  }

  /**
   * Recipes whose molecules don't push or pull each other (they still feel
   * everything else). For a few molecules standing in for a very thin gas of
   * them, which in reality would almost never meet (see sim 09).
   */
  private passThrough: Recipe[] = [];
  letPassThroughEachOther(recipe: Recipe): void {
    if (!this.passThrough.includes(recipe)) this.passThrough.push(recipe);
    this.reindex();
  }

  /** Rebuilds molOf and the bond list after molecules are added or removed. */
  private reindex(): void {
    this.forgetList();
    this.molOf = new Int32Array(this.bodies.length);
    this.constraints = [];
    this.fixed = [];
    this.molecules.forEach((m, mi) => {
      for (let k = 0; k < m.recipe.atoms.length; k++) {
        // All fixed atoms get the same "molecule" number, -1, so (like atoms
        // of one molecule) they skip each other in the force loop.
        // Molecules of a recipe in `passThrough` all share one number too
        // (-2, -3, ...), so they ignore each other.
        const isFixed = ATOM_KINDS[m.recipe.atoms[k].kind].fixed === true;
        const group = this.passThrough.indexOf(m.recipe);
        this.molOf[m.first + k] = isFixed ? -1 : group >= 0 ? -2 - group : mi;
        if (isFixed) this.fixed.push(m.first + k);
      }
      for (const [a, b] of m.recipe.bonds) {
        const pa = m.recipe.atoms[a].at, pb = m.recipe.atoms[b].at;
        this.constraints.push({ a: m.first + a, b: m.first + b, length: Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]) });
      }
    });
  }

  atomsOf(m: Molecule): Body[] {
    return this.bodies.slice(m.first, m.first + m.recipe.atoms.length);
  }

  /** Centre of mass of a molecule. */
  centerOf(m: Molecule): Vec3 {
    const c = Vec3.zero();
    let mass = 0;
    for (const b of this.atomsOf(m)) {
      c.addScaledInPlace(b.position, b.mass);
      mass += b.mass;
    }
    return c.scale(1 / mass);
  }

  /** Gives molecules random motion matching temperature T (kelvin). */
  thermalize(molecules: readonly Molecule[], T: number, random: Random): void {
    for (const m of molecules)
      for (const b of this.atomsOf(m)) {
        const s = Math.sqrt((K_B * T) / b.mass);
        b.velocity.set(s * random.gaussian(), s * random.gaussian(), s * random.gaussian());
      }
    removeBondVelocities(this.bodies, this.constraints);
    this.setTemperature(molecules, T);
  }

  /** Temperature of a group of molecules, from their average jiggling energy. */
  temperature(molecules: readonly Molecule[]): number {
    let ke = 0, dof = 0;
    for (const m of molecules) {
      for (const b of this.atomsOf(m)) ke += 0.5 * b.mass * b.velocity.lengthSq();
      dof += freedoms(m.recipe);
    }
    return dof ? (2 * ke) / (dof * K_B) : 0;
  }

  /** Scales a group's velocities so its temperature becomes T exactly. */
  setTemperature(molecules: readonly Molecule[], T: number): void {
    const now = this.temperature(molecules);
    if (now <= 0) return;
    this.scaleVelocities(molecules, Math.sqrt(T / now));
  }

  /** Multiplies every velocity in the group by `factor` (rigid bonds stay rigid). */
  scaleVelocities(molecules: readonly Molecule[], factor: number): void {
    for (const m of molecules) for (const b of this.atomsOf(m)) b.velocity.set(b.velocity.x * factor, b.velocity.y * factor, b.velocity.z * factor);
  }

  /**
   * With wrapping sides: moves each molecule whose first atom has crossed a
   * side back in through the opposite side. The whole molecule moves together,
   * so its atoms stay next to each other and its bonds stay short. Call after
   * every step.
   */
  wrap(): void {
    if (!this.periodicSides) return;
    const [Lx, , Lz] = this.size;
    for (const m of this.molecules) {
      const p = this.bodies[m.first].position;
      const sx = -Lx * Math.floor(p.x / Lx), sz = -Lz * Math.floor(p.z / Lz);
      if (sx === 0 && sz === 0) continue;
      for (const b of this.atomsOf(m)) b.position.set(b.position.x + sx, b.position.y, b.position.z + sz);
    }
  }

  /** The acceleration of every atom: forces from other molecules plus the walls. */
  forces(): AccelerationFn {
    return () => {
      const f = this.computeForces(true);
      return this.bodies.map((b, i) => new Vec3(f[3 * i] / b.mass, f[3 * i + 1] / b.mass, f[3 * i + 2] / b.mass));
    };
  }

  /** Total potential energy (kJ/mol): pulls between molecules, plus the walls. */
  potentialEnergy(): number {
    return this.computeEnergy();
  }

  kineticEnergy(): number {
    return this.bodies.reduce((s, b) => s + 0.5 * b.mass * b.velocity.lengthSq(), 0);
  }

  // -------------------------------------------------------------------------
  // The force law, pair by pair.
  //
  // Between any two atoms of different molecules closer than the cutoff:
  //   1) Electric force between their charges (Coulomb): like charges push,
  //      unlike pull, strength q1 q2 / r². We subtract a little so the force
  //      reaches exactly zero at the cutoff instead of jumping ("shifted
  //      force"); jumps would add energy from nowhere.
  //   2) The Lennard-Jones push-pull of sim 02, shifted the same way, with
  //      sizes and strengths averaged for unlike pairs.
  // -------------------------------------------------------------------------

  private pairTables() {
    const n = ATOM_KINDS.length, rc = this.cutoff;
    const qq = new Float64Array(n * n), A = new Float64Array(n * n), B = new Float64Array(n * n);
    const fShift = new Float64Array(n * n), eShift = new Float64Array(n * n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const t = i * n + j, ki = ATOM_KINDS[i], kj = ATOM_KINDS[j];
        qq[t] = this._chargeScale * COULOMB * ki.charge * kj.charge;
        const sigma = (ki.sigma + kj.sigma) / 2, eps = Math.sqrt(ki.epsilon * kj.epsilon);
        A[t] = 4 * eps * sigma ** 12;
        B[t] = 4 * eps * sigma ** 6;
        // Force and energy of the plain LJ formula at the cutoff, to subtract.
        fShift[t] = (12 * A[t]) / rc ** 13 - (6 * B[t]) / rc ** 7;
        eShift[t] = A[t] / rc ** 12 - B[t] / rc ** 6;
      }
    return { n, qq, A, B, fShift, eShift };
  }

  private tables: ReturnType<MolecularSystem["pairTables"]> | null = null;

  private computeForces(withWalls: boolean): Float64Array {
    const f = new Float64Array(3 * this.bodies.length);
    this.pairLoop(f);
    if (withWalls) this.wallForces(f);
    for (const i of this.fixed) f[3 * i] = f[3 * i + 1] = f[3 * i + 2] = 0; // held in place
    return f;
  }

  // -------------------------------------------------------------------------
  // Who is near whom: a neighbour list.
  //
  // Checking every atom against every atom in the 27 cells around it wastes
  // most of the work: the cells hold about 10 times more atoms than the
  // cutoff sphere does. So every now and then we write down every pair closer
  // than the cutoff plus a "skin" (an extra 0.2 nm), and then for the next
  // steps only look at those pairs. That stays right until some atom has moved
  // more than half the skin since the list was made (two atoms that each moved
  // that far toward each other could have crossed into the cutoff), and then
  // we make a new list. The fastest atoms (spinning hydrogens) move about
  // 0.005 nm per step, so a list lasts 10 to 20 steps.
  // -------------------------------------------------------------------------

  private static SKIN = 0.2;
  private list: Int32Array = new Int32Array(0); // pairs i, j, i, j, ...
  private listLength = 0;
  private listAt: Float64Array | null = null; // positions when the list was made
  /** How many times a new neighbour list was made (for curiosity and tests). */
  listBuilds = 0;

  /** Forget the neighbour list (after atoms are added, removed or moved by hand). */
  private forgetList(): void {
    this.listAt = null;
  }

  private listIsStale(px: Float64Array, py: Float64Array, pz: Float64Array): boolean {
    const at = this.listAt, n = px.length;
    if (!at || at.length !== 3 * n) return true;
    const [Lx, , Lz] = this.size, wraps = this.periodicSides;
    const limit = (MolecularSystem.SKIN / 2) ** 2;
    for (let i = 0; i < n; i++) {
      let dx = px[i] - at[3 * i], dy = py[i] - at[3 * i + 1], dz = pz[i] - at[3 * i + 2];
      if (wraps) { dx -= Lx * Math.round(dx / Lx); dz -= Lz * Math.round(dz / Lz); } // a molecule moved across by wrap() hasn't really moved
      if (dx * dx + dy * dy + dz * dz > limit) return true;
    }
    return false;
  }

  /** Writes down every pair of atoms in different molecules closer than cutoff + skin (same cell-grid idea as neighbours.ts). */
  private buildList(px: Float64Array, py: Float64Array, pz: Float64Array): void {
    const n = px.length, molOf = this.molOf;
    const reach = this.cutoff + MolecularSystem.SKIN, reach2 = reach * reach;
    const [Lx, Ly, Lz] = this.size;
    const wraps = this.periodicSides;
    // Drop atoms into cells at least `reach` wide. A wrapping side needs at least 3 cells across (see neighbours.ts).
    const across = (L: number) => { const c = Math.max(1, Math.floor(L / reach)); return wraps && c < 3 ? 1 : c; };
    const nx = across(Lx), ny = Math.max(1, Math.floor(Ly / reach)), nz = across(Lz);
    const head = new Int32Array(nx * ny * nz).fill(-1), next = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const cx = Math.min(nx - 1, Math.max(0, Math.floor((px[i] / Lx) * nx)));
      const cy = Math.min(ny - 1, Math.max(0, Math.floor((py[i] / Ly) * ny)));
      const cz = Math.min(nz - 1, Math.max(0, Math.floor((pz[i] / Lz) * nz)));
      const c = (cx * ny + cy) * nz + cz;
      next[i] = head[c];
      head[c] = i;
    }
    let list = this.list.length >= 2 * n * 40 ? this.list : new Int32Array(2 * n * 80);
    let m = 0;
    // For each cell, pair it with itself and with the 13 neighbours "after" it,
    // so each pair of cells (and so each pair of atoms) is visited once.
    for (let cx = 0; cx < nx; cx++)
      for (let cy = 0; cy < ny; cy++)
        for (let cz = 0; cz < nz; cz++) {
          const c = (cx * ny + cy) * nz + cz;
          for (let s = 0; s < 14; s++) {
            const ox = STENCIL[3 * s], oy = STENCIL[3 * s + 1], oz = STENCIL[3 * s + 2];
            if (s > 0 && ((nx === 1 && ox !== 0) || (nz === 1 && oz !== 0))) continue; // one cell across: it's its own neighbour
            let x2 = cx + ox, y2 = cy + oy, z2 = cz + oz;
            if (wraps) { x2 = (x2 + nx) % nx; z2 = (z2 + nz) % nz; }
            if (x2 < 0 || x2 >= nx || y2 < 0 || y2 >= ny || z2 < 0 || z2 >= nz) continue;
            const c2 = (x2 * ny + y2) * nz + z2;
            for (let i = head[c]; i !== -1; i = next[i]) {
              const xi = px[i], yi = py[i], zi = pz[i], mi = molOf[i];
              for (let j = s === 0 ? next[i] : head[c2]; j !== -1; j = next[j]) {
                if (molOf[j] === mi) continue; // atoms of one molecule don't act on each other
                let dx = px[j] - xi, dy = py[j] - yi, dz = pz[j] - zi;
                if (wraps) { dx -= Lx * Math.round(dx / Lx); dz -= Lz * Math.round(dz / Lz); } // the short way round
                if (dx * dx + dy * dy + dz * dz >= reach2) continue;
                if (m + 2 > list.length) { const bigger = new Int32Array(list.length * 2); bigger.set(list); list = bigger; }
                list[m++] = i;
                list[m++] = j;
              }
            }
          }
        }
    this.list = list;
    this.listLength = m;
    const at = new Float64Array(3 * n);
    for (let i = 0; i < n; i++) { at[3 * i] = px[i]; at[3 * i + 1] = py[i]; at[3 * i + 2] = pz[i]; }
    this.listAt = at;
    this.listBuilds++;
  }

  /**
   * Goes through every pair of atoms closer than the cutoff (using the
   * neighbour list above; this loop is where nearly all the time goes). Adds
   * each pair's force into `f` and returns the total pair energy.
   */
  private pairLoop(f: Float64Array | null): number {
    const t = (this.tables ??= this.pairTables());
    const bodies = this.bodies, n = bodies.length;
    const rc = this.cutoff, rc2 = rc * rc, invRc = 1 / rc, invRc3 = invRc * invRc * invRc;
    const px = new Float64Array(n), py = new Float64Array(n), pz = new Float64Array(n);
    const fx = new Float64Array(n), fy = new Float64Array(n), fz = new Float64Array(n);
    const row = new Int32Array(n), kind = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const p = bodies[i].position;
      px[i] = p.x; py[i] = p.y; pz[i] = p.z;
      kind[i] = bodies[i].kind;
      row[i] = bodies[i].kind * t.n;
    }
    if (this.listIsStale(px, py, pz)) this.buildList(px, py, pz);
    const [Lx, , Lz] = this.size;
    // The short way round a wrapping side: every pair in the list is closer than
    // half the box, so one shift by the box's width is always enough.
    const hx = this.periodicSides ? Lx / 2 : Infinity, hz = this.periodicSides ? Lz / 2 : Infinity;
    const { qq: QQ, A: AA, B: BB, fShift, eShift } = t;
    const list = this.list, m = this.listLength;
    let energy = 0;
    for (let p = 0; p < m; p += 2) {
      const i = list[p], j = list[p + 1];
      let dx = px[j] - px[i];
      const dy = py[j] - py[i];
      let dz = pz[j] - pz[i];
      if (dx > hx) dx -= Lx; else if (dx < -hx) dx += Lx;
      if (dz > hz) dz -= Lz; else if (dz < -hz) dz += Lz;
      const r2 = dx * dx + dy * dy + dz * dz;
      if (r2 >= rc2) continue;
      const k = row[i] + kind[j];
      const inv2 = 1 / r2, inv = Math.sqrt(inv2);
      let mag = 0; // size of the force, positive = pushing apart
      const qq = QQ[k];
      if (qq !== 0) {
        mag += qq * (inv2 - r2 * inv * invRc3);
        energy += qq * (inv + 0.5 * r2 * invRc3 - 1.5 * invRc);
      }
      const A = AA[k];
      if (A !== 0) {
        const inv6 = inv2 * inv2 * inv2;
        mag += (12 * A * inv6 * inv6 - 6 * BB[k] * inv6) * inv - fShift[k];
        energy += A * inv6 * inv6 - BB[k] * inv6 - eShift[k] + (r2 * inv - rc) * fShift[k];
      }
      const sc = mag * inv;
      const ex = sc * dx, ey = sc * dy, ez = sc * dz;
      fx[i] -= ex; fy[i] -= ey; fz[i] -= ez;
      fx[j] += ex; fy[j] += ey; fz[j] += ez;
    }
    if (f) for (let i = 0; i < n; i++) { f[3 * i] += fx[i]; f[3 * i + 1] += fy[i]; f[3 * i + 2] += fz[i]; }
    return energy;
  }

  // Walls: soft springs that push any atom back if it gets within WALL of a
  // side, plus a gentle pull of the floor on water (glass attracts water,
  // which is why water wets a glass).
  private static WALL = 0.1;
  private static WALL_K = 20000;

  /** How close (nm) an atom's centre gets to a wall before the wall pushes back. */
  static get wallGap(): number {
    return MolecularSystem.WALL;
  }

  /**
   * How hard the gas pushed on the ceiling (the lid, or a piston) during the
   * last force calculation, in kJ/mol/nm: the sum of every atom's push on it.
   * Divide by the ceiling's area for pressure (1 kJ/mol/nm^3 = 16.6 bar).
   */
  ceilingPush = 0;

  /** Same, summed over all the walls (springs only, not the glass pull). */
  wallPush = 0;

  private wallForces(f: Float64Array): void {
    const W = MolecularSystem.WALL, K = MolecularSystem.WALL_K;
    this.ceilingPush = 0;
    this.wallPush = 0;
    this.bodies.forEach((b, i) => {
      const p = [b.position.x, b.position.y, b.position.z];
      for (let ax = 0; ax < 3; ax++) {
        if (this.periodicSides && ax !== 1) continue;
        if (p[ax] < W) {
          const push = K * (W - p[ax]);
          f[3 * i + ax] += push;
          this.wallPush += push;
        } else if (p[ax] > this.size[ax] - W) {
          const push = K * (p[ax] - (this.size[ax] - W));
          f[3 * i + ax] -= push;
          this.wallPush += push;
          if (ax === 1) this.ceilingPush += push; // the atom pushes the ceiling up just as hard
        }
      }
      if (b.kind === KIND.waterO && this.glassStickiness > 0) {
        // Floor, then the four side walls: each face's push along its axis.
        f[3 * i + 1] += glassPull(p[1], this.glassStickiness);
        if (!this.periodicSides) f[3 * i] += glassPull(p[0], this.glassStickiness) - glassPull(this.size[0] - p[0], this.glassStickiness);
        if (!this.periodicSides) f[3 * i + 2] += glassPull(p[2], this.glassStickiness) - glassPull(this.size[2] - p[2], this.glassStickiness);
      }
    });
  }

  private computeEnergy(): number {
    let u = this.pairLoop(null);
    const bodies = this.bodies;
    const W = MolecularSystem.WALL, K = MolecularSystem.WALL_K;
    for (const b of bodies) {
      const p = [b.position.x, b.position.y, b.position.z];
      for (let ax = 0; ax < 3; ax++) {
        if (this.periodicSides && ax !== 1) continue;
        if (p[ax] < W) u += 0.5 * K * (W - p[ax]) ** 2;
        else if (p[ax] > this.size[ax] - W) u += 0.5 * K * (p[ax] - (this.size[ax] - W)) ** 2;
      }
      if (b.kind === KIND.waterO && this.glassStickiness > 0) {
        const e = this.glassStickiness;
        u += glassEnergy(p[1], e);
        if (!this.periodicSides) u += glassEnergy(p[0], e) + glassEnergy(this.size[0] - p[0], e) + glassEnergy(p[2], e) + glassEnergy(this.size[2] - p[2], e);
      }
    }
    return u;
  }
}

/**
 * The pull of a flat glass face on a water oxygen `d` nm away: the "9-3"
 * formula you get by adding up Lennard-Jones pulls from every atom in a solid
 * wall, V = e (2/15 s^9 - s^3) with s = 0.3 / d. Deepest (about -e) at 0.26 nm.
 */
function glassEnergy(d: number, e: number): number {
  const s3 = (0.3 / Math.max(0.05, d)) ** 3;
  return e * ((2 / 15) * s3 * s3 * s3 - s3);
}

/** The push away from the face (positive) or pull toward it (negative): -dV/dd. */
function glassPull(d: number, e: number): number {
  d = Math.max(0.05, d);
  const s3 = (0.3 / d) ** 3;
  return (e * ((18 / 15) * s3 * s3 * s3 - 3 * s3)) / d;
}

/** Cell offsets: the cell itself, then the 13 neighbours that come after it. */
const STENCIL = new Int8Array([
  0, 0, 0,
  1, 0, 0, 1, 1, 0, 1, -1, 0, 0, 1, 0,
  0, 0, 1, 1, 0, 1, -1, 0, 1, 0, 1, 1, 0, -1, 1, 1, 1, 1, -1, 1, 1, 1, -1, 1, -1, -1, 1,
]);

// --- Rotations, for placing molecules at random angles ----------------------

/** A rotation as a unit quaternion [w, x, y, z]. */
export type Rotation = [number, number, number, number];
const IDENTITY: Rotation = [1, 0, 0, 0];

/** A rotation picked evenly from all possible rotations (Shoemake's method). */
export function randomRotation(random: Random): Rotation {
  const u1 = random.next(), u2 = random.next() * 2 * Math.PI, u3 = random.next() * 2 * Math.PI;
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  return [a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3)];
}

export function rotate(q: Rotation, v: readonly [number, number, number]): [number, number, number] {
  const [w, x, y, z] = q;
  // v' = q v q*, written out.
  const ix = w * v[0] + y * v[2] - z * v[1];
  const iy = w * v[1] + z * v[0] - x * v[2];
  const iz = w * v[2] + x * v[1] - y * v[0];
  const iw = -x * v[0] - y * v[1] - z * v[2];
  return [
    ix * w + iw * -x + iy * -z - iz * -y,
    iy * w + iw * -y + iz * -x - ix * -z,
    iz * w + iw * -z + ix * -y - iy * -x,
  ];
}
