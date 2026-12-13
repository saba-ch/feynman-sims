import { describe, expect, test } from "vitest";
import { Atoms, crystal, spreadOut } from "./physics";
import { GAS, Measures, SAMPLE, SOLID, classify } from "./measure";

/** Run `tau` of time, sampling the measures as the page does. */
function run(a: Atoms, m: Measures, tau: number, each?: () => void) {
  let next = a.time + SAMPLE;
  const end = a.time + tau;
  while (a.time < end) {
    a.step(0.005);
    each?.();
    if (a.time >= next) { m.sample(a); next += SAMPLE; }
  }
}

describe("10 · solid, liquid, gas", () => {
  test("with the heater off, total energy stays the same", () => {
    const a = crystal(10, 8, 40, 30, 0.3);
    const e0 = a.energy();
    for (let s = 0; s < 4000; s++) a.step(0.005);
    expect(Math.abs(a.energy() - e0) / a.n).toBeLessThan(0.01);
  });

  test("the heater adds exactly the heat it reports, and energy goes up by that much", () => {
    const a = crystal(10, 8, 40, 30, 0.2);
    const e0 = a.energy();
    for (let s = 0; s < 4000; s++) { a.step(0.005); a.addHeat(0.004 * a.n * 0.005); }
    expect(a.heatAdded).toBeCloseTo(0.004 * a.n * 0.005 * 4000, 6);
    expect(Math.abs(a.energy() - e0 - a.heatAdded) / a.n).toBeLessThan(0.01);
  });

  test("a cold crystal is labelled solid, a hot spread-out gas is labelled gas", () => {
    const cold = crystal(10, 8, 40, 30, 0.1);
    const mc = new Measures(cold);
    run(cold, mc, 10);
    expect(mc.counts()[SOLID]).toBeGreaterThan(0.9 * cold.n);

    const hot = new Atoms(80, 40, 30);
    spreadOut(hot, 1.5);
    const mh = new Measures(hot);
    run(hot, mh, 10);
    expect(mh.counts()[GAS]).toBeGreaterThan(0.8 * hot.n);
  });

  test("holding a temperature gets there", () => {
    const a = crystal(10, 8, 40, 30, 0.1);
    const m = new Measures(a);
    let sum = 0, count = 0;
    run(a, m, 60, () => { a.holdTemperature(0.3, 0.005); if (a.time > 30) { sum += a.temperature(); count++; } });
    expect(sum / count).toBeCloseTo(0.3, 1);
  });

  test("the labelling rule", () => {
    expect(classify(6, 0.1, 0.9)).toBe(SOLID);
    expect(classify(0.3, 5, 0)).toBe(GAS);
    expect(classify(4.5, 1.2, 0.3)).not.toBe(SOLID);
  });
});
