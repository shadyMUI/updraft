// The run itself. One game object holds the world, the body, the body's private gravity, the gun, the
// shards, the lit TNT and the particles; step() is the only thing that moves any of it. Menus only
// change state.mode. Everything the player does is a rule written here: dig, place, fire, light TNT,
// take a hit, heal, score, win at 1500, lose at zero life or below the void.

import {
  AIR,
  CLAY,
  SLATE,
  GRIT,
  TURF,
  EMBER,
  RIND,
  PLAYER,
  WEAPON,
  ENEMY,
  TNT,
  RUN,
  HOTBAR,
  GUN_SLOT,
  AMBIENT_PARTICLES,
  MESSAGE_TIME,
  FOV,
} from './config.js';
import { createWorld } from './world.js';
import { createPlayer } from './player.js';
import { createGravity } from './gravity.js';
import { createWeapon, raycast, raycastBlock } from './weapons.js';
import { createEnemies } from './enemies.js';
import { createRandom } from './random.js';

export const MODE = {
  TITLE: 'title',
  PLAY: 'play',
  PAUSED: 'paused',
  WON: 'won',
  LOST: 'lost',
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createGame(seed) {
  const game = {
    seed,
    world: null,
    player: createPlayer(),
    gravity: createGravity(),
    weapon: createWeapon(),
    enemies: createEnemies(seed),
    tnts: [],
    tracers: [],
    bursts: [],
    ambient: [],
    run: {
      slot: GUN_SLOT,
      carried: { [CLAY]: 24, [SLATE]: 16, [GRIT]: 12 },
      tnt: TNT.count,
    },
    state: {
      mode: MODE.TITLE,
      score: 0,
      health: RUN.maxHealth,
      time: 0,
      kills: 0,
      message: '',
      messageTimer: 0,
      target: null,
      orbit: 0.9,
      menuIndex: 0,
      pauseIndex: 0,
      lostReason: '',
      sinceDamage: 99,
      invuln: 0,
    },
    rand: createRandom((seed ^ 0x1b873593) | 0),

    message(text) {
      game.state.message = text;
      game.state.messageTimer = MESSAGE_TIME;
    },

    reset(nextSeed) {
      if (Number.isInteger(nextSeed)) game.seed = nextSeed;
      game.world = createWorld(game.seed);
      game.player.spawn(game.world);
      game.gravity.reset();
      game.weapon.reset();
      game.enemies.reset();
      game.tnts.length = 0;
      game.tracers.length = 0;
      game.bursts.length = 0;
      game.run.slot = GUN_SLOT;
      game.run.carried = { [CLAY]: 24, [SLATE]: 16, [GRIT]: 12 };
      game.run.tnt = TNT.count;
      game.state.mode = MODE.TITLE;
      game.state.score = 0;
      game.state.health = RUN.maxHealth;
      game.state.time = 0;
      game.state.kills = 0;
      game.state.message = '';
      game.state.messageTimer = 0;
      game.state.target = null;
      game.state.orbit = 0.9;
      game.state.menuIndex = 0;
      game.state.pauseIndex = 0;
      game.state.lostReason = '';
      game.state.sinceDamage = 99;
      game.state.invuln = 0;
      fillAmbient(game);
    },

    /** Begin a run: a fresh world, six shards, and the gun in hand. */
    startRun() {
      game.reset(game.seed);
      game.state.mode = MODE.PLAY;
      game.enemies.startWave(1, game.world, game.player);
      game.message('ONDATA 1');
    },

    camera() {
      if (game.state.mode === MODE.TITLE) {
        const a = game.state.orbit;
        const eye = [
          game.world.sx / 2 + Math.cos(a) * 78,
          22 + Math.sin(a * 0.7) * 2.5,
          game.world.sz / 2 + Math.sin(a) * 78,
        ];
        const target = [game.world.sx / 2, 18.5, game.world.sz / 2];
        const dx = target[0] - eye[0];
        const dy = target[1] - eye[1];
        const dz = target[2] - eye[2];
        return {
          eye,
          yaw: Math.atan2(dx, -dz),
          pitch: Math.atan2(dy, Math.hypot(dx, dz)),
          roll: 0,
          fov: FOV,
        };
      }
      return {
        eye: game.player.eye(game.gravity.sign),
        yaw: game.player.yaw,
        pitch: game.player.pitch,
        roll: game.gravity.roll,
        fov: FOV,
      };
    },

    forward() {
      const cp = Math.cos(game.player.pitch);
      return [Math.sin(game.player.yaw) * cp, Math.sin(game.player.pitch), -Math.cos(game.player.yaw) * cp];
    },

    step(dt, controls) {
      const state = game.state;
      game.gravity.update(dt);
      game.weapon.update(dt);
      updateAmbient(game, dt);
      updateBursts(game, dt);
      updateTracers(game, dt);

      if (state.mode === MODE.TITLE) {
        state.orbit += dt * 0.17;
        return;
      }
      if (state.mode !== MODE.PLAY) return;

      state.time += dt;
      state.sinceDamage += dt;
      if (state.invuln > 0) state.invuln = Math.max(0, state.invuln - dt);
      if (state.messageTimer > 0) {
        state.messageTimer -= dt;
        if (state.messageTimer <= 0) state.message = '';
      }

      // Look: the mouse turns the body, and while the body is upside down the axes turn with it.
      const sens = 0.0022;
      if (controls.lookX) game.player.yaw += controls.lookX * sens * game.gravity.sign;
      if (controls.lookY) {
        game.player.pitch = clamp(game.player.pitch - controls.lookY * sens * game.gravity.sign, -1.5, 1.5);
      }

      if (controls.slot >= 0 && controls.slot < HOTBAR.length) game.run.slot = controls.slot;
      if (controls.wheel) {
        game.run.slot = (game.run.slot + controls.wheel + HOTBAR.length) % HOTBAR.length;
      }

      if (controls.flip && game.gravity.flip()) game.message('GRAVITÀ INVERTITA');
      if (controls.reload) game.weapon.reload();

      const event = game.player.update(dt, controls, game.world, game.gravity.sign);
      if (event.fell) {
        game.lose('DISPERSO NEL VUOTO');
        return;
      }

      const eye = game.player.eye(game.gravity.sign);
      const dir = game.forward();
      const target = raycastBlock(game.world, eye, dir, WEAPON.reach);
      state.target = target;

      if (game.run.slot === GUN_SLOT) {
        if (controls.fireHeld) game.shoot();
      } else if (controls.dig) {
        game.dig();
      }
      if (controls.place) game.place();

      game.enemies.update(dt, game.world, game.player, (shard) => {
        if (state.invuln > 0 || state.mode !== MODE.PLAY) return;
        game.damage(ENEMY.touch, 'UCCISO');
        state.invuln = ENEMY.iframe;
        const dx = game.player.pos.x - shard.x;
        const dz = game.player.pos.z - shard.z;
        const len = Math.hypot(dx, dz) || 1;
        game.player.shove((dx / len) * 7, (dz / len) * 7);
        game.player.vel.y = 4 * game.gravity.sign;
      });
      if (state.mode !== MODE.PLAY) return;

      updateTnt(game, dt);
      if (state.mode !== MODE.PLAY) return;

      if (touchingEmber(game)) game.damage(RUN.emberDps * dt, 'UCCISO', true);

      if (state.sinceDamage > RUN.regenDelay && state.health < RUN.maxHealth) {
        state.health = Math.min(RUN.maxHealth, state.health + RUN.regenRate * dt);
      }
    },

    /** One trigger pull: a ray from the middle of the screen, the nearer of block and shard. */
    shoot() {
      if (!game.weapon.tryFire()) return;
      const state = game.state;
      const eye = game.player.eye(game.gravity.sign);
      const dir = game.forward();
      const hit = raycast(game.world, game.enemies.list, eye, dir, WEAPON.reach);
      const right = [Math.cos(game.player.yaw), 0, Math.sin(game.player.yaw)];
      const muzzle = [
        eye[0] + right[0] * 0.24 + dir[0] * 0.55,
        eye[1] - 0.18 * game.gravity.sign + dir[1] * 0.55,
        eye[2] + right[2] * 0.24 + dir[2] * 0.55,
      ];
      const end = hit ? hit.point : [eye[0] + dir[0] * WEAPON.reach, eye[1] + dir[1] * WEAPON.reach, eye[2] + dir[2] * WEAPON.reach];
      game.tracers.push({ a: muzzle, b: end, t: WEAPON.tracer });

      game.player.pitch = clamp(game.player.pitch + WEAPON.recoil * game.gravity.sign, -1.5, 1.5);

      if (hit && hit.kind === 'shard') {
        game.killShard(hit.shard);
      } else if (hit && hit.kind === 'block') {
        burst(game, hit.point[0], hit.point[1], hit.point[2], 3, 0.9, 1.2, 0);
      }

    },

    killShard(shard) {
      const state = game.state;
      game.enemies.remove(shard);
      state.score += ENEMY.score;
      state.kills += 1;
      burst(game, shard.x, shard.y + shard.size / 2, shard.z, 12, 2.4, 2.6, 0);
      if (state.score >= RUN.winScore) {
        state.mode = MODE.WON;
        state.message = '';
      }
    },

    /** Dig the block under the crosshair, and keep what it was made of. */
    dig() {
      const target = game.state.target;
      if (!target) return;
      const { x, y, z } = target.block;
      const id = game.world.get(x, y, z);
      if (id === AIR || id === RIND) return;
      game.world.dig(x, y, z);
      if (id === TURF) game.run.carried[CLAY] = (game.run.carried[CLAY] || 0) + 1;
      else if (id === CLAY || id === SLATE || id === GRIT) game.run.carried[id] = (game.run.carried[id] || 0) + 1;
      burst(game, x + 0.5, y + 0.5, z + 0.5, 4, 1.1, 1.4, 0);
    },

    /** Place the hotbar's block, or light a TNT, on the face the crosshair is looking at. */
    place() {
      const target = game.state.target;
      if (!target) return;
      const cell = {
        x: target.block.x + target.normal[0],
        y: target.block.y + target.normal[1],
        z: target.block.z + target.normal[2],
      };
      if (game.world.get(cell.x, cell.y, cell.z) !== AIR) return;
      if (intersectsPlayer(game, cell)) return;
      const item = HOTBAR[game.run.slot];
      if (item.kind === 'block') {
        const held = game.run.carried[item.block] || 0;
        if (held <= 0) return;
        game.run.carried[item.block] = held - 1;
        game.world.place(cell.x, cell.y, cell.z, item.block);
      } else if (item.kind === 'tnt') {
        if (game.run.tnt <= 0) return;
        game.run.tnt -= 1;
        game.tnts.push({
          x: cell.x + 0.5,
          y: cell.y + 0.5,
          z: cell.z + 0.5,
          size: TNT.size,
          fuse: TNT.fuse,
        });
      }
    },

    damage(amount, reason, continuous) {
      const state = game.state;
      if (state.mode !== MODE.PLAY) return;
      if (!continuous && state.invuln > 0) return;
      state.health -= amount;
      state.sinceDamage = 0;
      if (state.health <= 0) {
        state.health = 0;
        game.lose(reason);
      }
    },

    lose(reason) {
      const state = game.state;
      if (state.mode !== MODE.PLAY) return;
      state.mode = MODE.LOST;
      state.lostReason = reason;
      state.message = '';
    },
  };

  game.reset(seed);
  return game;
}

function fillAmbient(game) {
  const rand = game.rand;
  game.ambient.length = 0;
  for (let i = 0; i < AMBIENT_PARTICLES; i += 1) {
    game.ambient.push({
      x: -3 + rand() * 62,
      y: -4 + rand() * 50,
      z: -3 + rand() * 62,
      speed: 2.2 + rand() * 3.4,
    });
  }
}

function updateAmbient(game, dt) {
  for (const mote of game.ambient) {
    mote.y -= mote.speed * dt;
    if (mote.y < -4) mote.y = 46;
  }
}

function updateBursts(game, dt) {
  const list = game.bursts;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const p = list[i];
    p.vy -= 11 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.life -= dt;
    if (p.life <= 0) list.splice(i, 1);
  }
}

