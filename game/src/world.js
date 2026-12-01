// The world: one 72 x 48 x 72 volume holding two mirrored islands, a low one to stand on and a high
// one to walk under, with a band of empty void between them. Every column of an island is filled from
// its outer face inward, the island's whole rim is the indestructible black rind, and the seed decides
// the outline, the surface height, the caverns and the ember pools. Nothing here knows about the
// player's gravity: blocks and grit always fall down.

import { AIR, TURF, CLAY, SLATE, GRIT, EMBER, RIND, WORLD, FALL_EVERY } from './config.js';
import { createRandom, between, makeNoise } from './random.js';

const { sx, sy, sz } = WORLD;
const LOW_LIMIT = Math.floor(sy / 2); // the low island lives below this row, the high one above it
const CENTER = sx / 2;

const index = (x, y, z) => x + sx * (z + sz * y);
const insideVolume = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createWorld(seed) {
  const data = new Uint8Array(sx * sy * sz);
  const state = { version: 0 };
  let gritClock = 0;
  let spawnCache = null;
  let airCache = null;

  function get(x, y, z) {
    if (!insideVolume(x, y, z)) return AIR;
    return data[index(x, y, z)];
  }

  function set(x, y, z, id) {
    if (!insideVolume(x, y, z)) return false;
    const i = index(x, y, z);
    if (data[i] === id) return false;
    data[i] = id;
    state.version += 1;
    return true;
  }

  function solid(x, y, z) {
    const b = get(x, y, z);
    return b !== AIR && b !== EMBER;
  }

  function opaque(x, y, z) {
    const b = get(x, y, z);
    return b !== AIR && b !== EMBER;
  }

  /** Dig one block out: rind never gives, and the block's id comes back for the inventory. */
  function dig(x, y, z) {
    const b = get(x, y, z);
    if (b === AIR || b === RIND) return AIR;
    set(x, y, z, AIR);
    return b;
  }

  /** Put a block in an empty cell. */
  function place(x, y, z, id) {
    if (get(x, y, z) !== AIR) return false;
    return set(x, y, z, id);
  }

  /** The highest solid block of the low island in this column, or -1. */
  function lowSurfaceAt(x, z) {
    for (let y = LOW_LIMIT - 1; y >= 0; y -= 1) if (solid(x, y, z)) return y;
    return -1;
  }

  /** The lowest solid block of the high island in this column, or -1: the ceiling's face. */
  function highSurfaceAt(x, z) {
    for (let y = LOW_LIMIT; y < sy; y += 1) if (solid(x, y, z)) return y;
    return -1;
  }

  /** Every column that can hold a shard: low island, two cells of air above, no rind or ember on top. */
  function surfaceSpawnPoints() {
    if (spawnCache !== null && spawnCache.version === state.version) return spawnCache.points;
    const points = [];
    for (let z = 3; z < sz - 3; z += 1) {
      for (let x = 3; x < sx - 3; x += 1) {
        const y = lowSurfaceAt(x, z);
        if (y < 5) continue;
        const top = get(x, y, z);
        if (top === RIND || top === EMBER) continue;
        if (get(x, y + 1, z) !== AIR || get(x, y + 2, z) !== AIR) continue;
        if (get(x, y + 1, z) === EMBER) continue;
        points.push({ x: x + 0.5, y: y + 1, z: z + 0.5 });
      }
    }
    spawnCache = { version: state.version, points };
    return points;
  }

  /** Every column of open air above the low island: where the flyers come in. */
  function airSpawnPoints() {
    if (airCache !== null && airCache.version === state.version) return airCache.points;
    const points = [];
    for (let z = 4; z < sz - 4; z += 2) {
      for (let x = 4; x < sx - 4; x += 2) {
        const ground = lowSurfaceAt(x, z);
        if (ground < 5) continue;
        for (let y = ground + 4; y <= ground + 7 && y < LOW_LIMIT - 2; y += 1) {
          if (get(x, y, z) === AIR && get(x, y + 1, z) === AIR) {
            points.push({ x: x + 0.5, y, z: z + 0.5 });
            break;
          }
        }
      }
    }
    airCache = { version: state.version, points };
    return points;
  }

  /**
   * Let the loose blocks fall one cell with the world's gravity, one step every 0.12 s, whatever the
   * player's own gravity is doing. Grit that comes to rest on ember hardens into slate.
   */
  function settleGrit(dt) {
    gritClock += dt;
    let moved = false;
    while (gritClock >= FALL_EVERY) {
      gritClock -= FALL_EVERY;
      for (let y = 1; y < sy; y += 1) {
        for (let z = 0; z < sz; z += 1) {
          for (let x = 0; x < sx; x += 1) {
            if (data[index(x, y, z)] !== GRIT) continue;
            const below = data[index(x, y - 1, z)];
            if (below === AIR) {
              data[index(x, y, z)] = AIR;
              data[index(x, y - 1, z)] = GRIT;
              moved = true;
            } else if (below === EMBER) {
              data[index(x, y, z)] = SLATE;
              moved = true;
            }
          }
        }
      }
    }
    if (moved) state.version += 1;
    return moved;
  }

  const world = {
    sx,
    sy,
    sz,
    seed,
    get width() {
      return sx;
    },
    get height() {
      return sy;
    },
    get depth() {
      return sz;
    },
    get,
    set,
    solid,
    opaque,
    dig,
    place,
    lowSurfaceAt,
    highSurfaceAt,
    surfaceSpawnPoints,
    airSpawnPoints,
    lowLimit: LOW_LIMIT,
    settleGrit,
    get version() {
      return state.version;
    },
  };

  generate(world);
  return world;
}

