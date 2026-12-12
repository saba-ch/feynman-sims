import type { Body } from "./body";

/**
 * Finds every pair of bodies closer than `cutoff`, without checking all pairs.
 *
 * Checking every pair costs N^2 / 2 distance checks: 500 atoms is 125,000
 * checks, 240 times a second. But a force with a cutoff only cares about
 * close neighbours. So we chop space into cubes ("cells") at least `cutoff`
 * wide, drop each body into its cell, and only compare bodies in the same or
 * touching cells. Then the cost grows like N instead of N^2.
 *
 * Bodies must lie inside the box from -half to +half on every axis
 * (anything outside is clamped into the edge cells, which is still correct,
 * just slower).
 */
export function forEachClosePair(
  bodies: readonly Body[],
  cutoff: number,
  half: number,
  visit: (i: number, j: number, dx: number, dy: number, dz: number, r2: number) => void,
): void {
  const n = bodies.length;
  const cellsPerSide = Math.max(1, Math.floor((2 * half) / cutoff));
  const cellSize = (2 * half) / cellsPerSide;
  const cellCount = cellsPerSide ** 3;

  // A linked list per cell, stored in two flat arrays (fast, no allocations
  // per body): head[cell] is the first body in that cell, next[body] the one after.
  const head = new Int32Array(cellCount).fill(-1);
  const next = new Int32Array(n);
  const cellOf = (v: number) => Math.min(cellsPerSide - 1, Math.max(0, Math.floor((v + half) / cellSize)));
  const cx = new Int32Array(n), cy = new Int32Array(n), cz = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const p = bodies[i].position;
    cx[i] = cellOf(p.x); cy[i] = cellOf(p.y); cz[i] = cellOf(p.z);
    const c = (cx[i] * cellsPerSide + cy[i]) * cellsPerSide + cz[i];
    next[i] = head[c];
    head[c] = i;
  }

  const cutoff2 = cutoff * cutoff;
  for (let i = 0; i < n; i++) {
    const pi = bodies[i].position;
    // Look in the 3 x 3 x 3 block of cells around body i.
    for (let ox = -1; ox <= 1; ox++) {
      const x = cx[i] + ox;
      if (x < 0 || x >= cellsPerSide) continue;
      for (let oy = -1; oy <= 1; oy++) {
        const y = cy[i] + oy;
        if (y < 0 || y >= cellsPerSide) continue;
        for (let oz = -1; oz <= 1; oz++) {
          const z = cz[i] + oz;
          if (z < 0 || z >= cellsPerSide) continue;
          for (let j = head[(x * cellsPerSide + y) * cellsPerSide + z]; j !== -1; j = next[j]) {
            if (j <= i) continue; // visit each pair once
            const pj = bodies[j].position;
            const dx = pj.x - pi.x, dy = pj.y - pi.y, dz = pj.z - pi.z;
            const r2 = dx * dx + dy * dy + dz * dz;
            if (r2 < cutoff2) visit(i, j, dx, dy, dz, r2);
          }
        }
      }
    }
  }
}
