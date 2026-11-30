// A small seeded random number generator (mulberry32) and the few helpers built on it. Every island,
// cavern, ember pool and shard spawn is laid out from one seed, so a screenshot scene and a retried
// run are always the same picture.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A whole number in [lo, hi], both ends included. */
export function between(random, lo, hi) {
  return lo + Math.floor(random() * (hi - lo + 1));
}

/** A real number in [lo, hi). */
export function range(random, lo, hi) {
  return lo + random() * (hi - lo);
}

/** One element of a non-empty array. */
export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}

/**
 * Smooth two-dimensional value noise on a wrapping `cells` x `cells` grid, from the same generator:
 * the island outlines and their surfaces are lumpy but never noisy cell by cell.
 */
export function makeNoise(random, cells) {
  const grid = new Float32Array(cells * cells);
  for (let i = 0; i < grid.length; i += 1) grid[i] = random();
  const at = (x, y) => grid[(((y % cells) + cells) % cells) * cells + (((x % cells) + cells) % cells)];
  return function noise(u, v) {
    const x = ((u % 1) + 1) % 1 * cells;
    const y = ((v % 1) + 1) % 1 * cells;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = x - x0;
    const ty = y - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0);
    const b = at(x0 + 1, y0);
    const c = at(x0, y0 + 1);
    const d = at(x0 + 1, y0 + 1);
    const top = a + (b - a) * sx;
    const bottom = c + (d - c) * sx;
    return top + (bottom - top) * sy;
  };
}