/** Build both islands, their shell, their caverns and their ember pools from the seed. */
function generate(world) {
  const rand = createRandom(world.seed);
  const shapeNoise = makeNoise(rand, 8);
  const heightNoise = makeNoise(rand, 8);
  const materialNoise = makeNoise(rand, 8);

  // The shared, lumpy outline of both islands; the low one hangs from it and the high one mirrors it.
  const inside = (x, z) => {
    const dx = (x + 0.5 - CENTER) / CENTER;
    const dz = (z + 0.5 - CENTER) / CENTER;
    const d = Math.sqrt(dx * dx + dz * dz);
    const n = shapeNoise(((x + 0.5) / sx) * 1.35 + 0.13, ((z + 0.5) / sz) * 1.35 + 0.37);
    return d < 0.66 + 0.16 * n;
  };

  const lowTop = new Int16Array(sx * sz).fill(-1);
  const highBottom = new Int16Array(sx * sz).fill(-1);

  for (let z = 0; z < sz; z += 1) {
    for (let x = 0; x < sx; x += 1) {
      if (!inside(x, z)) continue;
      const u = (x + 0.5) / sx;
      const v = (z + 0.5) / sz;
      const low = LOW_LIMIT - 8 + Math.min(4, Math.floor(heightNoise(u * 1.8 + 0.2, v * 1.8 + 0.6) * 5));
      const high = LOW_LIMIT + 4 + Math.min(4, Math.floor(heightNoise(u * 1.8 + 0.55, v * 1.8 + 0.15) * 5));
      lowTop[z * sx + x] = low;
      highBottom[z * sx + x] = high;

      for (let y = 0; y <= low; y += 1) {
        const depth = low - y;
        let id;
        if (depth === 0) id = TURF;
        else if (depth <= 2) id = CLAY;
        else id = materialNoise(u * 6.2 + 0.4, v * 6.2 + 0.9) > 0.58 ? SLATE : CLAY;
        if (y === 0) id = RIND;
        world.set(x, y, z, id);
      }

      for (let y = high; y < sy; y += 1) {
        const depth = y - high;
        let id;
        if (depth === 0) id = TURF;
        else if (depth <= 2) id = CLAY;
        else id = materialNoise(u * 6.2 + 0.4, v * 6.2 + 0.9) > 0.58 ? SLATE : CLAY;
        if (y === sy - 1) id = RIND;
        world.set(x, y, z, id);
      }
    }
  }

  // The shell: the outer ring of each island and the two outer slabs of the world become the black,
  // unbreakable rind. The interior of the ring stays white, so the islands read as paper with a black
  // border rather than as black masses.
  const hull = new Uint8Array(sx * sz);
  for (let z = 0; z < sz; z += 1) {
    for (let x = 0; x < sx; x += 1) {
      if (!inside(x, z)) continue;
      if (!inside(x - 1, z) || !inside(x + 1, z) || !inside(x, z - 1) || !inside(x, z + 1)) {
        hull[z * sx + x] = 1;
      }
    }
  }
  for (let y = 0; y < sy; y += 1) {
    for (let z = 0; z < sz; z += 1) {
      for (let x = 0; x < sx; x += 1) {
        if (world.get(x, y, z) === AIR) continue;
        const col = z * sx + x;
        const rim =
          hull[col] === 1 &&
          ((y < LOW_LIMIT && lowTop[col] >= 0 && y >= lowTop[col]) ||
            (y >= LOW_LIMIT && highBottom[col] >= 0 && y <= highBottom[col]));
        if (y === 0 || y === sy - 1 || rim) world.set(x, y, z, RIND);
      }
    }
  }

  // Ten small caverns in each island, each a short random walk of four to eight cells.
  carveCaves(world, rand, lowTop, true);
  carveCaves(world, rand, highBottom, false);

  // Four pools by the four sides and one toward the middle, on each island's inner face.
  const sides = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [ox, oz] of sides) {
    for (let attempt = 0; attempt < 14; attempt += 1) {
      const cx = Math.round(CENTER + ox * CENTER * 0.54 + between(rand, -4, 4));
      const cz = Math.round(CENTER + oz * 15 + between(rand, -3, 3));
      if (makePool(world, cx, cz, true)) break;
    }
    for (let attempt = 0; attempt < 14; attempt += 1) {
      const cx = Math.round(CENTER + ox * CENTER * 0.54 + between(rand, -4, 4));
      const cz = Math.round(CENTER + oz * 15 + between(rand, -3, 3));
      if (makePool(world, cx, cz, false)) break;
    }
  }
  makePool(world, between(rand, CENTER - 4, CENTER + 4), between(rand, CENTER - 4, CENTER + 4), true);
  makePool(world, between(rand, CENTER - 4, CENTER + 4), between(rand, CENTER - 4, CENTER + 4), false);
}

