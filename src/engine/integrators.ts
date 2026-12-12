import type { Body } from "./body";
import type { AccelerationFn, Integrator } from "./integrator";

/**
 * Euler's method: the most obvious way to step forward in time.
 *
 *   new position = position + velocity * dt
 *   new velocity = velocity + acceleration * dt
 *
 * Both updates use the values from the start of the step. When nothing
 * pushes on a body (acceleration zero, as for the atoms in chapter 1) this
 * is exact. With forces it drifts a little each step; chapter 9 shows a
 * better method.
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
