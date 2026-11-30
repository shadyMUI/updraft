// The one enemy: a shard, a black cube with a red eye, dead in a single hit. Shards live on the low
// island's surface, always pulled down by the world's gravity and never by the player's, and they walk
// toward the player at 3.2 units a second while refusing to step into the void: when the cell ahead
// has no floor, they take the other axis instead. When the player is up on the ceiling they do not
// follow, they only mill about below.

import { ENEMY, PLAYER } from './config.js';
import { createRandom } from './random.js';

const HALF = ENEMY.size / 2;

const fits = (world, cx, cz, feet, size) => {
  const y0 = Math.floor(feet + 0.001);
  const y1 = Math.floor(feet + size - 0.001);
  for (let y = y0; y <= y1; y += 1) if (world.solid(cx, y, cz)) return false;
  return true;
};

const supported = (world, cx, cz, feet) => world.solid(cx, Math.floor(feet - 0.001), cz);

/** One small step, trying level, then up one block, then down one; false when there is no footing. */
function stepTo(shard, world, nx, nz) {
  const cx = Math.floor(nx);
  const cz = Math.floor(nz);
  for (const dy of [0, 1, -1]) {
    const feet = shard.y + dy;
    if (fits(world, cx, cz, feet, shard.size) && supported(world, cx, cz, feet)) {
      shard.x = nx;
      shard.z = nz;
      shard.y = feet;
      return true;
    }
  }
  return false;
}

export function createEnemies(seed) {
  const rand = createRandom((seed ^ 0x51ed270b) | 0);
  const list = [];
  let remaining = 0;
  let wave = 0;
  let waveTimer = 0;
  let spawnTimer = 0;

  function spawnOne(world, player) {
    const points = world.surfaceSpawnPoints();
    if (points.length === 0) return;
    let chosen = null;
    for (let attempt = 0; attempt < 48; attempt += 1) {
      const point = points[Math.floor(rand() * points.length)];
      const dx = point.x - player.pos.x;
      const dz = point.z - player.pos.z;
      if (Math.hypot(dx, dz) < 9) continue;
      chosen = point;
      break;
    }
    if (chosen === null) chosen = points[Math.floor(rand() * points.length)];
    list.push({
      x: chosen.x,
      y: chosen.y,
      z: chosen.z,
      size: ENEMY.size,
      homeX: chosen.x,
      homeZ: chosen.z,
      wander: 0,
    });
    remaining -= 1;
  }

  function startWave(n, world, player) {
    wave = n;
    remaining = ENEMY.firstWave + (n - 1) * ENEMY.perWave;
    waveTimer = 0;
    spawnTimer = 0;
    while (remaining > 0 && list.length < ENEMY.maxAlive) spawnOne(world, player);
  }

  const enemies = {
    list,

    get wave() {
      return wave;
    },

    get remaining() {
      return remaining;
    },

    get waveTimer() {
      return waveTimer;
    },

    reset() {
      list.length = 0;
      remaining = 0;
      wave = 0;
      waveTimer = 0;
      spawnTimer = 0;
    },

    startWave,

    /** Remove one shard from the world (it was hit). */
    remove(shard) {
      const i = list.indexOf(shard);
      if (i >= 0) list.splice(i, 1);
    },

    /**
     * One step of every shard: spawn what a wave still owes, walk toward the player when the player is
     * down on the island, mill about otherwise, settle when the floor under a shard is gone, and report
     * a touch. Returns the number of shards that touched the player this step.
     */
    update(dt, world, player, onTouch) {
      if (list.length === 0 && remaining === 0) {
        if (wave > 0) {
          waveTimer += dt;
          if (waveTimer >= 2) startWave(wave + 1, world, player);
        }
      } else {
        waveTimer = 0;
      }

      if (remaining > 0 && list.length < ENEMY.maxAlive) {
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnTimer = 0.35;
          spawnOne(world, player);
        }
      }

      const chase = player.pos.y < 17;
      let touches = 0;
      for (const shard of list) {
        // A hole dug under a shard: it drops until it finds a floor again.
        for (let drop = 0; drop < 4; drop += 1) {
          if (supported(world, Math.floor(shard.x), Math.floor(shard.z), shard.y)) break;
          if (!fits(world, Math.floor(shard.x), Math.floor(shard.z), shard.y - 1, shard.size)) break;
          shard.y -= 1;
        }

        let targetX;
        let targetZ;
        if (chase) {
          targetX = player.pos.x;
          targetZ = player.pos.z;
        } else {
          shard.wander -= dt;
          if (shard.wander <= 0) {
            shard.wander = 1.4 + rand() * 2.2;
            shard.homeX = shard.x + (rand() - 0.5) * 6;
            shard.homeZ = shard.z + (rand() - 0.5) * 6;
          }
          targetX = shard.homeX;
          targetZ = shard.homeZ;
        }

        const dx = targetX - shard.x;
        const dz = targetZ - shard.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.35) {
          const step = Math.min(ENEMY.speed * dt, dist);
          const dirX = dx / dist;
          const dirZ = dz / dist;
          let moved;
          if (Math.abs(dirX) >= Math.abs(dirZ)) {
            moved = stepTo(shard, world, shard.x + dirX * step, shard.z);
            if (!moved) stepTo(shard, world, shard.x, shard.z + dirZ * step);
          } else {
            moved = stepTo(shard, world, shard.x, shard.z + dirZ * step);
            if (!moved) stepTo(shard, world, shard.x + dirX * step, shard.z);
          }

        }

        const overlapX = Math.abs(player.pos.x - shard.x) < PLAYER.width / 2 + HALF;
        const overlapZ = Math.abs(player.pos.z - shard.z) < PLAYER.depth / 2 + HALF;
        const playerBottom = player.pos.y - PLAYER.height / 2;
        const playerTop = player.pos.y + PLAYER.height / 2;
        const overlapY = shard.y < playerTop && shard.y + shard.size > playerBottom;
        if (overlapX && overlapZ && overlapY) {
          touches += 1;
          onTouch(shard);
        }
      }
      return touches;
    },
  };
  return enemies;
}
