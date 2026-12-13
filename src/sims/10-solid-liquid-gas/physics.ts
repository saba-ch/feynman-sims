// The physics of the solid, liquid and gas playground. No drawing here.
//
// Atoms in a flat (2D) box. Every pair of atoms feels the Lennard-Jones force:
// a strong push when they are closer than about one atom across, a gentle
// pull a little farther out, and nothing far away. The atoms move by Newton's
// law (force = mass x acceleration), stepped forward with velocity Verlet.
//
// Units inside this file are "atom units" (reduced units):
//   distance in sigma (one atom across), energy in epsilon (how deep the
//   pull's well is), mass in atom masses, and time in tau = sigma*sqrt(m/epsilon).
// units.ts turns them into nanometres, picoseconds and kelvin for argon.
// Boltzmann's constant is 1 here, so temperature is measured in epsilon too:
// T = 0.5 means the typical jiggle energy kT is half the well depth.

/** Beyond this distance the pull is switched off (in sigma). */
export const CUTOFF = 3;
const CUTOFF2 = CUTOFF * CUTOFF;
// Shift the energy so it is exactly 0 at the cutoff; otherwise an atom
// crossing the cutoff would gain or lose a bit of energy out of nowhere.
const SHIFT = 4 * (1 / CUTOFF ** 12 - 1 / CUTOFF ** 6);

/** Distance at which two atoms sit happiest (bottom of the well): 2^(1/6) sigma. */
export const BOND = 2 ** (1 / 6);

export class Atoms {
  readonly n: number;
  // Positions, velocities and forces, one entry per atom. y points up.
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  private fx: Float64Array;
  private fy: Float64Array;

  /** How strong the pull between atoms is, as a multiple of epsilon. 1 = normal. */
  pull = 1;
  /** Downward pull of gravity (epsilon per sigma, per atom). 0 = off. */
  gravity = 0.02;
  /** How strongly the floor attracts atoms that touch it (epsilon). */
  floorPull = 0.5;

  time = 0;
  /** Potential energy of the last force calculation (pulls + walls + gravity). */
  potential = 0;
  /** All the heat put in (or taken out, negative) since the start, in epsilon. */
  heatAdded = 0;

  // Cells for finding nearby pairs quickly: each cell is at least CUTOFF wide,
  // so an atom only needs to look in its own cell and the 8 around it.
  private cols: number;
  private rows: number;
  private cellW: number;
  private cellH: number;
  private head: Int32Array;
  private next: Int32Array;

  constructor(n: number, readonly width: number, readonly height: number) {
    this.n = n;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.vx = new Float64Array(n);
    this.vy = new Float64Array(n);
    this.fx = new Float64Array(n);
    this.fy = new Float64Array(n);
    this.cols = Math.max(1, Math.floor(width / CUTOFF));
    this.rows = Math.max(1, Math.floor(height / CUTOFF));
    this.cellW = width / this.cols;
    this.cellH = height / this.rows;
    this.head = new Int32Array(this.cols * this.rows);
    this.next = new Int32Array(n);
  }

