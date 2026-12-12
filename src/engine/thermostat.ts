import type { Body } from "./body";
import { kineticEnergy } from "./energy";

/**
 * Temperature of a gas or solid of atoms, in units where Boltzmann's constant
 * is 1: each atom carries (3/2) T of kinetic energy on average, so
 *
 *   T = (2/3) x average kinetic energy per atom
 */
export function temperatureOf(bodies: readonly Body[]): number {
  return bodies.length ? ((2 / 3) * kineticEnergy(bodies)) / bodies.length : 0;
}

/**
 * A thermostat: gently heats or cools the atoms toward a target temperature,
 * like a box sitting in a warm or cold room.
 *
 * Each step, every velocity is multiplied by the same factor, slightly above
 * 1 if the atoms are too cold and slightly below 1 if they're too hot
 * (Berendsen's method). `timeConstant` is roughly how long it takes to get
 * there: bigger means gentler.
 */
export function applyThermostat(bodies: readonly Body[], target: number, dt: number, timeConstant: number): void {
  const t = temperatureOf(bodies);
  if (t <= 0) return;
  const factor = Math.sqrt(1 + (dt / timeConstant) * (target / t - 1));
  for (const b of bodies) b.velocity.set(b.velocity.x * factor, b.velocity.y * factor, b.velocity.z * factor);
}
