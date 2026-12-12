import { describe, expect, it } from "vitest";
import { ATOM_KINDS, KIND, MolecularSystem, N2, freedoms } from "./molecules";
import { Random } from "./random";
import { RattleVerlet } from "./rattle";
import { IRONE, IRONE_BONDS } from "./violets";
import { Vec3 } from "./vec3";
import { World } from "./world";

describe("the smell of violets", () => {
  it("alpha-irone: 14 carbons and an oxygen, the mass of C14H22O, bonds of real lengths", () => {
    const kinds = IRONE.atoms.map((a) => a.kind);
    expect(kinds.filter((k) => k === KIND.oKetone).length).toBe(1);
    expect(kinds.length).toBe(15);
    const mass = kinds.reduce((s, k) => s + ATOM_KINDS[k].mass, 0);
    expect(mass).toBeCloseTo(14 * 12.011 + 22 * 1.008 + 15.999, 0); // 206 amu
    for (const [a, b] of IRONE_BONDS) {
      const d = Math.hypot(...IRONE.atoms[a].at.map((v, k) => v - IRONE.atoms[b].at[k]));
      expect(d).toBeGreaterThan(0.12); // C=O is 0.122 nm
      expect(d).toBeLessThan(0.16); // C-C is 0.154 nm
    }
    expect(freedoms(IRONE)).toBe(6); // rigid: 3 ways to move, 3 to turn
  });

  it("stays rigid, settles its rods in a few rounds, and keeps its energy", () => {
    const sys = new MolecularSystem([6, 6, 6], 1.0);
    const m = sys.add(IRONE, new Vec3(3, 3, 3));
    sys.thermalize([m], 300, new Random(1));
    const integrator = new RattleVerlet(() => sys.constraints);
    const world = new World(sys.bodies, integrator, sys.forces(), 0.002);
    world.step();
    const ke = sys.kineticEnergy();
    let rounds = 0;
    for (let s = 0; s < 1000; s++) { world.step(); rounds = Math.max(rounds, integrator.lastIterations); }
    expect(rounds).toBeLessThan(15);
    expect(sys.kineticEnergy()).toBeCloseTo(ke, 2);
    for (const c of sys.constraints) expect(sys.bodies[c.a].position.sub(sys.bodies[c.b].position).length()).toBeCloseTo(c.length, 5);
  });

  it("with wrapping sides, a new molecule can't be put right across the edge from another", () => {
    const sys = new MolecularSystem([3, 3, 3], 0.8);
    sys.periodicSides = true;
    sys.add(N2, new Vec3(0.1, 1.5, 1.5));
    // 2.95 is 0.15 nm from 0.1 across the wrapped side: too close.
    expect(sys.addRandomlyTurned(N2, new Vec3(2.95, 1.5, 1.5), new Random(2), 0.3)).toBeNull();
    expect(sys.addRandomlyTurned(N2, new Vec3(1.5, 1.5, 1.5), new Random(2), 0.3)).not.toBeNull();
  });

  it("molecules told to pass through each other feel nothing from each other", () => {
    const sys = new MolecularSystem([4, 4, 4], 1.0);
    sys.add(IRONE, new Vec3(1.6, 2, 2));
    sys.add(IRONE, new Vec3(2.5, 2, 2));
    expect(Math.abs(sys.potentialEnergy())).toBeGreaterThan(0.1);
    sys.letPassThroughEachOther(IRONE);
    expect(sys.potentialEnergy()).toBe(0);
  });
});