function updateTracers(game, dt) {
  const list = game.tracers;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    list[i].t -= dt;
    if (list[i].t <= 0) list.splice(i, 1);
  }
}

function burst(game, x, y, z, count, speed, life, lift) {
  const rand = game.rand;
  for (let i = 0; i < count; i += 1) {
    const angle = rand() * Math.PI * 2;
    const rise = rand() * Math.PI - Math.PI / 2;
    const v = speed * (0.35 + rand() * 0.65);
    game.bursts.push({
      x,
      y,
      z,
      vx: Math.cos(angle) * Math.cos(rise) * v,
      vy: Math.sin(rise) * v + lift,
      vz: Math.sin(angle) * Math.cos(rise) * v,
      life: life * (0.5 + rand() * 0.8),
      color: [0.9569, 0.9569, 0.9412],
    });
  }
}

function updateTnt(game, dt) {
  for (let i = game.tnts.length - 1; i >= 0; i -= 1) {
    const tnt = game.tnts[i];
    tnt.fuse -= dt;
    if (tnt.fuse <= 0) explode(game, tnt);
  }
}

function explode(game, tnt) {
  const state = game.state;
  const i = game.tnts.indexOf(tnt);
  if (i >= 0) game.tnts.splice(i, 1);

  const center = [tnt.x, tnt.y, tnt.z];
  const r = TNT.radius;
  const x0 = Math.floor(center[0] - r);
  const x1 = Math.floor(center[0] + r);
  const y0 = Math.floor(center[1] - r);
  const y1 = Math.floor(center[1] + r);
  const z0 = Math.floor(center[2] - r);
  const z1 = Math.floor(center[2] + r);
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const id = game.world.get(x, y, z);
        if (id === AIR || id === RIND) continue;
        const dx = x + 0.5 - center[0];
        const dy = y + 0.5 - center[1];
        const dz = z + 0.5 - center[2];
        if (dx * dx + dy * dy + dz * dz <= r * r) game.world.set(x, y, z, AIR);
      }
    }
  }

  for (const shard of [...game.enemies.list]) {
    const dx = shard.x - center[0];
    const dy = shard.y + shard.size / 2 - center[1];
    const dz = shard.z - center[2];
    if (Math.hypot(dx, dy, dz) <= TNT.killRadius) game.killShard(shard);
  }

  const px = game.player.pos.x - center[0];
  const py = game.player.pos.y - center[1];
  const pz = game.player.pos.z - center[2];
  const playerDist = Math.hypot(px, py, pz);
  if (playerDist < TNT.damageRange) {
    game.damage(TNT.damage * (1 - playerDist / TNT.damageRange), 'UCCISO');
  }

  burst(game, center[0], center[1], center[2], 46, 9, 1.1, 2);
  for (let k = 0; k < 12; k += 1) {
    const angle = game.rand() * Math.PI * 2;
    const rise = game.rand() * Math.PI - Math.PI / 2;
    const v = 4 + game.rand() * 6;
    game.bursts.push({
      x: center[0],
      y: center[1],
      z: center[2],
      vx: Math.cos(angle) * Math.cos(rise) * v,
      vy: Math.sin(rise) * v + 2,
      vz: Math.sin(angle) * Math.cos(rise) * v,
      life: 0.4 + game.rand() * 0.5,
      color: [1.0, 0.1647, 0.1216],
    });
  }

  for (const other of game.tnts) {
    const d = Math.hypot(other.x - center[0], other.y - center[1], other.z - center[2]);
    if (d <= r) other.fuse = Math.min(other.fuse, 0.06);
  }

}

function intersectsPlayer(game, cell) {
  const p = game.player.pos;
  const hw = PLAYER.width / 2;
  const hh = PLAYER.height / 2;
  const hd = PLAYER.depth / 2;
  return (
    p.x + hw > cell.x &&
    p.x - hw < cell.x + 1 &&
    p.y + hh > cell.y &&
    p.y - hh < cell.y + 1 &&
    p.z + hd > cell.z &&
    p.z - hd < cell.z + 1
  );
}

function touchingEmber(game) {
  const p = game.player.pos;
  const hw = PLAYER.width / 2;
  const hh = PLAYER.height / 2;
  const hd = PLAYER.depth / 2;
  const x0 = Math.floor(p.x - hw);
  const x1 = Math.floor(p.x + hw);
  const y0 = Math.floor(p.y - hh);
  const y1 = Math.floor(p.y + hh);
  const z0 = Math.floor(p.z - hd);
  const z1 = Math.floor(p.z + hd);
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (game.world.get(x, y, z) === EMBER) return true;
      }
    }
  }
  return false;
}
