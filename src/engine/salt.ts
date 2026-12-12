// Salt (Feynman Vol. I, ch. 1, figures 1-6 and 1-7): a crystal of sodium
// and chloride ions, and how water takes it apart.
//
// In salt, sodium has handed one electron to chlorine, so every sodium is a
// small + ion and every chlorine a big - ion. They stack like a 3D
// chessboard: each ion's 6 nearest neighbours are the other kind, 0.282 nm
// away. The + and - pull holds the crystal together.

import { CL, KIND, NA, type MolecularSystem } from "./molecules";
import type { Body } from "./body";
import { Vec3 } from "./vec3";

/** Distance from an ion to its nearest neighbour in a salt crystal (nm). */
export const SALT_SPACING = 0.282;

/** Adds a cube of n x n x n ions in salt's chessboard pattern, centred on `center`. */
export function addSaltCrystal(sys: MolecularSystem, n: number, center: Vec3): void {
  const half = ((n - 1) * SALT_SPACING) / 2;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      for (let k = 0; k < n; k++)
        sys.add((i + j + k) % 2 ? CL : NA, new Vec3(
          center.x - half + i * SALT_SPACING,
          center.y - half + j * SALT_SPACING,
          center.z - half + k * SALT_SPACING,
        ));
}

const isIon = (b: Body) => b.kind === KIND.sodium || b.kind === KIND.chloride;

/** Squared distance between two atoms, the short way round on wrapping sides. */
function gap2(sys: MolecularSystem, a: Vec3, b: Vec3): number {
  let dx = b.x - a.x, dz = b.z - a.z;
  const dy = b.y - a.y;
  if (sys.periodicSides) {
    dx -= sys.size[0] * Math.round(dx / sys.size[0]);
    dz -= sys.size[2] * Math.round(dz / sys.size[2]);
  }
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Which ions are still in the crystal. Ions of opposite kinds closer than
 * `touch` (nm) are touching; ions that touch, directly or through others,
 * are one piece. The biggest piece is the crystal (if it has 4 ions or more);
 * everything else has been pulled away into the water (a lone ion, or now
 * and then a + and - that bump into each other in the water).
 */
export function saltPieces(sys: MolecularSystem, touch = 0.36): { ions: Body[]; inCrystal: boolean[] } {
  const ions = sys.bodies.filter(isIon);
  const n = ions.length;
  // "Union-find": each ion points to another in its piece, until one points to itself.
  const parent = Array.from({ length: n }, (_, i) => i);
  const top = (i: number): number => (parent[i] === i ? i : (parent[i] = top(parent[i])));
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (ions[i].kind !== ions[j].kind && gap2(sys, ions[i].position, ions[j].position) < touch * touch)
        parent[top(i)] = top(j);
  const count = new Map<number, number>();
  for (let i = 0; i < n; i++) count.set(top(i), (count.get(top(i)) ?? 0) + 1);
  let biggest = -1, size = 0;
  for (const [root, c] of count) if (c > size) { biggest = root; size = c; }
  return { ions, inCrystal: ions.map((_, i) => size >= 4 && top(i) === biggest) };
}

/**
 * Which water molecules are touching an ion (in its first layer of water):
 * oxygen within 0.32 nm of a sodium, or within 0.38 nm of a chloride.
 * Returns the water molecules' positions in `sys.molecules`.
 */
export function watersTouchingIons(sys: MolecularSystem): Set<number> {
  const ions = sys.bodies.filter(isIon);
  const out = new Set<number>();
  sys.molecules.forEach((m, i) => {
    if (m.recipe.name !== "H2O") return;
    const O = sys.bodies[m.first].position;
    for (const ion of ions) {
      const r = ion.kind === KIND.sodium ? 0.32 : 0.38;
      if (gap2(sys, O, ion.position) < r * r) { out.add(i); break; }
    }
  });
  return out;
}
