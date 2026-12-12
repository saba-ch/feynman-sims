import type { Body } from "./body";

export interface WallHits {
  /** How many times a body hit a wall. */
  hits: number;
  /** Total push given to the walls: the sum of 2 m |v| for each hit (momentum transferred). */
  impulse: number;
}

/**
 * Keeps bodies inside a box that runs from -half to +half on every axis.
 *
 * When a body has crossed a wall and is still moving outward, its velocity
 * along that axis flips sign (a perfectly elastic bounce, like light off a
 * mirror) and it is put back inside. The body's momentum along that axis
 * goes from +m v to -m v, so the wall receives a push of 2 m v. Adding up
 * those pushes over time gives the pressure on the walls (Feynman 1-2).
 */
export function bounceInBox(bodies: readonly Body[], half: number): WallHits {
  let hits = 0;
  let impulse = 0;
  for (const b of bodies) {
    const limit = half - b.radius;
    for (const axis of ["x", "y", "z"] as const) {
      const p = b.position[axis];
      const v = b.velocity[axis];
      if ((p > limit && v > 0) || (p < -limit && v < 0)) {
        b.velocity[axis] = -v;
        // Mirror the overshoot back inside the wall (clamped in case it was far out).
        const back = p > 0 ? 2 * limit - p : -2 * limit - p;
        b.position[axis] = Math.max(-limit, Math.min(limit, back));
        hits++;
        impulse += 2 * b.mass * Math.abs(v);
      }
    }
  }
  return { hits, impulse };
}
