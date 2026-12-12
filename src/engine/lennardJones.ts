import type { Body } from "./body";
import type { AccelerationFn } from "./integrator";
import { forEachClosePair } from "./neighbours";
import { Vec3 } from "./vec3";

/**
 * The force between two atoms (Feynman 1-2): "they attract each other when
 * they are some distance apart, but repel upon being squeezed into one
 * another." The standard formula with exactly that shape is the
 * Lennard-Jones potential energy:
 *
 *   U(r) = 4 * epsilon * ( (sigma/r)^12 - (sigma/r)^6 )
 *
 * - The (sigma/r)^12 term is the repulsion: huge when atoms overlap.
 * - The -(sigma/r)^6 term is the gentle attraction farther out.
 * - sigma is roughly the size of an atom; epsilon is how strongly they stick.
 * - The force is zero at r = 2^(1/6) sigma (about 1.12 sigma): that's the
 *   distance two atoms like to sit at. Closer, they push; farther, they pull.
 *
 * Past `cutoff` the attraction is so weak we ignore it, which lets us skip
 * far-away pairs. The energy is shifted by U(cutoff) so it doesn't jump at
 * the cutoff (a jump would break energy conservation).
 *
 * We use units where sigma = 1, epsilon = 1 and mass = 1, which keeps the
 * numbers near 1. Temperature is then in units of epsilon (Boltzmann's
 * constant = 1).
 */
export interface LennardJones {
  epsilon: number;
  sigma: number;
  cutoff: number;
  /** Half the width of the box the atoms live in (needed for the neighbour grid). */
  half: number;
}

/** Potential energy of one pair at distance r, shifted to 0 at the cutoff. */
export function ljPairEnergy(lj: LennardJones, r: number): number {
  if (r >= lj.cutoff) return 0;
  const u = (x: number) => {
    const s6 = (lj.sigma / x) ** 6;
    return 4 * lj.epsilon * (s6 * s6 - s6);
  };
  return u(r) - u(lj.cutoff);
}

/** Size of the force between a pair at distance r: positive pushes apart, negative pulls together. */
export function ljPairForce(lj: LennardJones, r: number): number {
  if (r >= lj.cutoff) return 0;
  const s6 = (lj.sigma / r) ** 6;
  // F = -dU/dr = 24 epsilon (2 (sigma/r)^12 - (sigma/r)^6) / r
  return (24 * lj.epsilon * (2 * s6 * s6 - s6)) / r;
}

/** Accelerations of every atom from all its close neighbours (a = F / m). */
export function lennardJonesForces(lj: LennardJones): AccelerationFn {
  return (bodies) => {
    const acc = bodies.map(() => Vec3.zero());
    forEachClosePair(bodies, lj.cutoff, lj.half, (i, j, dx, dy, dz, r2) => {
      const r = Math.sqrt(r2);
      // (dx, dy, dz) points from i to j. A positive (repulsive) force pushes
      // j along it and i the opposite way: equal and opposite (Newton's third law).
      const f = ljPairForce(lj, r) / r;
      const ai = acc[i], aj = acc[j];
      const mi = bodies[i].mass, mj = bodies[j].mass;
      ai.x -= (f * dx) / mi; ai.y -= (f * dy) / mi; ai.z -= (f * dz) / mi;
      aj.x += (f * dx) / mj; aj.y += (f * dy) / mj; aj.z += (f * dz) / mj;
    });
    return acc;
  };
}

/** Total potential energy of all pairs. Negative means the atoms are bound together. */
export function lennardJonesEnergy(lj: LennardJones, bodies: readonly Body[]): number {
  let u = 0;
  forEachClosePair(bodies, lj.cutoff, lj.half, (_i, _j, _dx, _dy, _dz, r2) => {
    u += ljPairEnergy(lj, Math.sqrt(r2));
  });
  return u;
}

/** Average number of neighbours closer than `within`: about 12 in a solid, fewer in a liquid, near 0 in a gas. */
export function averageNeighbours(bodies: readonly Body[], within: number, half: number): number {
  let pairs = 0;
  forEachClosePair(bodies, within, half, () => pairs++);
  return bodies.length ? (2 * pairs) / bodies.length : 0;
}
