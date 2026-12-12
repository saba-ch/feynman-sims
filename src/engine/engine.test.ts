// Tests for the engine: `npm test`. Each one checks a piece of physics that
// should always hold, so a bug shows up as a broken law, not a weird picture.
import { describe, expect, test } from "vitest";
import { Random, Vec3, World, bounceInBox, createBody, euler, kineticEnergy, type Body } from "./index";

const noForces = (bodies: readonly Body[]) => bodies.map(() => Vec3.zero());

function gas(count: number, half: number, seed = 7): Body[] {
  const r = new Random(seed);
  return Array.from({ length: count }, (_, i) =>
    createBody({
      id: String(i),
      radius: 0.04,
      position: new Vec3(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).scale(half * 0.9),
      velocity: r.direction().scale(r.range(0.5, 1.5)),
    }),
  );
}

describe("Vec3", () => {
  test("adds, scales and measures length", () => {
    const v = new Vec3(1, 2, 2);
    expect(v.length()).toBe(3);
    expect(v.add(new Vec3(1, 0, 0)).scale(2)).toEqual(new Vec3(4, 4, 4));
  });
  test("cross product of x and y is z", () => {
    expect(new Vec3(1, 0, 0).cross(new Vec3(0, 1, 0))).toEqual(new Vec3(0, 0, 1));
  });
});

describe("Random", () => {
  test("directions are unit vectors with no favourite direction", () => {
    const r = new Random(3);
    let sum = Vec3.zero();
    for (let i = 0; i < 20000; i++) {
      const d = r.direction();
      expect(d.length()).toBeCloseTo(1, 12);
      sum = sum.add(d);
    }
    expect(sum.scale(1 / 20000).length()).toBeLessThan(0.02);
  });
});

describe("World and Euler", () => {
  test("one second of real time is 240 fixed steps, whatever the frame rate", () => {
    const w = new World([], euler, noForces, 1 / 240);
    let steps = 0;
    for (let i = 0; i < 60; i++) steps += w.advance(1 / 60);
    expect(steps).toBe(240);
    expect(w.time).toBeCloseTo(1, 9);
  });
  test("with no forces a body moves in a straight line at constant speed", () => {
    const b = createBody({ id: "a", velocity: new Vec3(1, -2, 0.5) });
    const w = new World([b], euler, noForces, 0.01);
    for (let i = 0; i < 100; i++) w.step();
    expect(b.position.x).toBeCloseTo(1, 9);
    expect(b.position.y).toBeCloseTo(-2, 9);
    expect(b.position.z).toBeCloseTo(0.5, 9);
  });
});

describe("bounceInBox", () => {
  test("a head-on hit flips the velocity and pushes the wall with 2 m v", () => {
    const b = createBody({ id: "a", mass: 3, radius: 0, position: new Vec3(1.01, 0, 0), velocity: new Vec3(2, 0, 0) });
    const { hits, impulse } = bounceInBox([b], 1);
    expect(hits).toBe(1);
    expect(impulse).toBe(12);
    expect(b.velocity.x).toBe(-2);
    expect(b.position.x).toBeLessThanOrEqual(1);
  });

  test("atoms stay inside and walls don't change their energy", () => {
    const half = 1;
    const bodies = gas(200, half);
    const w = new World(bodies, euler, noForces, 1 / 240);
    w.afterStep = () => bounceInBox(w.bodies, half);
    const before = kineticEnergy(bodies);
    for (let i = 0; i < 240 * 10; i++) w.step();
    expect(kineticEnergy(bodies)).toBeCloseTo(before, 9);
    for (const b of bodies) {
      for (const axis of ["x", "y", "z"] as const) expect(Math.abs(b.position[axis])).toBeLessThanOrEqual(half);
    }
  });

  test("pressure from wall hits matches pressure x volume = 2/3 x kinetic energy", () => {
    const half = 1;
    const bodies = gas(500, half);
    const w = new World(bodies, euler, noForces, 1 / 240);
    let impulse = 0;
    w.afterStep = () => (impulse += bounceInBox(w.bodies, half).impulse);
    const seconds = 20;
    for (let i = 0; i < 240 * seconds; i++) w.step();
    const side = 2 * half;
    const measured = impulse / seconds / (6 * side * side);
    const predicted = ((2 / 3) * kineticEnergy(bodies)) / side ** 3;
    expect(Math.abs(measured / predicted - 1)).toBeLessThan(0.05);
  });
});
