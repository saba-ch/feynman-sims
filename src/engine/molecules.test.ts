// Tests for chapter 1 section 1-3: real molecules (water, nitrogen, oxygen),
// rigid bonds, wrapping sides and the evaporation counter. `npm test`.
import { describe, expect, test } from "vitest";
import {
  EvaporationCounter, MolecularSystem, findClusters, N2, O2, type Molecule, Random, RattleVerlet, Vec3, WATER, World, forEachClosePairIn, randomRotation,
} from "./index";

/** A small loose box of water with a few air molecules, like the evaporation sim but smaller. */
function smallSystem(wrap: boolean, seed = 5): MolecularSystem {
  const rnd = new Random(seed);
  const sys = new MolecularSystem([2.4, 4, 2.4], 0.8);
  sys.periodicSides = wrap;
  for (let k = 0; k < 48; k++) {
    const x = k % 4, z = Math.floor(k / 4) % 4, y = Math.floor(k / 16);
    sys.add(WATER, new Vec3(0.3 + x * 0.6, 0.3 + y * 0.45, 0.3 + z * 0.6), randomRotation(rnd));
  }
  for (let k = 0; k < 6; k++) sys.add(k % 3 ? N2 : O2, new Vec3(0.4 + k * 0.3, 2.5 + (k % 2) * 0.6, 0.6 + (k % 3) * 0.6), randomRotation(rnd));
  sys.thermalize(sys.molecules, 300, rnd);
  return sys;
}

describe("molecular forces", () => {
  for (const wrap of [false, true]) {
    test(`each force is minus the slope of the energy (${wrap ? "wrapping sides" : "walls"})`, () => {
      const sys = smallSystem(wrap);
      // Put one molecule across the wrap line so that case gets checked too.
      if (wrap) for (const b of sys.atomsOf(sys.molecules[0])) b.position.set(b.position.x - 0.32, b.position.y, b.position.z);
      const acc = sys.forces()(sys.bodies, 0);
      const h = 1e-6;
      for (const i of [0, 1, 2, 5, 40, 100, 144, 150]) {
        const p = sys.bodies[i].position;
        for (const axis of ["x", "y", "z"] as const) {
          const v0 = p[axis];
          p[axis] = v0 + h; const up = sys.potentialEnergy();
          p[axis] = v0 - h; const down = sys.potentialEnergy();
          p[axis] = v0;
          const numeric = -(up - down) / (2 * h);
          const analytic = acc[i][axis] * sys.bodies[i].mass;
          expect(Math.abs(numeric - analytic)).toBeLessThan(1e-3 * Math.max(1, Math.abs(numeric)));
        }
      }
    });
  }

  test("with wrapping sides, molecules on opposite edges feel each other", () => {
    const sys = new MolecularSystem([2.4, 3, 2.4], 0.8);
    sys.periodicSides = true;
    sys.add(N2, new Vec3(0.05, 1, 1));
    sys.add(N2, new Vec3(2.25, 1, 1)); // 0.2 nm apart the short way round: they should push apart
    const acc = sys.forces()(sys.bodies, 0);
    expect(acc[0].x).toBeGreaterThan(0); // the other one's copy sits just to its left, so it is pushed right
    expect(acc[2].x).toBeLessThan(0);
  });

  test("the neighbour search finds pairs across a wrapping side, and only once", () => {
    const sys = new MolecularSystem([2.4, 3, 2.4], 0.8);
    sys.add(N2, new Vec3(0.1, 1, 1));
    sys.add(N2, new Vec3(2.3, 1, 1));
    const pairs: string[] = [];
    forEachClosePairIn(sys.bodies, 0.5, [0, 0, 0], sys.size, (i, j) => pairs.push(`${i}-${j}`), [true, false, true]);
    const across = pairs.filter((p) => p === "0-2" || p === "0-3" || p === "1-2" || p === "1-3");
    expect(across.length).toBeGreaterThan(0);
    expect(new Set(pairs).size).toBe(pairs.length);
  });
});

