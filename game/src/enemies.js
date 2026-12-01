// Eleven shards and two bosses, none of them on a grid. A ground shard walks in any direction, slides
// along walls, climbs a single block and falls the moment the floor is gone; the flyers steer through
// the air on three axes. Each type runs one behaviour: a walk, a telegraphed leap, a wind-up charge, an
// orbit, a dive, a sniper's shot or a boss's rotation of attacks.
//
// Nothing here snaps. The collider may take a step of one block, but the picture the renderer draws is
// `visY`, which chases `y` at a walking pace, and `face` turns toward the heading at a fixed rate
// instead of jumping to it — that jitter at zero distance was what made the crawlers look broken.
//
// A shard is a box: `x`, `z` its centre, `y` its feet, `size` its width and depth, `height` its height,
// `face` the direction it looks, `visY` where it is drawn.

import { ENEMY, PLAYER, SHARDS, RUN, WAVES, BOSS, SHOT } from './config.js';
import { createRandom } from './random.js';

const EPS = 1e-4;
const GRAVITY = 26;
const TURN_RATE = 9;

/** Does the shard's box overlap a solid cell at this position? */
function blocked(world, x, y, z, size, height) {
  const h = size / 2;
  const x0 = Math.floor(x - h + EPS);
  const x1 = Math.floor(x + h - EPS);
  const y0 = Math.floor(y + EPS);
  const y1 = Math.floor(y + height - EPS);
  const z0 = Math.floor(z - h + EPS);
  const z1 = Math.floor(z + h - EPS);
  for (let cy = y0; cy <= y1; cy += 1) {
    for (let cz = z0; cz <= z1; cz += 1) {
      for (let cx = x0; cx <= x1; cx += 1) if (world.solid(cx, cy, cz)) return true;
    }
  }
  return false;
}

/** Walk one step horizontally: slide along a wall, and climb a single block only when standing. */
function moveHorizontal(shard, world, dx, dz) {
  const parts = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
  for (let i = 0; i < parts; i += 1) {
    const sx = dx / parts;
    const sz = dz / parts;

    if (!blocked(world, shard.x + sx, shard.y, shard.z, shard.size, shard.height)) {
      shard.x += sx;
    } else if (
      shard.onGround &&
      !blocked(world, shard.x + sx, shard.y + 1.02, shard.z, shard.size, shard.height) &&
      !blocked(world, shard.x, shard.y + 1.02, shard.z, shard.size, shard.height)
    ) {
      shard.x += sx;
      shard.y += 1.02;
    }

    if (!blocked(world, shard.x, shard.y, shard.z + sz, shard.size, shard.height)) {
      shard.z += sz;
    } else if (
      shard.onGround &&
      !blocked(world, shard.x, shard.y + 1.02, shard.z + sz, shard.size, shard.height) &&
      !blocked(world, shard.x, shard.y + 1.02, shard.z, shard.size, shard.height)
    ) {
      shard.z += sz;
      shard.y += 1.02;
    }
  }
}

/** Fall, or land: a shard that hits a floor going down settles onto its top. */
function moveVertical(shard, world, dy) {
  const parts = Math.max(1, Math.ceil(Math.abs(dy) / 0.25));
  for (let i = 0; i < parts; i += 1) {
    const sy = dy / parts;
    if (!blocked(world, shard.x, shard.y + sy, shard.z, shard.size, shard.height)) {
      shard.y += sy;
      shard.onGround = false;
      continue;
    }
    if (dy < 0) {
      shard.y = Math.floor(shard.y) + 1;
      shard.onGround = true;
    }
    shard.vy = 0;
    return;
  }
}

/** Steer through the air: three axes, each tried on its own so a wall makes the shard slide along it. */
function flyStep(shard, world, tx, ty, tz, dt, speedScale = 1) {
  const cy = shard.y + shard.height / 2;
  const dx = tx - shard.x;
  const dy = ty - cy;
  const dz = tz - shard.z;
  const d = Math.hypot(dx, dy, dz) || 1;
  const speed = shard.speed * speedScale;

  const nx = shard.x + (dx / d) * speed * dt;
  if (!blocked(world, nx, shard.y, shard.z, shard.size, shard.height)) shard.x = nx;
  const nz = shard.z + (dz / d) * speed * dt;
  if (!blocked(world, shard.x, shard.y, nz, shard.size, shard.height)) shard.z = nz;
  const bob = Math.sin(shard.age * 3.2 + shard.phase) * 0.35;
  const ny = shard.y + ((dy / d) * speed + bob) * dt;
  if (!blocked(world, shard.x, ny, shard.z, shard.size, shard.height)) shard.y = ny;

  shard.onGround = false;
  shard.headingX = dx;
  shard.headingZ = dz;
}

