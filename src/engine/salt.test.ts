import { describe, expect, it } from "vitest";
import { KIND, MolecularSystem, WATER } from "./molecules";
import { SALT_SPACING, addSaltCrystal, saltPieces, watersTouchingIons } from "./salt";
import { Vec3 } from "./vec3";

describe("salt", () => {
  it("stacks + and - ions like a chessboard, and a crystal holds together", () => {
    const sys = new MolecularSystem([3, 3, 3], 0.8);
    addSaltCrystal(sys, 3, new Vec3(1.5, 1.5, 1.5));
    expect(sys.bodies.length).toBe(27);
    // Every pair of nearest neighbours is one of each kind.
    for (const a of sys.bodies)
      for (const b of sys.bodies)
        if (a !== b && a.position.sub(b.position).length() < SALT_SPACING * 1.01) expect(a.kind).not.toBe(b.kind);
    // The crystal holds together: its energy is far below zero (the + - pulls win).
    expect(sys.potentialEnergy()).toBeLessThan(-5000); // kJ/mol; two lone ions far apart would be 0
    expect(saltPieces(sys).inCrystal.every(Boolean)).toBe(true);
  });

  it("counts an ion that has left the crystal, and the water touching it", () => {
    const sys = new MolecularSystem([4, 4, 4], 0.8);
    addSaltCrystal(sys, 2, new Vec3(1, 1, 1));
    const lonely = sys.bodies.find((b) => b.kind === KIND.sodium)!;
    lonely.position.set(3, 3, 3);
    const { ions, inCrystal } = saltPieces(sys);
    expect(inCrystal.filter((x) => !x).length).toBe(1);
    expect(inCrystal[ions.indexOf(lonely)]).toBe(false);
    sys.add(WATER, new Vec3(3.28, 3, 3)); // oxygen 0.28 nm from the sodium
    sys.add(WATER, new Vec3(3.6, 3.6, 3.6)); // too far
    expect([...watersTouchingIons(sys)]).toEqual([sys.molecules.length - 2]);
  });
});
