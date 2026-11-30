// Three shapes of shard, all of them black with a red eye. The plain one dies in a hit; the runner is
// small and fast; the brute is fat, takes two hits and is worth more. Shards live on the low island's
// surface, are always pulled down by the world's gravity and never by the player's, and walk toward
// the player while refusing to step into the void: when the cell ahead has no floor, they take the
// other axis instead. When the player is up on the ceiling they do not follow, they only mill about.

import { ENEMY, PLAYER, SHARDS, RUN } from './config.js';
import { createRandom } from './random.js';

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

/** The likelihood of each shape of shard, by wave: runners from the second, brutes from the third. */
function pickType(rand, wave) {
  const weights = [
    ['base', 1],
    ['runner', wave < 2 ? 0 : Math.min(0.95, 0.16 + (wave - 2) * 0.13)],
    ['brute', wave < 3 ? 0 : Math.min(0.55, (wave - 2) * 0.11)],
  ];
  const total = weights.reduce((sum, [, w]) => sum + w, 0);
  let roll = rand() * total;
  for (const [type, w] of weights) {
    roll -= w;
    if (roll <= 0) return type;
  }
  return 'base';
}

export function createEnemies(seed) {
  const rand = createRandom((seed ^ 0x51ed270b) | 0);
  const list = [];
  let remaining = 0;
  let wave = 0;
  let waveTimer = 0;
  let spawnTimer = 0;
  let waveSize = 0;

  function spawnOne(world, player) {
    // Counted out before any early return: the wave loop below must always make progress.
    remaining -= 1;
    const points = world.surfaceSpawnPoints();
    if (points.length === 0) return;

    const type = pickType(rand, wave);
    const def = SHARDS[type];
    let chosen = null;
    for (let attempt = 0; attempt < 48; attempt += 1) {
      const point = points[Math.floor(rand() * points.length)];
      const dx = point.x - player.pos.x;
      const dz = point.z - player.pos.z;
      if (Math.hypot(dx, dz) < 9) continue;
      if (!fits(world, Math.floor(point.x), Math.floor(point.z), point.y, def.size)) continue;
      chosen = point;
      break;
    }
    if (chosen === null) chosen = points[Math.floor(rand() * points.length)];

    list.push({
      x: chosen.x,
      y: chosen.y,
      z: chosen.z,
      size: def.size,
      type,
      hp: def.hp,
      maxHp: def.hp,
      speed: def.speed,
      score: def.score,
      flash: 0,
      homeX: chosen.x,
      homeZ: chosen.z,
      wander: 0,
    });
  }

  function startWave(n, world, player) {
    wave = n;
    waveSize = ENEMY.firstWave + (n - 1) * ENEMY.perWave;
    remaining = waveSize;
    waveTimer = 0;
    spawnTimer = 0;
    while (remaining > 0 && list.length < ENEMY.maxAlive) spawnOne(world, player);
  }

  const enemies = {
    list,

    get wave() {
      return wave;
    },

    get waveSize() {
      return waveSize;
    },

    get remaining() {
      return remaining;
    },

    /** Alive + still to come: what the HUD counts down. */
    get left() {
      return list.length + remaining;
    },

    get waveTimer() {
      return waveTimer;
    },

    /** True from the moment the last shard of a wave is gone, for the breather before the next one. */
    get cleared() {
      return wave > 0 && remaining === 0 && list.length === 0;
    },

    reset() {
      list.length = 0;
      remaining = 0;
      wave = 0;
      waveTimer = 0;
      spawnTimer = 0;
      waveSize = 0;
    },

    startWave,

    /** Remove one shard from the world (it was hit). */
    remove(shard) {
      const i = list.indexOf(shard);
      if (i >= 0) list.splice(i, 1);
    },

    /**
     * One hit on a shard. Returns true when that was the killing hit; a survivor flashes and is shoved
     * a little along the shot. A shard that cannot be pushed keeps its cell.
     */
    hit(shard, world, dir) {
      shard.hp -= 1;
      shard.flash = 0.15;
      if (shard.hp <= 0) return true;
      const nx = shard.x + dir[0] * 0.9;
      const nz = shard.z + dir[2] * 0.9;
      if (
        fits(world, Math.floor(nx), Math.floor(nz), shard.y, shard.size) &&
        supported(world, Math.floor(nx), Math.floor(nz), shard.y)
      ) {
        shard.x = nx;
        shard.z = nz;
        shard.homeX = nx;
        shard.homeZ = nz;
      }
      return false;
    },

    /**
     * One step of every shard: spawn what a wave still owes, walk toward the player when the player is
     * down on the island, mill about otherwise, settle when the floor under a shard is gone, and report
     * a touch.
     */
    update(dt, world, player, onTouch) {
      if (list.length === 0 && remaining === 0) {
        if (wave > 0 && wave < RUN.winWave) {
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

      // Chase only when the player is down near the island's floor, not up on the ceiling.
      const feet = player.pos.y - PLAYER.height / 2;
      const surface = world.lowSurfaceAt(Math.floor(player.pos.x), Math.floor(player.pos.z));
      const floorY = surface >= 0 ? surface + 1 : 14;
      const chase = feet <= floorY + 2.2;

      let touches = 0;
      for (const shard of list) {
        if (shard.flash > 0) shard.flash = Math.max(0, shard.flash - dt);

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
          const step = Math.min(shard.speed * dt, dist);
          const dirX = dx / dist;
          const dirZ = dz / dist;
          if (Math.abs(dirX) >= Math.abs(dirZ)) {
            if (!stepTo(shard, world, shard.x + dirX * step, shard.z)) {
              stepTo(shard, world, shard.x, shard.z + dirZ * step);
            }
          } else if (!stepTo(shard, world, shard.x, shard.z + dirZ * step)) {
            stepTo(shard, world, shard.x + dirX * step, shard.z);
          }
        }

        const overlapX = Math.abs(player.pos.x - shard.x) < PLAYER.width / 2 + shard.size / 2;
        const overlapZ = Math.abs(player.pos.z - shard.z) < PLAYER.depth / 2 + shard.size / 2;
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