/** Turn a shard's face toward a heading: the shortest way round, at a walking rate, never a snap. */
function turnTo(shard, dx, dz, dt) {
  if (Math.abs(dx) + Math.abs(dz) < 1e-4) return;
  const target = Math.atan2(dx, dz);
  let delta = target - shard.face;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const step = TURN_RATE * dt;
  shard.face += Math.max(-step, Math.min(step, delta));
}

/** The likelihood of each shape, by wave. Boss waves are handled before this is ever asked. */
function pickType(rand, wave) {
  const weights = [
    ['crawler', 1],
    ['skitter', wave < 2 ? 0 : Math.min(0.7, 0.18 + (wave - 2) * 0.1)],
    ['darter', wave < 2 ? 0 : Math.min(0.55, 0.12 + (wave - 2) * 0.09)],
    ['drone', wave < 2 ? 0 : Math.min(0.5, 0.08 + (wave - 2) * 0.09)],
    ['leaper', wave < 3 ? 0 : Math.min(0.4, (wave - 3) * 0.1)],
    ['brute', wave < 3 ? 0 : Math.min(0.4, (wave - 3) * 0.09)],
    ['splitter', wave < 5 ? 0 : Math.min(0.3, (wave - 5) * 0.08)],
    ['sniper', wave < 5 ? 0 : Math.min(0.3, (wave - 5) * 0.08)],
    ['charger', wave < 6 ? 0 : Math.min(0.35, (wave - 6) * 0.1)],
    ['spore', wave < 4 ? 0 : Math.min(0.35, (wave - 4) * 0.08)],
  ];
  const total = weights.reduce((sum, [, w]) => sum + w, 0);
  let roll = rand() * total;
  for (const [type, w] of weights) {
    roll -= w;
    if (roll <= 0) return type;
  }
  return 'crawler';
}

