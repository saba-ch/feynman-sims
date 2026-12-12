import type { Body } from "./body";
import type { Vec3 } from "./vec3";

/**
 * Computes the acceleration of every body for the current state.
 * Returns one acceleration per body, in the same order as `bodies`.
 * This is where the physics of each sim lives (gravity, springs, ...).
 */
export type AccelerationFn = (bodies: readonly Body[], time: number) => Vec3[];

/**
 * Advances the state of `bodies` by one time step `dt`, in place.
 *
 * Different integrators (Euler, the half-step method from Feynman ch. 9,
 * Verlet, RK4, ...) are different ways of turning accelerations into new
 * positions and velocities. Each sim picks one, so we can compare them.
 */
export interface Integrator {
  name: string;
  step(bodies: Body[], accel: AccelerationFn, time: number, dt: number): void;
}
