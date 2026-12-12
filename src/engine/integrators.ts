import type { Body } from "./body";
import type { AccelerationFn, Integrator } from "./integrator";
import type { Vec3 } from "./vec3";

/**
 * Euler's method: the most obvious way to step forward in time.
 *
 *   new position = position + velocity * dt
 *   new velocity = velocity + acceleration * dt
 *
 * Both updates use the values from the start of the step. When nothing
 * pushes on a body (acceleration zero, as for the atoms in chapter 1) this
 * is exact. With forces it goes wrong in a sneaky way: each step uses the
 * acceleration from the start of the step for the whole step, so energy
 * creeps up a little every time. See velocityVerlet below.
 */
export const euler: Integrator = {
  name: "Euler",
  step(bodies: Body[], accel: AccelerationFn, time: number, dt: number) {
    const a = accel(bodies, time);
    bodies.forEach((b, i) => {
      b.position.addScaledInPlace(b.velocity, dt);
      b.velocity.addScaledInPlace(a[i], dt);
    });
  },
};

/**
 * Velocity Verlet: the same cost as Euler, but much better once there are forces.
 *
 *   velocity += acceleration * dt/2        (half a "kick")
 *   position += velocity * dt              (a "drift" with the updated velocity)
 *   recompute acceleration at the new position
 *   velocity += new acceleration * dt/2    (the other half kick)
 *
 * Why it's better: Euler moves a body using only the start of the step, so it
 * always overshoots in the same direction and energy builds up step after step
 * (atoms slowly heat up on their own, orbits spiral out). Verlet averages the
 * force at the start and end of each step, so errors cancel instead of adding
 * up. Energy wobbles a tiny bit but stays put over long runs. Feynman uses the
 * same idea in chapter 9 (his "half-step" method).
 *
 * It remembers the last acceleration, so each step costs only one force
 * calculation. Call `reset()` after you change the bodies by hand.
 */
export class VelocityVerlet implements Integrator {
  name = "Velocity Verlet";
  private lastAccel: Vec3[] | null = null;

  step(bodies: Body[], accel: AccelerationFn, time: number, dt: number): void {
    if (!this.lastAccel || this.lastAccel.length !== bodies.length) this.lastAccel = accel(bodies, time);
    const a0 = this.lastAccel;
    bodies.forEach((b, i) => {
      b.velocity.addScaledInPlace(a0[i], dt / 2);
      b.position.addScaledInPlace(b.velocity, dt);
    });
    const a1 = accel(bodies, time + dt);
    bodies.forEach((b, i) => b.velocity.addScaledInPlace(a1[i], dt / 2));
    this.lastAccel = a1;
  }

  /** Forget the remembered acceleration (after adding, removing or moving bodies). */
  reset(): void {
    this.lastAccel = null;
  }
}
