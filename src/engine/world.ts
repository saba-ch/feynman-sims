import type { Body } from "./body";
import type { AccelerationFn, Integrator } from "./integrator";

/** Holds the bodies and the clock, and steps them forward with fixed dt. */
export class World {
  time = 0;

  /** Runs after every physics step, e.g. to bounce bodies off walls. */
  afterStep: ((world: World) => void) | null = null;

  constructor(
    public bodies: Body[],
    public integrator: Integrator | null = null,
    public accel: AccelerationFn | null = null,
    public dt = 1 / 240,
  ) {}

  /** One fixed physics step. Does nothing until an integrator and forces are set. */
  step(): void {
    if (this.integrator && this.accel) {
      this.integrator.step(this.bodies, this.accel, this.time, this.dt);
    }
    this.time += this.dt;
    this.afterStep?.(this);
  }

  /**
   * Advance by real elapsed time using fixed steps, so the physics does not
   * depend on the screen's frame rate. Returns how many steps ran.
   */
  advance(elapsedSeconds: number, maxSteps = 1000): number {
    this.pending += elapsedSeconds;
    let steps = 0;
    while (this.pending >= this.dt && steps < maxSteps) {
      this.step();
      this.pending -= this.dt;
      steps++;
    }
    if (steps === maxSteps) this.pending = 0; // fell too far behind; drop the backlog
    return steps;
  }

  /** Forget any time waiting to be stepped (use after a reset or pause). */
  clearBacklog(): void {
    this.pending = 0;
  }

  private pending = 0;
}
