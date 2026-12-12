import type { Body } from "./body";
import type { AccelerationFn, Integrator } from "./integrator";
import type { Vec3 } from "./vec3";

/**
 * Fixing one bond of a water molecule undoes part of the fix of the other
 * two, so each fix is pushed a bit past "just right" (by 30%). That settles
 * the three bonds of a triangle in about half as many rounds. (This trick is
 * called over-relaxation.)
 */
const OVERSHOOT = 1.3;

/** Keep bodies a and b exactly `length` apart: a stiff bond treated as a rigid rod. */
export interface Constraint {
  a: number;
  b: number;
  length: number;
}

/**
 * Velocity Verlet with rigid bonds (the RATTLE method).
 *
 * The bond inside a water molecule vibrates about 100 trillion times a
 * second. Following that with a spring would need a time step of about
 * 0.5 femtoseconds. We don't care about that vibration (it barely matters
 * for evaporating or freezing), so instead we freeze each bond at its length
 * and use a 2 fs step: 4 times fewer steps for the same time.
 *
 * How: take a normal Verlet step, which stretches the bonds a little, then
 * pull each pair back to the right distance along their old bond line, in
 * proportion to 1 / mass so the light hydrogen moves more than the oxygen.
 * Fixing one bond disturbs its neighbours, so repeat until all are right.
 * At the end of the step, do the same to the velocities: remove any part of
 * the relative velocity along each bond, so the bond isn't about to stretch.
 */
export class RattleVerlet implements Integrator {
  name = "Velocity Verlet with rigid bonds (RATTLE)";
  tolerance = 1e-6;
  maxIterations = 100;
  /** How many correction rounds the last step needed (for curiosity and tests). */
  lastIterations = 0;
  lastVelocityIterations = 0;
  private lastAccel: Vec3[] | null = null;

  constructor(public constraints: () => readonly Constraint[]) {}

  /** Forget the remembered acceleration (after adding or removing bodies). */
  reset(): void {
    this.lastAccel = null;
  }

  step(bodies: Body[], accel: AccelerationFn, time: number, dt: number): void {
    const n = bodies.length;
    if (!this.lastAccel || this.lastAccel.length !== n) this.lastAccel = accel(bodies, time);
    const a0 = this.lastAccel;
    const cons = this.constraints();

    // Work on flat number arrays: these loops run tens of thousands of times
    // per step, and flat arrays are much faster than objects.
    const x = new Float64Array(3 * n), v = new Float64Array(3 * n), old = new Float64Array(3 * n), inv = new Float64Array(n);
    // 1) Half kick, then drift. Remember where everyone was.
    for (let i = 0; i < n; i++) {
      const b = bodies[i], p = b.position, u = b.velocity, a = a0[i];
      inv[i] = 1 / b.mass;
      old[3 * i] = p.x; old[3 * i + 1] = p.y; old[3 * i + 2] = p.z;
      v[3 * i] = u.x + 0.5 * dt * a.x; v[3 * i + 1] = u.y + 0.5 * dt * a.y; v[3 * i + 2] = u.z + 0.5 * dt * a.z;
      x[3 * i] = p.x + dt * v[3 * i]; x[3 * i + 1] = p.y + dt * v[3 * i + 1]; x[3 * i + 2] = p.z + dt * v[3 * i + 2];
    }

    // 2) Pull bonds back to their lengths (SHAKE).
    for (let iter = 0; iter < this.maxIterations; iter++) {
      let done = true;
      for (const c of cons) {
        const A = 3 * c.a, B = 3 * c.b;
        const sx = x[A] - x[B], sy = x[A + 1] - x[B + 1], sz = x[A + 2] - x[B + 2];
        const d2 = c.length * c.length;
        const diff = d2 - (sx * sx + sy * sy + sz * sz);
        if (Math.abs(diff) < this.tolerance * d2) continue;
        done = false;
        // The old bond direction, from before the drift.
        const ox = old[A] - old[B], oy = old[A + 1] - old[B + 1], oz = old[A + 2] - old[B + 2];
        const ia = inv[c.a], ib = inv[c.b];
        const g = (OVERSHOOT * diff) / (2 * (sx * ox + sy * oy + sz * oz) * (ia + ib));
        x[A] += g * ia * ox; x[A + 1] += g * ia * oy; x[A + 2] += g * ia * oz;
        x[B] -= g * ib * ox; x[B + 1] -= g * ib * oy; x[B + 2] -= g * ib * oz;
        // Moving them means they also moved that much faster during the step.
        v[A] += (g * ia * ox) / dt; v[A + 1] += (g * ia * oy) / dt; v[A + 2] += (g * ia * oz) / dt;
        v[B] -= (g * ib * ox) / dt; v[B + 1] -= (g * ib * oy) / dt; v[B + 2] -= (g * ib * oz) / dt;
      }
      this.lastIterations = iter + 1;
      if (done) break;
    }
    for (let i = 0; i < n; i++) {
      bodies[i].position.set(x[3 * i], x[3 * i + 1], x[3 * i + 2]);
      bodies[i].velocity.set(v[3 * i], v[3 * i + 1], v[3 * i + 2]);
    }

    // 3) New forces, second half kick.
    const a1 = accel(bodies, time + dt);
    for (let i = 0; i < n; i++) {
      const u = bodies[i].velocity;
      u.x += 0.5 * dt * a1[i].x; u.y += 0.5 * dt * a1[i].y; u.z += 0.5 * dt * a1[i].z;
    }
    this.lastAccel = a1;

    // 4) Remove velocity along each bond (RATTLE).
    this.lastVelocityIterations = removeBondVelocities(bodies, cons, 1e-4, this.maxIterations);
  }
}

/**
 * Makes every bond's two ends move with no relative speed along the bond.
 * `tolerance` is how much leftover speed along a bond we accept (in nm/ps,
 * times the bond length). Returns how many rounds it took.
 */
export function removeBondVelocities(bodies: Body[], cons: readonly Constraint[], tolerance = 1e-4, maxIterations = 100): number {
  const n = bodies.length;
  const x = new Float64Array(3 * n), v = new Float64Array(3 * n), inv = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    x[3 * i] = b.position.x; x[3 * i + 1] = b.position.y; x[3 * i + 2] = b.position.z;
    v[3 * i] = b.velocity.x; v[3 * i + 1] = b.velocity.y; v[3 * i + 2] = b.velocity.z;
    inv[i] = 1 / b.mass;
  }
  let rounds = maxIterations;
  for (let iter = 0; iter < maxIterations; iter++) {
    let done = true;
    for (const c of cons) {
      const A = 3 * c.a, B = 3 * c.b;
      const rx = x[A] - x[B], ry = x[A + 1] - x[B + 1], rz = x[A + 2] - x[B + 2];
      const rv = rx * (v[A] - v[B]) + ry * (v[A + 1] - v[B + 1]) + rz * (v[A + 2] - v[B + 2]);
      if (Math.abs(rv) < tolerance * c.length) continue;
      done = false;
      const ia = inv[c.a], ib = inv[c.b];
      const k = (OVERSHOOT * rv) / ((rx * rx + ry * ry + rz * rz) * (ia + ib));
      v[A] -= k * ia * rx; v[A + 1] -= k * ia * ry; v[A + 2] -= k * ia * rz;
      v[B] += k * ib * rx; v[B + 1] += k * ib * ry; v[B + 2] += k * ib * rz;
    }
    if (done) { rounds = iter + 1; break; }
  }
  for (let i = 0; i < n; i++) bodies[i].velocity.set(v[3 * i], v[3 * i + 1], v[3 * i + 2]);
  return rounds;
}
