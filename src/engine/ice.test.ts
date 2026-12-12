import { describe, expect, it } from "vitest";
import { ICE_A, ICE_C, iceCrystal } from "./ice";

describe("iceCrystal", () => {
  const { size, waters } = iceCrystal(3, 2, 2);
  const L = size;
  const gap = (a: number[], b: number[]) => {
    const d = a.map((v, k) => {
      const x = b[k] - v;
      return x - L[k] * Math.round(x / L[k]);
    });
    return Math.hypot(...d);
  };

  it("fills 8 molecules per repeating box, at ice's size", () => {
    expect(waters.length).toBe(3 * 2 * 2 * 8);
    expect(size[0]).toBeCloseTo(3 * ICE_A);
    expect(size[1]).toBeCloseTo(2 * Math.sqrt(3) * ICE_A);
    expect(size[2]).toBeCloseTo(2 * ICE_C);
  });

  it("gives every oxygen 4 neighbours 0.275 nm away", () => {
    for (const w of waters) {
      const near = waters.filter((v) => v !== w && gap(w.O, v.O) < 0.3);
      expect(near.length).toBe(4);
      for (const v of near) expect(gap(w.O, v.O)).toBeCloseTo(0.2755, 2);
    }
  });

  it("follows the ice rules: water's shape, and exactly one hydrogen on each link", () => {
    for (const w of waters) {
      expect(gap(w.O, w.H1)).toBeCloseTo(0.1, 6);
      expect(gap(w.O, w.H2)).toBeCloseTo(0.1, 6);
      expect(gap(w.H1, w.H2)).toBeCloseTo(0.1633, 3); // 109.47 degrees
    }
    // Every hydrogen sits on a link: about 0.1 nm from its own oxygen and
    // 0.18 nm from one other oxygen. Each link gets exactly one.
    const onLink = new Map<string, number>();
    waters.forEach((w, i) => {
      for (const H of [w.H1, w.H2]) {
        const j = waters.findIndex((v, k) => k !== i && gap(v.O, H) < 0.2);
        expect(j).toBeGreaterThanOrEqual(0);
        const key = [Math.min(i, j), Math.max(i, j)].join("-");
        onLink.set(key, (onLink.get(key) ?? 0) + 1);
      }
    });
    expect(onLink.size).toBe(2 * waters.length); // 4 links per oxygen, each shared by 2
    for (const count of onLink.values()) expect(count).toBe(1);
  });
});
