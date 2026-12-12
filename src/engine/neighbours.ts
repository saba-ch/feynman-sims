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
  forEachClosePairIn(bodies, cutoff, [-half, -half, -half], [half, half, half], visit);
}

/**
 * The same search for any box-shaped region from `min` to `max` (it doesn't
 * have to be a cube: the water sims use a tall box, like a glass).
 *
 * `periodic` says which directions wrap around: a body near the right edge is
 * then a neighbour of one near the left edge, and dx, dy, dz are the short way
 * round ("minimum image").
 */
export function forEachClosePairIn(
  bodies: readonly Body[],
  cutoff: number,
  min: readonly [number, number, number],
  max: readonly [number, number, number],
  visit: (i: number, j: number, dx: number, dy: number, dz: number, r2: number) => void,
  periodic: readonly [boolean, boolean, boolean] = [false, false, false],
): void {
  const n = bodies.length;
  const Lx = max[0] - min[0], Ly = max[1] - min[1], Lz = max[2] - min[2];
  // A wrapping direction needs at least 3 cells, or the cell on the left and
  // the cell on the right would be the same cell and pairs would be found twice.
  const cells = (L: number, wraps: boolean) => {
    const c = Math.max(1, Math.floor(L / cutoff));
    return wraps && c < 3 ? 1 : c;
  };
  const nx = cells(Lx, periodic[0]), ny = cells(Ly, periodic[1]), nz = cells(Lz, periodic[2]);
  const sx = (max[0] - min[0]) / nx, sy = (max[1] - min[1]) / ny, sz = (max[2] - min[2]) / nz;

  // A linked list per cell, stored in two flat arrays (fast, no allocations
  // per body): head[cell] is the first body in that cell, next[body] the one after.
  const head = new Int32Array(nx * ny * nz).fill(-1);
  const next = new Int32Array(n);
  const clamp = (v: number, cells: number) => (v < 0 ? 0 : v >= cells ? cells - 1 : v);
  const cx = new Int32Array(n), cy = new Int32Array(n), cz = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const p = bodies[i].position;
    cx[i] = clamp(Math.floor((p.x - min[0]) / sx), nx);
    cy[i] = clamp(Math.floor((p.y - min[1]) / sy), ny);
    cz[i] = clamp(Math.floor((p.z - min[2]) / sz), nz);
    const c = (cx[i] * ny + cy[i]) * nz + cz[i];
    next[i] = head[c];
    head[c] = i;
  }

  const cutoff2 = cutoff * cutoff;
  for (let i = 0; i < n; i++) {
    const pi = bodies[i].position;
    // Look in the 3 x 3 x 3 block of cells around body i.
    for (let ox = nx === 1 ? 0 : -1; ox <= (nx === 1 ? 0 : 1); ox++) {
      let x = cx[i] + ox;
      if (periodic[0]) x = (x + nx) % nx;
      else if (x < 0 || x >= nx) continue;
      for (let oy = ny === 1 ? 0 : -1; oy <= (ny === 1 ? 0 : 1); oy++) {
        let y = cy[i] + oy;
        if (periodic[1]) y = (y + ny) % ny;
        else if (y < 0 || y >= ny) continue;
        for (let oz = nz === 1 ? 0 : -1; oz <= (nz === 1 ? 0 : 1); oz++) {
          let z = cz[i] + oz;
          if (periodic[2]) z = (z + nz) % nz;
          else if (z < 0 || z >= nz) continue;
          for (let j = head[(x * ny + y) * nz + z]; j !== -1; j = next[j]) {
            if (j <= i) continue; // visit each pair once
            const pj = bodies[j].position;
            let dx = pj.x - pi.x, dy = pj.y - pi.y, dz = pj.z - pi.z;
            if (periodic[0]) dx -= Lx * Math.round(dx / Lx);
            if (periodic[1]) dy -= Ly * Math.round(dy / Ly);
            if (periodic[2]) dz -= Lz * Math.round(dz / Lz);
            const r2 = dx * dx + dy * dy + dz * dz;
            if (r2 < cutoff2) visit(i, j, dx, dy, dz, r2);
          }
        }
      }
    }
  }
}
