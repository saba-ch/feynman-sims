import type { Body } from "./body";

/**
 * Kinetic energy: the energy a body has because it moves, m v^2 / 2,
 * summed over all bodies.
 *
 * For a gas, temperature is a measure of the average kinetic energy of its
 * atoms (Feynman 1-2: "hotter" means the atoms jiggle faster). Doubling every
 * speed makes the kinetic energy four times bigger.
 */
export function kineticEnergy(bodies: readonly Body[]): number {
  return bodies.reduce((sum, b) => sum + 0.5 * b.mass * b.velocity.lengthSq(), 0);
}
