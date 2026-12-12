// Ice (Feynman Vol. I, ch. 1, figure 1-4): water molecules in a crystal.
//
// In ordinary ice ("ice Ih") every oxygen sits at the centre of a tetrahedron
// of four other oxygens, 0.276 nm away, and the oxygens make a pattern of
// six-sided rings with open channels through them. That openness is why ice
// takes more room than water, and floats.
//
// Each oxygen holds its own two hydrogens, and each hydrogen points along one
// of the oxygen's four links to a neighbour (a hydrogen bond). The "ice rules"
// (Bernal and Fowler, 1933): on every link there is exactly one hydrogen, and
// every oxygen has exactly two. Which way each link points is otherwise
// random in real ice.

import type { MolecularSystem } from "./molecules";
import { forEachClosePairIn } from "./neighbours";
import { Random } from "./random";

/** Size of ice's repeating box (nm), just below freezing: a along x, sqrt(3) a along y, c along z. */
export const ICE_A = 0.4497;
export const ICE_C = 0.7322;

export interface IceWater {
  O: [number, number, number];
  H1: [number, number, number];
  H2: [number, number, number];
}

/**
 * Builds a block of ice nx by ny by nz repeating boxes (8 molecules each) that
 * repeats in all three directions, with the six-sided channels running along z.
 * Returns the block's size and each molecule's atom positions (nm).
 */
export function iceCrystal(nx: number, ny: number, nz: number, random = new Random(1)): { size: [number, number, number]; waters: IceWater[] } {
  const a = ICE_A, b = Math.sqrt(3) * ICE_A, c = ICE_C;
  const size: [number, number, number] = [nx * a, ny * b, nz * c];
  // The 8 oxygens of one repeating box, as fractions of its sides.
  const cell = [
    [0, 1 / 3, 0], [1 / 2, 5 / 6, 0], [1 / 2, 1 / 6, 1 / 2], [0, 2 / 3, 1 / 2],
    [0, 1 / 3, 3 / 8], [1 / 2, 5 / 6, 3 / 8], [1 / 2, 1 / 6, 7 / 8], [0, 2 / 3, 7 / 8],
  ];
  const O: [number, number, number][] = [];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++)
      for (let k = 0; k < nz; k++)
        for (const [fx, fy, fz] of cell) O.push([(i + fx) * a, (j + fy) * b, (k + fz) * c]);

  // Links: every pair of oxygens 0.276 nm apart (shortest way round the repeats).
  const n = O.length;
  const link = (i: number, j: number): [number, number, number] => {
    const d = [0, 1, 2].map((ax) => {
      let x = O[j][ax] - O[i][ax];
      x -= size[ax] * Math.round(x / size[ax]);
      return x;
    });
    return [d[0], d[1], d[2]];
  };
  const neighbours: number[][] = O.map(() => []);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const [x, y, z] = link(i, j);
      if (x * x + y * y + z * z < 0.3 * 0.3) { neighbours[i].push(j); neighbours[j].push(i); }
    }
  if (neighbours.some((l) => l.length !== 4)) throw new Error("ice: every oxygen should have 4 neighbours (box too small?)");

  // Give each link a direction (from the oxygen that gives the hydrogen) so
  // every oxygen gives exactly two. Walking a route that uses every link once
  // and comes back to the start (an Euler tour, which always exists when every
  // oxygen has an even number of links) does exactly that: each time the
  // route passes through an oxygen it comes in on one link and leaves on another.
  const edges: [number, number][] = [];
  const edgesAt: number[][] = O.map(() => []);
  for (let i = 0; i < n; i++) for (const j of neighbours[i]) if (i < j) { edgesAt[i].push(edges.length); edgesAt[j].push(edges.length); edges.push([i, j]); }
  const used = new Uint8Array(edges.length);
  const gives: number[][] = O.map(() => []); // gives[i]: the oxygens i points its hydrogens at
  const stack = [0], edgeStack: number[] = [];
  const ptr = new Int32Array(n);
  while (stack.length) {
    const v = stack[stack.length - 1];
    while (ptr[v] < 4 && used[edgesAt[v][ptr[v]]]) ptr[v]++;
    if (ptr[v] < 4) {
      const e = edgesAt[v][ptr[v]];
      used[e] = 1;
      const w = edges[e][0] === v ? edges[e][1] : edges[e][0];
      gives[v].push(w);
      stack.push(w);
      edgeStack.push(e);
    } else {
      stack.pop();
      edgeStack.pop();
    }
  }

  // That route gives a tidy but lopsided pattern: too many hydrogens can end up
  // pointing the same way, which makes the whole crystal a little electric
  // dipole. Real ice is a jumble. So: follow hydrogens from oxygen to oxygen
  // until we come back to one we've seen, and flip that loop round. Flipping a
  // loop keeps both ice rules. Keep flips that make the dipole smaller.
  const dipole = (): [number, number, number] => {
    const m: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < n; i++) for (const j of gives[i]) { const d = link(i, j); m[0] += d[0]; m[1] += d[1]; m[2] += d[2]; }
    return m;
  };
  const size2 = (m: number[]) => m[0] * m[0] + m[1] * m[1] + m[2] * m[2];
  let M = dipole();
  for (let tries = 0; tries < 20 * n; tries++) {
    const path = [Math.floor(random.next() * n)];
    const seen = new Map<number, number>([[path[0], 0]]);
    for (;;) {
      const v = path[path.length - 1];
      const w = gives[v][random.next() < 0.5 ? 0 : 1];
      if (seen.has(w)) { path.splice(0, seen.get(w)!); path.push(w); break; }
      seen.set(w, path.length);
      path.push(w);
    }
    // path is now a closed loop: path[0] -> path[1] -> ... -> path[last] = path[0]
    const change: [number, number, number] = [0, 0, 0];
    for (let s = 0; s + 1 < path.length; s++) {
      const d = link(path[s], path[s + 1]);
      change[0] -= 2 * d[0]; change[1] -= 2 * d[1]; change[2] -= 2 * d[2];
    }
    const after: [number, number, number] = [M[0] + change[0], M[1] + change[1], M[2] + change[2]];
    if (size2(after) <= size2(M) || random.next() < 0.1) {
      for (let s = 0; s + 1 < path.length; s++) {
        const u = path[s], v = path[s + 1];
        gives[u].splice(gives[u].indexOf(v), 1);
        gives[v].push(u);
      }
      M = after;
    }
  }
  // Place each hydrogen 0.1 nm out along its link. Water's own angle (109.47
  // degrees in this model) is exactly the angle between two tetrahedron
  // links, so the molecule fits the crystal as it is.
  const HALF = (109.47 / 2) * (Math.PI / 180);
  const waters: IceWater[] = O.map((o, i) => {
    const unit = (j: number) => { const d = link(i, j); const l = Math.hypot(...d); return d.map((x) => x / l); };
    const u1 = unit(gives[i][0]), u2 = unit(gives[i][1]);
    const mid = norm([u1[0] + u2[0], u1[1] + u2[1], u1[2] + u2[2]]);
    const across = norm([u1[0] - u2[0], u1[1] - u2[1], u1[2] - u2[2]]);
    const h = (s: number): [number, number, number] => [0, 1, 2].map((ax) => o[ax] + 0.1 * (Math.cos(HALF) * mid[ax] + s * Math.sin(HALF) * across[ax])) as [number, number, number];
    return { O: [...o] as [number, number, number], H1: h(1), H2: h(-1) };
  });
  return { size, waters };
}