function carveCaves(world, rand, heights, low) {
  for (let n = 0; n < 10; n += 1) {
    let x = between(rand, 8, world.sx - 9);
    let z = between(rand, 8, world.sz - 9);
    const face = heights[z * world.sx + x];
    if (face < 0) continue;
    const room = low ? face - 5 : world.sy - 5 - face;
    if (room < 2) continue;
    let y = low ? between(rand, 3, face - 3) : between(rand, face + 3, world.sy - 4);
    const steps = between(rand, 4, 8);
    const carved = [];
    for (let i = 0; i < steps; i += 1) {
      if (world.get(x, y, z) === AIR || world.get(x, y, z) === RIND) break;
      world.set(x, y, z, AIR);
      carved.push([x, y, z]);
      x = clamp(x + between(rand, -1, 1), 6, world.sx - 7);
      z = clamp(z + between(rand, -1, 1), 6, world.sz - 7);
      y = clamp(y + between(rand, -1, 1), 2, world.sy - 3);
    }
    if (carved.length === 0) continue;
    // A little ember at the bottom of the cavern: the world's gravity pools it on the floor.
    carved.sort((a, b) => a[1] - b[1]);
    for (const [ex, ey, ez] of carved) {
      if (world.solid(ex, ey - 1, ez) && world.get(ex, ey, ez) === AIR) {
        world.set(ex, ey, ez, EMBER);
        break;
      }
    }
  }
}

/** A 2 x 2 pool of ember flush with the low island's top, or the high island's underside. */
function makePool(world, x, z, low) {
  let placed = 0;
  for (let dz = 0; dz < 2; dz += 1) {
    for (let dx = 0; dx < 2; dx += 1) {
      const cx = x + dx;
      const cz = z + dz;
      const face = low ? world.lowSurfaceAt(cx, cz) : world.highSurfaceAt(cx, cz);
      if (face < 0) continue;
      const id = world.get(cx, face, cz);
      if (id === RIND || id === EMBER || id === AIR) continue;
      const outside = low ? world.get(cx, face + 1, cz) : world.get(cx, face - 1, cz);
      if (outside !== AIR) continue;
      world.set(cx, face, cz, EMBER);
      placed += 1;
    }
  }
  return placed > 0;
}