export function createEnemies(seed) {
  const rand = createRandom((seed ^ 0x51ed270b) | 0);
  const list = [];
  const shots = [];
  let remaining = 0;
  let wave = 0;
  let waveTimer = 0;
  let spawnTimer = 0;
  let waveSize = 0;

  function pushShard(type, x, y, z) {
    const def = SHARDS[type];
    list.push({
      x,
      y,
      z,
      visY: y,
      size: def.size,
      height: def.height,
      type,
      behavior: def.behavior,
      fly: def.fly,
      boss: def.boss ?? null,
      hp: def.hp,
      maxHp: def.hp,
      speed: def.speed,
      score: def.score,
      split: def.split ?? 0,
      damage: def.damage ?? ENEMY.touch,
      cadence: def.cadence ?? 0,
      vy: 0,
      dashX: 0,
      dashZ: 0,
      headingX: 0,
      headingZ: 0,
      flash: 0,
      age: 0,
      onGround: !def.fly,
      face: rand() * Math.PI * 2,
      phase: rand() * Math.PI * 2,
      state: 'idle',
      timer: 1 + rand() * 1.5,
      attack: 0,
      walk: 0,
    });
  }

  function spawnOne(world, player) {
    // Counted out before any early return: the wave loop below must always make progress.
    remaining -= 1;
    const type = pickType(rand, wave);
    const def = SHARDS[type];

    if (def.fly) {
      const air = world.airSpawnPoints();
      if (air.length === 0) return;
      let point = air[Math.floor(rand() * air.length)];
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const pick = air[Math.floor(rand() * air.length)];
        if (Math.hypot(pick.x - player.pos.x, pick.y - player.pos.y, pick.z - player.pos.z) > 14) {
          point = pick;
          break;
        }
      }
      pushShard(type, point.x, point.y, point.z);
      return;
    }

    const points = world.surfaceSpawnPoints();
    if (points.length === 0) return;
    let chosen = null;
    for (let attempt = 0; attempt < 48; attempt += 1) {
      const point = points[Math.floor(rand() * points.length)];
      if (Math.hypot(point.x - player.pos.x, point.z - player.pos.z) < 9) continue;
      if (blocked(world, point.x, point.y, point.z, def.size, def.height)) continue;
      chosen = point;
      break;
    }
    if (chosen === null) chosen = points[Math.floor(rand() * points.length)];
    pushShard(type, chosen.x, chosen.y, chosen.z);
  }

  function spawnWave(n, world, player) {
    wave = n;
    const bossType = WAVES.bossAt[n];
    waveSize = bossType ? 1 + WAVES.adds : ENEMY.firstWave + (n - 1) * ENEMY.perWave;
    remaining = waveSize;
    waveTimer = 0;
    spawnTimer = 0;
    if (bossType) {
      const points = world.surfaceSpawnPoints();
      const point = points[Math.floor(rand() * points.length)] ?? { x: world.sx / 2, y: 18, z: world.sz / 2 };
      pushShard(bossType, point.x, point.y, point.z);
      remaining -= 1;
      for (let i = 0; i < WAVES.adds; i += 1) pushShard('skitter', point.x + (rand() - 0.5) * 5, point.y, point.z + (rand() - 0.5) * 5);
      remaining -= WAVES.adds;
    }
    while (remaining > 0 && list.length < ENEMY.maxAlive) spawnOne(world, player);
  }

  /** The boss's rotation of attacks: a slam, a fan of shots, then more shards. */
  function bossAttack(shard, player, world, hooks) {
    const dx = player.pos.x - shard.x;
    const dz = player.pos.z - shard.z;
    const dist = Math.hypot(dx, dz) || 1;
    shard.attack = (shard.attack + 1) % 3;

    if (shard.attack === 0) {
      if (dist < BOSS.slamRadius) hooks.hurt(BOSS.slamDamage, `SCHIANTO ${shard.boss}`);
      hooks.fx('slam', shard.x, shard.y + shard.height / 2, shard.z);
      return;
    }

    if (shard.attack === 1) {
      const count = shard.type === 'monolith' ? BOSS.volley * 2 : BOSS.volley;
      const base = Math.atan2(dx, dz);
      const targetY = player.pos.y - 0.2;
      for (let i = 0; i < count; i += 1) {
        const angle = base + (i - (count - 1) / 2) * (BOSS.spread / Math.max(1, count - 1)) * (shard.type === 'monolith' ? 1.4 : 1);
        const ox = Math.sin(angle);
        const oz = Math.cos(angle);
        const startX = shard.x + ox * shard.size * 0.6;
        const startZ = shard.z + oz * shard.size * 0.6;
        const startY = shard.y + shard.height * 0.55;
        const d = Math.hypot(player.pos.x - startX, targetY - startY, player.pos.z - startZ) || 1;
        const speed = shard.type === 'monolith' ? SHOT.speed ?? 12 : 9;
        shots.push({
          x: startX,
          y: startY,
          z: startZ,
          vx: ((player.pos.x - startX) / d) * speed,
          vy: ((targetY - startY) / d) * speed,
          vz: ((player.pos.z - startZ) / d) * speed,
          life: SHOT.life,
          damage: shard.damage,
        });
      }
      return;
    }

    hooks.summon(shard, BOSS.summon);
  }

  const enemies = {
    list,
    shots,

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

    /** The living boss, for the health bar, or null. */
    get boss() {
      return list.find((shard) => shard.boss !== null) ?? null;
    },

    reset() {
      list.length = 0;
      shots.length = 0;
      remaining = 0;
      wave = 0;
      waveTimer = 0;
      spawnTimer = 0;
      waveSize = 0;
    },

    startWave: spawnWave,

    /** Shards called in by a boss or left by a splitter. */
    spawnAdds(type, count, x, y, z) {
      for (let i = 0; i < count; i += 1) {
        const angle = rand() * Math.PI * 2;
        const r = 0.8 + rand() * 1.6;
        pushShard(type, x + Math.cos(angle) * r, y, z + Math.sin(angle) * r);
      }
    },

    /** Remove one shard from the world (it was hit). */
    remove(shard) {
      const i = list.indexOf(shard);
      if (i >= 0) list.splice(i, 1);
    },

    /**
     * One hit on a shard. Returns true when that was the killing hit; a survivor flashes and is shoved
     * a little along the shot.
     */
    hit(shard, world, dir) {
      shard.hp -= 1;
      shard.flash = 0.15;
      if (shard.hp <= 0) return true;
      const shove = shard.boss ? 0.12 : 0.9;
      const nx = shard.x + dir[0] * shove;
      const ny = shard.fly ? shard.y + dir[1] * shove * 0.6 : shard.y;
      const nz = shard.z + dir[2] * shove;
      if (!blocked(world, nx, ny, nz, shard.size, shard.height)) {
        shard.x = nx;
        shard.y = ny;
        shard.z = nz;
      }
      return false;
    },

    /**
     * One step of every shard, then of every shot in the air. `hooks` carries what only the game can do:
     * a touch, a wound, the sparks of a shot dying, a summons and a boss's slam.
     */
    update(dt, world, player, hooks) {
      if (list.length === 0 && remaining === 0) {
        if (wave > 0 && wave < RUN.winWave) {
          waveTimer += dt;
          if (waveTimer >= 2) spawnWave(wave + 1, world, player);
        }
      } else {
        waveTimer = 0;
      }

      if (remaining > 0 && list.length < ENEMY.maxAlive) {
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnTimer = 0.3;
          spawnOne(world, player);
        }
      }

      let touches = 0;
      const px = player.pos.x;
      const pz = player.pos.z;
      const playerBottom = player.pos.y - PLAYER.height / 2;
      const playerTop = player.pos.y + PLAYER.height / 2;

      for (const shard of list) {
        shard.age += dt;
        if (shard.flash > 0) shard.flash = Math.max(0, shard.flash - dt);
        shard.timer -= dt;
        if (shard.timer < 0) shard.timer = 0;

        const dx = px - shard.x;
        const dz = pz - shard.z;
        const flat = Math.hypot(dx, dz) || 1;
        const dist = shard.fly ? Math.hypot(dx, shard.y + shard.height / 2 - player.pos.y, dz) : flat;

        if (shard.behavior === 'walk') {
          shard.vy = Math.max(-24, shard.vy - GRAVITY * dt);
          moveHorizontal(shard, world, (dx / flat) * shard.speed * dt, (dz / flat) * shard.speed * dt);
          moveVertical(shard, world, shard.vy * dt);
          shard.headingX = dx;
          shard.headingZ = dz;
          shard.walk += dt * shard.speed;
        } else if (shard.behavior === 'leap') {
          if (shard.state === 'idle') {
            shard.vy = Math.max(-24, shard.vy - GRAVITY * dt);
            moveVertical(shard, world, shard.vy * dt);
            if (shard.onGround) {
              moveHorizontal(shard, world, (dx / flat) * shard.speed * 0.6 * dt, (dz / flat) * shard.speed * 0.6 * dt);
              shard.headingX = dx;
              shard.headingZ = dz;
            }
            if (dist < 15 && shard.timer <= 0 && shard.onGround) {
              shard.state = 'wind';
              shard.timer = 0.42;
            }
          } else if (shard.state === 'wind') {
            shard.headingX = dx;
            shard.headingZ = dz;
            if (shard.timer <= 0) {
              shard.state = 'air';
              shard.vy = 11.5;
              shard.dashX = (dx / flat) * shard.speed * 1.5;
              shard.dashZ = (dz / flat) * shard.speed * 1.5;
            }
          } else {
            shard.vy = Math.max(-26, shard.vy - GRAVITY * 0.85 * dt);
            moveHorizontal(shard, world, shard.dashX * dt, shard.dashZ * dt);
            moveVertical(shard, world, shard.vy * dt);
            if (shard.onGround && shard.vy <= 0) {
              shard.state = 'idle';
              shard.timer = 1.1;
            }
          }
        } else if (shard.behavior === 'charge') {
          if (shard.state === 'idle') {
            shard.vy = Math.max(-24, shard.vy - GRAVITY * dt);
            moveHorizontal(shard, world, (dx / flat) * shard.speed * 0.45 * dt, (dz / flat) * shard.speed * 0.45 * dt);
            moveVertical(shard, world, shard.vy * dt);
            shard.headingX = dx;
            shard.headingZ = dz;
            if (dist < 16 && shard.timer <= 0) {
              shard.state = 'wind';
              shard.timer = 0.5;
            }
          } else if (shard.state === 'wind') {
            shard.headingX = dx;
            shard.headingZ = dz;
            if (shard.timer <= 0) {
              shard.state = 'dash';
              shard.timer = 0.55;
              shard.dashX = (dx / flat) * shard.speed * 2.4;
              shard.dashZ = (dz / flat) * shard.speed * 2.4;
            }
          } else {
            shard.vy = Math.max(-24, shard.vy - GRAVITY * dt);
            moveHorizontal(shard, world, shard.dashX * dt, shard.dashZ * dt);
            moveVertical(shard, world, shard.vy * dt);
            shard.walk += dt * shard.speed * 2;
            if (shard.timer <= 0) {
              shard.state = 'idle';
              shard.timer = 1.2;
              shard.vy = 0;
            }
          }
        } else if (shard.behavior === 'fly') {
          const orbit = shard.age * 0.9 + shard.phase;
          flyStep(shard, world, px + Math.cos(orbit) * 1.8, player.pos.y + 0.8, pz + Math.sin(orbit) * 1.8, dt);
        } else if (shard.behavior === 'bomb') {
          flyStep(shard, world, px, player.pos.y + 0.4, pz, dt, dist < 7 ? 1.35 : 1);
        } else if (shard.behavior === 'sniper') {
          // Hold a ring around the body instead of closing in, and fire on a cadence.
          const ring = 9;
          const angle = shard.age * 0.5 + shard.phase;
          const tx = px + (dx / flat) * (flat > ring + 2 ? -1 : 1) * ring + Math.cos(angle) * 1.4;
          const tz = pz + (dz / flat) * (flat > ring + 2 ? -1 : 1) * ring + Math.sin(angle) * 1.4;
          flyStep(shard, world, tx, player.pos.y + 1.6, tz, dt, flat < 6 ? 1.5 : 1);
          if (shard.timer <= 0 && flat < 26) {
            shard.timer = shard.cadence;
            const to = [
              player.pos.x - shard.x,
              player.pos.y - (shard.y + shard.height / 2),
              player.pos.z - shard.z,
            ];
            const len = Math.hypot(to[0], to[1], to[2]) || 1;
            shard.flash = 0.12;
            shots.push({
              x: shard.x,
              y: shard.y + shard.height / 2,
              z: shard.z,
              vx: (to[0] / len) * (SHOTS_SPEED),
              vy: (to[1] / len) * (SHOTS_SPEED),
              vz: (to[2] / len) * (SHOTS_SPEED),
              life: SHOT.life,
              damage: shard.damage,
            });
          }
        } else if (shard.behavior === 'boss') {
          if (shard.fly) {
            const orbit = shard.age * 0.35 + shard.phase;
            flyStep(shard, world, px + Math.cos(orbit) * 7, player.pos.y + 2.4, pz + Math.sin(orbit) * 7, dt, 0.85);
          } else {
            shard.vy = Math.max(-24, shard.vy - GRAVITY * dt);
            moveHorizontal(shard, world, (dx / flat) * shard.speed * dt, (dz / flat) * shard.speed * dt);
            moveVertical(shard, world, shard.vy * dt);
            shard.headingX = dx;
            shard.headingZ = dz;
          }
          if (shard.timer <= 0) {
            shard.timer = shard.cadence;
            bossAttack(shard, player, world, hooks);
          }
        }

        // The drawn position chases the real one: a one-block step reads as a climb, not a teleport.
        if (shard.visY === undefined) shard.visY = shard.y;
        shard.visY += (shard.y - shard.visY) * Math.min(1, dt * 15);
        turnTo(shard, shard.headingX, shard.headingZ, dt);

        const overlapX = Math.abs(px - shard.x) < PLAYER.width / 2 + shard.size / 2;
        const overlapZ = Math.abs(pz - shard.z) < PLAYER.depth / 2 + shard.size / 2;
        const overlapY = shard.y < playerTop && shard.y + shard.height > playerBottom;
        if (overlapX && overlapZ && overlapY) {
          touches += 1;
          hooks.touch(shard);
        }
      }

      // Shots in the air: they die on a block, on the body, or when their life runs out.
      for (let i = shots.length - 1; i >= 0; i -= 1) {
        const shot = shots[i];
        shot.life -= dt;
        shot.x += shot.vx * dt;
        shot.y += shot.vy * dt;
        shot.z += shot.vz * dt;
        const hitBody =
          Math.abs(shot.x - px) < PLAYER.width / 2 + SHOT.size &&
          Math.abs(shot.z - pz) < PLAYER.depth / 2 + SHOT.size &&
          shot.y > playerBottom - SHOT.size &&
          shot.y < playerTop + SHOT.size;
        if (hitBody) {
          hooks.hurt(shot.damage, 'COLPO');
          hooks.fx('shot', shot.x, shot.y, shot.z);
          shots.splice(i, 1);
          continue;
        }
        if (shot.life <= 0 || world.solid(Math.floor(shot.x), Math.floor(shot.y), Math.floor(shot.z))) {
          hooks.fx('shot', shot.x, shot.y, shot.z);
          shots.splice(i, 1);
        }
      }

      return touches;
    },
  };
  return enemies;
}

/** The speed every enemy shot travels at. */
const SHOTS_SPEED = 12;