  /** Recompute every force (and the potential energy). Call after moving atoms by hand. */
  computeForces(): void {
    const { n, x, y, fx, fy } = this;
    fx.fill(0);
    fy.fill(0);
    let u = 0;

    // 1) Atom-atom: Lennard-Jones, U(r) = 4 eps [ (1/r)^12 - (1/r)^6 ].
    //    Its force along the line between them is F = 24 eps [ 2/r^13 - 1/r^7 ]
    //    (positive = push apart). Written with r^2 to avoid square roots.
    this.fillCells();
    const eps = this.pull;
    const { cols, rows, head, next } = this;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        for (let i = head[cy * cols + cx]; i !== -1; i = next[i]) {
          // Look at this cell and four neighbours (right, and the row above),
          // so every pair of cells is visited exactly once.
          for (const [dx, dy] of HALF_NEIGHBOURS) {
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
            const start = dx === 0 && dy === 0 ? next[i] : head[ny * cols + nx];
            for (let j = start; j !== -1; j = next[j]) {
              const rx = x[i] - x[j], ry = y[i] - y[j];
              const r2 = rx * rx + ry * ry;
              if (r2 >= CUTOFF2) continue;
              const inv2 = 1 / r2;
              const inv6 = inv2 * inv2 * inv2;
              u += eps * (4 * (inv6 * inv6 - inv6) - SHIFT);
              // F / r, so multiplying by (rx, ry) gives the force vector.
              const fOverR = eps * 24 * (2 * inv6 * inv6 - inv6) * inv2;
              fx[i] += fOverR * rx; fy[i] += fOverR * ry;
              fx[j] -= fOverR * rx; fy[j] -= fOverR * ry;
            }
          }
        }
      }
    }

    // 2) Walls. The sides and the ceiling only push (like hard glass).
    //    The floor also pulls a little, so a liquid spreads over it.
    for (let i = 0; i < n; i++) {
      u += wallPush(x[i], i, fx, +1);
      u += wallPush(this.width - x[i], i, fx, -1);
      u += wallPush(this.height - y[i], i, fy, -1);
      u += floor(y[i], this.floorPull, i, fy);
      // 3) Gravity: U = m g h.
      fy[i] -= this.gravity;
      u += this.gravity * y[i];
    }
    this.potential = u;
  }

  /** Move every atom forward by dt (velocity Verlet: half kick, drift, new forces, half kick). */
  step(dt: number): void {
    const { n, x, y, vx, vy, fx, fy } = this;
    const h = 0.5 * dt;
    for (let i = 0; i < n; i++) {
      vx[i] += h * fx[i];
      vy[i] += h * fy[i];
      x[i] += dt * vx[i];
      y[i] += dt * vy[i];
    }
    this.computeForces();
    for (let i = 0; i < n; i++) {
      vx[i] += h * fx[i];
      vy[i] += h * fy[i];
    }
    this.time += dt;
  }

  /** Total kinetic energy, sum of m v^2 / 2. */
  kinetic(): number {
    let k = 0;
    for (let i = 0; i < this.n; i++) k += this.vx[i] ** 2 + this.vy[i] ** 2;
    return 0.5 * k;
  }

  /** Temperature from the kinetic energy. In 2D each atom has 2 directions, each holding kT/2 on average, so kT = KE / N. */
  temperature(): number {
    return this.kinetic() / this.n;
  }

  /**
   * Put heat in (positive) or take it out (negative), spread over all atoms
   * by making every atom a little faster or slower in the same proportion.
   * Returns the heat actually added (cooling stops short of absolute zero).
   */
  addHeat(q: number): number {
    const k = this.kinetic();
    const minimum = 0.001 * this.n; // never cool all the way to a standstill
    const target = Math.max(minimum, k + q);
    if (k <= 0) return 0;
    const scale = Math.sqrt(target / k);
    for (let i = 0; i < this.n; i++) {
      this.vx[i] *= scale;
      this.vy[i] *= scale;
    }
    this.heatAdded += target - k;
    return target - k;
  }

  /** Nudge the temperature toward `target` (a gentle thermostat): heat flows in or out as needed. */
  holdTemperature(target: number, dt: number, relax = 2): number {
    const t = this.temperature();
    if (t <= 0) return 0;
    const wanted = t + (target - t) * Math.min(1, dt / relax);
    return this.addHeat((wanted - t) * this.n);
  }

  /** Total energy: kinetic + potential. Stays constant when no heat is added. */
  energy(): number {
    return this.kinetic() + this.potential;
  }

  private fillCells(): void {
    const { n, x, y, cols, rows, head, next } = this;
    head.fill(-1);
    for (let i = 0; i < n; i++) {
      const cx = Math.min(cols - 1, Math.max(0, Math.floor(x[i] / this.cellW)));
      const cy = Math.min(rows - 1, Math.max(0, Math.floor(y[i] / this.cellH)));
      const c = cy * cols + cx;
      next[i] = head[c];
      head[c] = i;
    }
  }
}