describe("rigid molecules with RATTLE", () => {
  test("bonds keep their length and total energy stays constant (no thermostat)", () => {
    const sys = smallSystem(true);
    const w = new World(sys.bodies, new RattleVerlet(() => sys.constraints), sys.forces(), 0.002);
    w.afterStep = () => sys.wrap();
    const energy = () => sys.potentialEnergy() + sys.kineticEnergy();
    for (let k = 0; k < 200; k++) w.step(); // settle the rough start
    const e0 = energy();
    let worstBond = 0;
    for (let k = 0; k < 1000; k++) {
      w.step();
      if (k % 50 === 0)
        for (const c of sys.constraints) {
          const d = sys.bodies[c.a].position.sub(sys.bodies[c.b].position).length();
          worstBond = Math.max(worstBond, Math.abs(d - c.length) / c.length);
        }
    }
    expect(worstBond).toBeLessThan(1e-5);
    // 2 ps of 54 molecules: drift under 2% of the typical kinetic energy.
    expect(Math.abs(energy() - e0)).toBeLessThan(0.02 * sys.kineticEnergy());
  });

  test("wrap moves whole molecules back into the box", () => {
    const sys = new MolecularSystem([2.4, 3, 2.4], 0.8);
    sys.periodicSides = true;
    const m = sys.add(WATER, new Vec3(-0.05, 1, 2.5));
    sys.wrap();
    const o = sys.bodies[m.first].position;
    expect(o.x).toBeCloseTo(2.35, 6);
    expect(o.z).toBeCloseTo(0.1, 6);
    for (const b of sys.atomsOf(m)) expect(b.position.sub(o).length()).toBeLessThan(0.2);
  });
});

describe("evaporation counter", () => {
  test("counts a molecule leaving the water and coming back", () => {
    const sys = new MolecularSystem([2.4, 5, 2.4], 0.8);
    sys.periodicSides = true;
    const ms: Molecule[] = [];
    for (let k = 0; k < 27; k++) ms.push(sys.add(WATER, new Vec3(0.5 + (k % 3) * 0.3, 0.3 + Math.floor(k / 9) * 0.3, 0.5 + (Math.floor(k / 3) % 3) * 0.3)));
    const counter = new EvaporationCounter(sys);
    expect(counter.update().inAir.length).toBe(0);
    const shift = (dy: number) => { for (const b of sys.atomsOf(ms[26])) b.position.set(b.position.x, b.position.y + dy, b.position.z); };
    shift(2); // far above the rest
    let s = counter.update();
    expect(counter.left).toBe(1);
    expect(s.inAir.length).toBe(1);
    shift(-2);
    s = counter.update();
    expect(counter.returned).toBe(1);
    expect(s.inAir.length).toBe(0);
  });
});

describe("drop and steam (section 1-2)", () => {
  test("findClusters puts touching waters together and a far one on its own", () => {
    const sys = new MolecularSystem([5, 5, 5], 0.8);
    sys.add(WATER, new Vec3(2, 2, 2));
    sys.add(WATER, new Vec3(2.3, 2, 2)); // O-O 0.3 nm: touching
    sys.add(WATER, new Vec3(2.6, 2, 2)); // touches the second one, so the same cluster
    sys.add(WATER, new Vec3(4, 4, 4)); // far away: steam
    const { size, id } = findClusters(sys);
    expect(id[0]).toBe(id[1]);
    expect(id[1]).toBe(id[2]);
    expect(id[3]).not.toBe(id[0]);
    expect(size[id[0]]).toBe(3);
    expect(size[id[3]]).toBe(1);
  });

  test("turning the charges off removes the electric pull between waters", () => {
    const sys = new MolecularSystem([5, 5, 5], 0.8);
    sys.glassStickiness = 0;
    sys.add(WATER, new Vec3(2, 2.5, 2.5));
    sys.add(WATER, new Vec3(2.3, 2.5, 2.5));
    const withPull = sys.potentialEnergy();
    sys.chargeScale = 0;
    const withoutPull = sys.potentialEnergy();
    // Only the small Lennard-Jones part is left, so the energy changes a lot.
    expect(Math.abs(withPull - withoutPull)).toBeGreaterThan(1);
    sys.chargeScale = 1;
    expect(sys.potentialEnergy()).toBeCloseTo(withPull, 6);
  });
});

describe("pressure on the walls (section 1-2, the piston)", () => {
  test("ceilingPush and wallPush add up each atom's push on the walls", () => {
    const sys = new MolecularSystem([2, 2, 2], 0.8);
    sys.glassStickiness = 0;
    // An N2 standing upright with its top atom 0.02 nm inside the ceiling's reach.
    const gap = MolecularSystem.wallGap;
    const m = sys.add(N2, new Vec3(1, 2 - gap + 0.02 - 0.055, 1), [Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
    sys.forces()(sys.bodies, 0);
    const top = Math.max(...sys.atomsOf(m).map((b) => b.position.y));
    const expected = 20000 * (top - (2 - gap));
    expect(sys.ceilingPush).toBeCloseTo(expected, 6);
    expect(sys.wallPush).toBeCloseTo(expected, 6);
    expect(expected).toBeGreaterThan(0);
  });
});
