import { describe, expect, it } from "vitest";
import { Burner, addCoal, coalSize } from "./burning";
import { COAL, MolecularSystem, O2 } from "./molecules";
import { Vec3 } from "./vec3";

/** A flat piece of coal with one O2 molecule just above it, moving down at `vy` nm/ps. */
function coalAndOxygen(vy: number) {
  const [X, Z] = coalSize(4, 4);
  const sys = new MolecularSystem([X, 3, Z], 1.0);
  sys.periodicSides = true;
  const top = addCoal(sys, 4, 4, 1, 0.3);
  const o2 = sys.add(O2, new Vec3(X / 2, top + 0.4, Z / 2));
  for (const atom of sys.atomsOf(o2)) atom.velocity.set(0, vy, 0);
  return sys;
}

describe("burning", () => {
  it("lays carbon out like graphite: 4 atoms per repeat, 0.142 nm apart", () => {
    const sys = new MolecularSystem([2, 2, 2], 0.8);
    addCoal(sys, 2, 2, 1, 0.3);
    expect(sys.bodies.length).toBe(16);
    const a = sys.bodies[0].position;
    const nearest = Math.min(...sys.bodies.slice(1).map((b) => b.position.sub(a).length()));
    expect(nearest).toBeCloseTo(0.142, 3);
  });

  it("a slow oxygen molecule bounces off", () => {
    const sys = coalAndOxygen(-0.5); // 4 kJ/mol toward the coal, under the 20 barrier
    const burner = new Burner(sys, { barrier: 20, heat: 221 });
    expect(burner.check()).toBe(0);
    expect(burner.bounces).toBe(1);
    expect(burner.check()).toBe(0); // the same arrival isn't judged twice
    expect(burner.bounces).toBe(1);
  });

  it("a fast one burns: O2 + 2 C -> 2 CO, and 221 kJ/mol goes into speed", () => {
    const sys = coalAndOxygen(-2); // 64 kJ/mol toward the coal
    const coalBefore = sys.molecules.filter((m) => m.recipe === COAL).length;
    const keBefore = sys.kineticEnergy();
    const burner = new Burner(sys, { barrier: 20, heat: 221 });
    expect(burner.check()).toBe(1);
    expect(sys.molecules.filter((m) => m.recipe.name === "O2").length).toBe(0);
    expect(sys.molecules.filter((m) => m.recipe.name === "CO").length).toBe(2);
    expect(sys.molecules.filter((m) => m.recipe === COAL).length).toBe(coalBefore - 2);
    expect(sys.kineticEnergy() - keBefore).toBeCloseTo(221, 6);
  });
});