const HALF_NEIGHBOURS: [number, number][] = [[0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

/** A wall that only pushes, felt within 2^(1/6) of it: the push part of Lennard-Jones. `d` is the distance to the wall. */
function wallPush(d: number, i: number, f: Float64Array, direction: number): number {
  if (d >= BOND) return 0;
  const dd = Math.max(d, 0.5); // an atom pushed deep into the glass by a huge kick: cap the force
  const inv6 = 1 / dd ** 6;
  f[i] += direction * 24 * (2 * inv6 * inv6 - inv6) / dd;
  return 4 * (inv6 * inv6 - inv6) + 1;
}

const FLOOR_SHIFT = 4 * (1 / 2.5 ** 12 - 1 / 2.5 ** 6);
const FLOOR_BOTTOM = -1 - FLOOR_SHIFT; // floor energy at the well bottom, before scaling by its pull

/** The floor: Lennard-Jones with the floor as one big atom, well depth `pull`, cut off at 2.5. */
function floor(d: number, pull: number, i: number, fy: Float64Array): number {
  if (d >= 2.5) return 0;
  const dd = Math.max(d, 0.5);
  const inv6 = 1 / dd ** 6;
  const push = 24 * (2 * inv6 * inv6 - inv6) / dd;
  const energy = 4 * (inv6 * inv6 - inv6) - FLOOR_SHIFT;
  // Below the well bottom the floor pushes like glass whatever its pull; above it, the pull scales.
  if (dd < BOND) {
    fy[i] += push;
    return energy - FLOOR_BOTTOM + pull * FLOOR_BOTTOM; // joins smoothly onto the part above
  }
  fy[i] += pull * push;
  return pull * energy;
}

/**
 * A small crystal: atoms in the six-around-one (hexagonal) pattern, the way
 * Lennard-Jones atoms pack in 2D, sitting on the floor in the middle of the box.
 */
export function crystal(cols: number, rows: number, width: number, height: number, temperature: number, seed = 1): Atoms {
  const atoms = new Atoms(cols * rows, width, height);
  const a = 1.11; // spacing between neighbours, a hair under 2^(1/6) because more distant atoms pull too
  const rowGap = (a * Math.sqrt(3)) / 2;
  const left = width / 2 - ((cols - 0.5) * a) / 2;
  let k = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      atoms.x[k] = left + c * a + (r % 2 ? a / 2 : 0);
      atoms.y[k] = BOND + r * rowGap;
      k++;
    }
  }
  randomVelocities(atoms, temperature, seed);
  atoms.computeForces();
  return atoms;
}

/** A hot gas: the same atoms spread evenly over the whole box, moving fast. */
export function spreadOut(atoms: Atoms, temperature: number, seed = 2): void {
  const cols = Math.ceil(Math.sqrt((atoms.n * atoms.width) / atoms.height));
  const rows = Math.ceil(atoms.n / cols);
  const dx = (atoms.width - 2) / cols, dy = (atoms.height - 2) / rows;
  for (let k = 0; k < atoms.n; k++) {
    atoms.x[k] = 1 + dx * (k % cols + 0.5);
    atoms.y[k] = 1 + dy * (Math.floor(k / cols) + 0.5);
  }
  randomVelocities(atoms, temperature, seed);
  atoms.computeForces();
}

/** Random velocities for a temperature (bell-curve spread), with no overall drift. */
export function randomVelocities(atoms: Atoms, temperature: number, seed = 1): void {
  const rnd = mulberry32(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const s = Math.sqrt(temperature);
  let mx = 0, my = 0;
  for (let i = 0; i < atoms.n; i++) {
    atoms.vx[i] = s * gauss();
    atoms.vy[i] = s * gauss();
    mx += atoms.vx[i];
    my += atoms.vy[i];
  }
  for (let i = 0; i < atoms.n; i++) {
    atoms.vx[i] -= mx / atoms.n;
    atoms.vy[i] -= my / atoms.n;
  }
  // Removing the drift changes the temperature a little; scale back to it exactly.
  const t = atoms.temperature();
  if (t > 0) {
    const f = Math.sqrt(temperature / t);
    for (let i = 0; i < atoms.n; i++) {
      atoms.vx[i] *= f;
      atoms.vy[i] *= f;
    }
  }
}

/** A tiny seeded random number generator, so every reset starts the same way. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