function norm(v: number[]): number[] {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * How ice-like each water molecule's surroundings are, from 0 to 1.
 *
 * In ice every molecule has 4 close neighbours (oxygens within 0.35 nm) at
 * the corners of a tetrahedron, so the angle between any two of them, seen
 * from the middle, is 109.5 degrees. In liquid water the neighbours come and
 * go, sometimes 3, sometimes 5, at all sorts of angles. This "tetrahedral
 * order" adds up how far each angle is from 109.5 degrees: 1 means a perfect
 * tetrahedron, about 0.5 to 0.7 is typical of a liquid. A molecule at the
 * surface of the ice has only 3 neighbours, so we use whichever 3 or 4 it has.
 * Fewer than 3 neighbours: 0.
 *
 * (Errington and Debenedetti's measure, 2001, adapted to 3 neighbours.)
 */
export function iceLikeness(sys: MolecularSystem, touch = 0.35): Float64Array {
  const water = sys.molecules.filter((m) => m.recipe.name === "H2O");
  const ox = water.map((m) => sys.bodies[m.first].position);
  const n = ox.length, [Lx, , Lz] = sys.size, wraps = sys.periodicSides;
  const near: number[][] = ox.map(() => []);
  forEachClosePairIn(water.map((m) => sys.bodies[m.first]), touch, [0, 0, 0], sys.size, (i, j) => {
    near[i].push(j);
    near[j].push(i);
  }, [wraps, false, wraps]);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    // The 3 or 4 closest neighbours, as arrows from molecule i.
    const arrows = near[i].map((j) => {
      let dx = ox[j].x - ox[i].x, dz = ox[j].z - ox[i].z;
      const dy = ox[j].y - ox[i].y;
      if (wraps) { dx -= Lx * Math.round(dx / Lx); dz -= Lz * Math.round(dz / Lz); }
      return [dx, dy, dz, Math.hypot(dx, dy, dz)];
    }).sort((a, b) => a[3] - b[3]).slice(0, 4);
    if (arrows.length < 3) continue;
    let sum = 0, pairs = 0;
    for (let a = 0; a < arrows.length; a++)
      for (let b = a + 1; b < arrows.length; b++) {
        const [ax, ay, az, la] = arrows[a], [bx, by, bz, lb] = arrows[b];
        const cos = (ax * bx + ay * by + az * bz) / (la * lb);
        sum += (cos + 1 / 3) ** 2; // cos(109.5 degrees) = -1/3
        pairs++;
      }
    out[i] = 1 - (9 / 4) * (sum / pairs); // 6 pairs x 3/8 = 9/4: same scale as the usual 4-neighbour formula
  }
  return out;
}
