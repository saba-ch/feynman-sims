import { Vec3 } from "./vec3";

/**
 * A small seeded random number generator (mulberry32).
 *
 * Math.random() gives a different run every time. A seed gives the same
 * "random" run every time, which makes tests and screenshots repeatable.
 */
export class Random {
  private state: number;

  constructor(seed = 1) {
    this.state = seed >>> 0;
  }

  /** Uniform number in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform number in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /**
   * A random direction in 3D: a unit vector that is equally likely to point
   * anywhere on the sphere. (Picking x, y, z each in [-1, 1] and normalizing
   * would favour the corners of the cube, so we pick a height and an angle.)
   */
  direction(): Vec3 {
    const z = this.range(-1, 1);
    const phi = this.range(0, 2 * Math.PI);
    const r = Math.sqrt(1 - z * z);
    return new Vec3(r * Math.cos(phi), r * Math.sin(phi), z);
  }

  /** A number from the bell curve (normal distribution) with mean 0 and spread 1 (Box-Muller). */
  gaussian(): number {
    const u = 1 - this.next(); // in (0, 1], so log(u) is finite
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.next());
  }
}
