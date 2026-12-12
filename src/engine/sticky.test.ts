// Tests for chapter 1 part 2: the force between atoms, the neighbour grid,
// velocity Verlet and the thermostat. `npm test`.
import { describe, expect, test } from "vitest";
import {
  Random, Vec3, VelocityVerlet, World, applyThermostat, bounceInBox, createBody, euler, forEachClosePair,
  kineticEnergy, lennardJonesEnergy, lennardJonesForces, ljPairEnergy, ljPairForce, temperatureOf,
  type Body, type Integrator, type LennardJones,
} from "./index";

const lj: LennardJones = { epsilon: 1, sigma: 1, cutoff: 2.5, half: 50 };

/** A loose cluster of atoms at least `spacing` apart, moving slowly in random directions. */
function cluster(n: number, spacing: number, speed: number, seed = 5): Body[] {
  const r = new Random(seed);
  const side = Math.ceil(Math.cbrt(n));
  const bodies: Body[] = [];
  for (let i = 0; i < n; i++) {
    const x = i % side, y = Math.floor(i / side) % side, z = Math.floor(i / side / side);
    bodies.push(createBody({
      id: String(i),
      position: new Vec3(x, y, z).scale(spacing).add(r.direction().scale(0.05)),
      velocity: r.direction().scale(speed),
    }));
  }
  return bodies;
}

describe("Lennard-Jones force", () => {
  test("zero at 2^(1/6) sigma, pushes closer in, pulls farther out", () => {
    const rMin = 2 ** (1 / 6);
    expect(ljPairForce(lj, rMin)).toBeCloseTo(0, 12);
    expect(ljPairForce(lj, 0.95)).toBeGreaterThan(0);
    expect(ljPairForce(lj, 1.5)).toBeLessThan(0);
    expect(ljPairForce(lj, 3)).toBe(0);
  });
  test("force is minus the slope of the energy", () => {
    for (const r of [0.95, 1.1, 1.3, 2]) {
      const h = 1e-6;
      const slope = (ljPairEnergy(lj, r + h) - ljPairEnergy(lj, r - h)) / (2 * h);
      expect(ljPairForce(lj, r)).toBeCloseTo(-slope, 5);
    }
  });
});

describe("neighbour grid", () => {
  test("finds exactly the same close pairs as checking every pair", () => {
    const r = new Random(9);
    const half = 6;
    const bodies = Array.from({ length: 300 }, (_, i) =>
      createBody({ id: String(i), position: new Vec3(r.range(-half, half), r.range(-half, half), r.range(-half, half)) }));
    const fromGrid = new Set<string>();
    forEachClosePair(bodies, 2.5, half, (i, j) => fromGrid.add(`${i}-${j}`));
    const brute = new Set<string>();
    for (let i = 0; i < bodies.length; i++)
      for (let j = i + 1; j < bodies.length; j++)
        if (bodies[i].position.sub(bodies[j].position).length() < 2.5) brute.add(`${i}-${j}`);
    expect(fromGrid).toEqual(brute);
  });
});

function run(integrator: Integrator, steps: number) {
  const bodies = cluster(64, 1.15, 0.5);
  const forces = lennardJonesForces(lj);
  const w = new World(bodies, integrator, forces, 0.005);
  const energy = () => kineticEnergy(bodies) + lennardJonesEnergy(lj, bodies);
  const e0 = energy();
  for (let i = 0; i < steps; i++) w.step();
  return { bodies, drift: Math.abs(energy() - e0) / Math.abs(e0) };
}

describe("atoms that stick, no walls", () => {
  test("total momentum stays zero: every push has an equal and opposite push", () => {
    const { bodies } = run(new VelocityVerlet(), 2000);
    let p = Vec3.zero();
    const p0 = cluster(64, 1.15, 0.5).reduce((s, b) => s.add(b.velocity), Vec3.zero());
    for (const b of bodies) p = p.add(b.velocity);
    expect(p.sub(p0).length()).toBeLessThan(1e-9);
  });
  test("velocity Verlet keeps total energy steady; Euler lets it climb", () => {
    const verlet = run(new VelocityVerlet(), 2000).drift;
    const eul = run(euler, 2000).drift;
    expect(verlet).toBeLessThan(0.01);
    expect(eul).toBeGreaterThan(10 * verlet);
  });
});

describe("thermostat", () => {
  test("brings a box of atoms to the target temperature", () => {
    const half = 6;
    const bodies = cluster(125, 1.5, 0.3).map((b) => ((b.position = b.position.sub(new Vec3(3, 3, 3))), b));
    const forces = lennardJonesForces({ ...lj, half });
    const w = new World(bodies, new VelocityVerlet(), forces, 0.005);
    w.afterStep = (world) => {
      bounceInBox(world.bodies, half);
      applyThermostat(world.bodies, 1.2, world.dt, 0.5);
    };
    for (let i = 0; i < 4000; i++) w.step();
    expect(temperatureOf(bodies)).toBeGreaterThan(1.0);
    expect(temperatureOf(bodies)).toBeLessThan(1.4);
  });
});
