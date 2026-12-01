// The run itself. One game object holds the world, the body, the body's private gravity, the gun, the
// shards, the coins they drop, the lit TNT and the particles; step() is the only thing that moves any
// of it. Menus only change state.mode. Everything the player does is a rule written here: dig, place,
// fire, light TNT, take a hit, heal, collect, score, win by clearing the last wave, lose at zero life
// or below the void.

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
  PICKUP,
  COMBO,
  FOV,
  BLOCKS,
  FLIP,
  KILLFX,
  BOSS,
  SHARDS,
  WAVES,
} from './config.js';
import { createAudio } from './audio.js';
import { createWorld } from './world.js';
import { createPlayer } from './player.js';
import { createGravity } from './gravity.js';
import { createWeapon, raycast, raycastBlock } from './weapons.js';
import { createEnemies } from './enemies.js';
import { createPickups } from './pickups.js';
import { createRandom } from './random.js';

export const MODE = {
  TITLE: 'title',
  PLAY: 'play',
  PAUSED: 'paused',
  WON: 'won',
  LOST: 'lost',
};

const BEST_KEY = 'updraft.best';
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function readBest() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    const value = Number.parseInt(raw ?? '', 10);
    return Number.isInteger(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function writeBest(score) {
  try {
    window.localStorage.setItem(BEST_KEY, String(score));
  } catch {
    // A browser with storage turned off simply never remembers a best.
  }
}

let best = readBest();

export function createGame(seed) {
  const game = {
    seed,
    world: null,
    player: createPlayer(),
    gravity: createGravity(),
    weapon: createWeapon(),
    enemies: createEnemies(seed),
    pickups: createPickups(),
    audio: createAudio(),
    tnts: [],
    tracers: [],
    bursts: [],
    debris: [],
    rings: [],
    ambient: [],
    run: {
      slot: GUN_SLOT,
      carried: { [CLAY]: 24, [SLATE]: 16, [GRIT]: 12 },
      tnt: TNT.count,
    },
    state: {
      mode: MODE.TITLE,
      score: 0,
      best,
      health: RUN.maxHealth,
      time: 0,
      kills: 0,
      coins: 0,
      combo: 0,
      comboTimer: 0,
      shield: false,
      message: '',
      messageTimer: 0,
      banner: '',
      bannerTimer: 0,
      target: null,
      orbit: 0.9,
      menuIndex: 0,
      pauseIndex: 0,
      lostReason: '',
      sinceDamage: 99,
      invuln: 0,
      wave: 0,
      waveLeft: 0,
      waveSize: 0,
      announcedWave: 0,
      shake: 0,
      hitMarker: 0,
      damageFlash: 0,
      bossName: '',
      bossHp: 0,
      bossMax: 0,
    },
    rand: createRandom((seed ^ 0x1b873593) | 0),

    message(text) {
      game.state.message = text;
      game.state.messageTimer = MESSAGE_TIME;
    },

    banner(text, time) {
      game.state.banner = text;
      game.state.bannerTimer = time;
    },

    reset(nextSeed) {
      if (Number.isInteger(nextSeed)) game.seed = nextSeed;
      game.world = createWorld(game.seed);
      game.player.spawn(game.world);
      game.gravity.reset();
      game.weapon.reset();
      game.enemies.reset();
      game.pickups.reset();
      game.tnts.length = 0;
      game.tracers.length = 0;
      game.bursts.length = 0;
      game.debris.length = 0;
      game.rings.length = 0;
      game.audio.setJet(false);
      game.run.slot = GUN_SLOT;
      game.run.carried = { [CLAY]: 24, [SLATE]: 16, [GRIT]: 12 };
      game.run.tnt = TNT.count;
      const state = game.state;
      state.mode = MODE.TITLE;
      state.best = best;
      state.score = 0;
      state.health = RUN.maxHealth;
      state.time = 0;
      state.kills = 0;
      state.coins = 0;
      state.combo = 0;
      state.comboTimer = 0;
      state.shield = false;
      state.message = '';
      state.messageTimer = 0;
      state.banner = '';
      state.bannerTimer = 0;
      state.target = null;
      state.orbit = 0.9;
      state.menuIndex = 0;
      state.pauseIndex = 0;
      state.lostReason = '';
      state.sinceDamage = 99;
      state.invuln = 0;
      state.wave = 0;
      state.waveLeft = 0;
      state.waveSize = 0;
      state.announcedWave = 0;
      state.shake = 0;
      state.hitMarker = 0;
      state.damageFlash = 0;
      state.bossName = '';
      state.bossHp = 0;
      state.bossMax = 0;
      fillAmbient(game);
    },

    /** Begin a run: a fresh world, the first wave, and the gun in hand. */
    startRun() {
      game.reset(game.seed);
      game.audio.unlock();
      game.state.mode = MODE.PLAY;
      game.enemies.startWave(1, game.world, game.player);
      game.state.wave = 1;
      game.state.announcedWave = 1;
      game.banner('ONDATA 1', 2.2);
      game.audio.wave();
      game.message('SPAZIO IN ARIA JETPACK · SHIFT INVERTE · 4 TNT');
      game.state.messageTimer = 3.6;
    },

    camera() {
      const state = game.state;
      if (state.mode === MODE.TITLE) {
        const a = state.orbit;
        const span = Math.max(game.world.sx, game.world.sz);
        const eye = [
          game.world.sx / 2 + Math.cos(a) * span * 1.02,
          game.world.sy * 0.62 + Math.sin(a * 0.7) * 2.5,
          game.world.sz / 2 + Math.sin(a) * span * 1.02,
        ];
        const target = [game.world.sx / 2, game.world.sy * 0.46, game.world.sz / 2];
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
      const eye = game.player.eye(game.gravity.sign);
      const shake = state.shake;
      if (shake > 0) {
        const t = state.time;
        eye[0] += Math.sin(t * 53.1) * 0.06 * shake;
        eye[1] += Math.cos(t * 61.7) * 0.06 * shake;
        eye[2] += Math.sin(t * 47.3) * 0.06 * shake;
      }
      return {
        eye,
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
      game.world.settleGrit(dt);
      updateAmbient(game, dt);
      updateBursts(game, dt);
      updateTracers(game, dt);
      updateDebris(game, dt);

      if (state.mode === MODE.TITLE) {
        state.orbit += dt * 0.17;
        return;
      }
      if (state.mode !== MODE.PLAY) return;

      state.time += dt;
      state.sinceDamage += dt;
      if (state.invuln > 0) state.invuln = Math.max(0, state.invuln - dt);
      if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 2.6);
      if (state.hitMarker > 0) state.hitMarker = Math.max(0, state.hitMarker - dt);
      if (state.damageFlash > 0) state.damageFlash = Math.max(0, state.damageFlash - dt * 1.6);
      if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);
      if (state.comboTimer > 0) {
        state.comboTimer -= dt;
        if (state.comboTimer <= 0) state.combo = 0;
      }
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

      if (controls.flip && game.gravity.flip()) {
        game.message('GRAVITÀ INVERTITA');
        state.shake = Math.max(state.shake, 0.25);
        game.audio.flip();
        game.shockwave();
      }
      if (controls.reload && game.weapon.reload()) game.audio.reload();

      const event = game.player.update(dt, controls, game.world, game.gravity.sign);
      if (event.fell) {
        game.lose('DISPERSO NEL VUOTO');
        return;
      }
      if (event.impact > 13) {
        burst(game, game.player.pos.x, game.player.pos.y - 0.8, game.player.pos.z, 7, 1.8, 0.5, 0, [0.62, 0.62, 0.6]);
        state.shake = Math.max(state.shake, Math.min(0.45, event.impact * 0.02));
        game.audio.land();
      }
      game.audio.setJet(game.player.jetting);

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

      game.enemies.update(dt, game.world, game.player, {
        touch: (shard) => {
          if (state.mode !== MODE.PLAY) return;
          // A spore that reaches the body bursts instead of grazing it.
          if (shard.behavior === 'bomb') {
            game.enemies.remove(shard);
            burst(game, shard.x, shard.y + shard.height / 2, shard.z, 24, 5.2, 0.8, 1, [1, 0.1647, 0.1216]);
            ring(game, shard.x, shard.y + shard.height / 2, shard.z, 1.4);
            state.shake = Math.max(state.shake, 0.85);
            game.audio.explosion();
            if (state.invuln <= 0) {
              if (state.shield) {
                state.shield = false;
                game.message('SCUDO INFRANTO');
              } else {
                game.damage(shard.damage * 2, 'SPORE');
              }
              state.invuln = ENEMY.iframe;
            }
            return;
          }
          if (state.invuln > 0) return;
          if (state.shield) {
            state.shield = false;
            state.invuln = 1.4;
            state.shake = Math.max(state.shake, 0.55);
            game.message('SCUDO INFRANTO');
            burst(game, game.player.pos.x, game.player.pos.y, game.player.pos.z, 16, 3.2, 0.6, 0, [1, 0.1647, 0.1216]);
            return;
          }
          game.damage(shard.damage, shard.boss ? shard.boss : 'UCCISO');
          state.invuln = ENEMY.iframe;
          const dx = game.player.pos.x - shard.x;
          const dz = game.player.pos.z - shard.z;
          const len = Math.hypot(dx, dz) || 1;
          const push = shard.boss ? 12 : 7;
          game.player.shove((dx / len) * push, (dz / len) * push);
          game.player.vel.y = 4 * game.gravity.sign;
        },

        /** A wound from a shot or a boss's slam: the same rules as a touch, without a shove. */
        hurt: (amount, reason) => {
          if (state.mode !== MODE.PLAY || state.invuln > 0) return;
          if (state.shield) {
            state.shield = false;
            game.message('SCUDO INFRANTO');
          } else {
            game.damage(amount, reason);
          }
          state.invuln = ENEMY.iframe * 0.7;
        },

        /** Whatever a shot or a slam leaves in the air. */
        fx: (kind, x, y, z) => {
          if (kind === 'slam') {
            burst(game, x, y, z, 34, 6.5, 0.8, 1.4, [1, 0.1647, 0.1216]);
            ring(game, x, y - 0.8, z, BOSS.slamRadius * 0.8);
            state.shake = Math.max(state.shake, 1.1);
            game.audio.explosion();
          } else {
            burst(game, x, y, z, 6, 1.8, 0.4, 0, [1, 0.1647, 0.1216]);
            game.audio.shotEnemy();
          }
        },

        /** A boss calling in more shards. */
        summon: (shard) => {
          game.enemies.spawnAdds('skitter', BOSS.summon, shard.x, shard.y, shard.z);
          burst(game, shard.x, shard.y + shard.height * 0.5, shard.z, 14, 3.4, 0.6, 1, [1, 0.1647, 0.1216]);
          game.message('SCIAME');
        },
      });
      if (state.mode !== MODE.PLAY) return;

      const magnet = game.gravity.sign < 0 ? PICKUP.invertedMagnet : 1;
      game.pickups.update(dt, game.world, game.player, (type) => game.collect(type), magnet);
      if (state.mode !== MODE.PLAY) return;

      updateTnt(game, dt);
      if (state.mode !== MODE.PLAY) return;

      if (touchingEmber(game)) game.damage(RUN.emberDps * dt, 'UCCISO', true);

      const wave = game.enemies.wave;
      state.wave = wave;
      state.waveLeft = game.enemies.left;
      state.waveSize = game.enemies.waveSize;
      if (wave > 1 && state.announcedWave !== wave) {
        state.announcedWave = wave;
        const bossType = WAVES.bossAt[wave];
        if (bossType) {
          game.banner(`BOSS · ${SHARDS[bossType].boss}`, 3);
          game.audio.boss();
        } else {
          game.banner(`ONDATA ${wave}`, 2.2);
          game.audio.wave();
        }
      }

      const boss = game.enemies.boss;
      state.bossName = boss ? boss.boss : '';
      state.bossHp = boss ? Math.max(0, boss.hp) : 0;
      state.bossMax = boss ? boss.maxHp : 0;

      if (game.enemies.cleared) {
        if (wave >= RUN.winWave) {
          game.win();
          return;
        }
        if (state.announcedWave === wave) {
          state.announcedWave = wave + 0.5;
          game.banner('ONDATA SUPERATA', 1.5);
          game.message(`ONDATA ${wave + 1} IN ARRIVO`);
        }
      }

      if (state.sinceDamage > RUN.regenDelay && state.health < RUN.maxHealth) {
        state.health = Math.min(RUN.maxHealth, state.health + RUN.regenRate * dt);
      }
    },

    /**
     * The flip's shockwave: everything close loses a hit and is thrown outward. Turning over is how you
     * clear space around the body, which is what the cooldown is really paying for.
     */
    shockwave() {
      const state = game.state;
      const px = game.player.pos.x;
      const py = game.player.pos.y;
      const pz = game.player.pos.z;
      for (const shard of [...game.enemies.list]) {
        const dx = shard.x - px;
        const dy = shard.y + shard.height / 2 - py;
        const dz = shard.z - pz;
        const d = Math.hypot(dx, dy, dz);
        if (d > FLIP.shock || d < 1e-4) continue;
        const dir = [dx / d, dy / d, dz / d];
        burst(game, shard.x, shard.y + shard.height / 2, shard.z, 8, 2.6, 0.5, 0.6, [1, 0.1647, 0.1216]);
        if (game.enemies.hit(shard, game.world, dir)) game.killShard(shard);
      }
      state.shake = Math.max(state.shake, 0.4);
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
      const end = hit
        ? hit.point
        : [eye[0] + dir[0] * WEAPON.reach, eye[1] + dir[1] * WEAPON.reach, eye[2] + dir[2] * WEAPON.reach];
      game.tracers.push({ a: muzzle, b: end, t: WEAPON.tracer });

      game.player.pitch = clamp(game.player.pitch + WEAPON.recoil * game.gravity.sign, -1.5, 1.5);
      state.shake = Math.max(state.shake, 0.1);

      game.audio.shot();
      if (hit && hit.kind === 'shard') {
        game.audio.hit();
        state.hitMarker = 0.14;
        if (game.enemies.hit(hit.shard, game.world, dir)) {
          game.killShard(hit.shard);
        } else {
          burst(game, hit.point[0], hit.point[1], hit.point[2], 6, 2.2, 0.5, 0, [1, 0.1647, 0.1216]);
        }
      } else if (hit && hit.kind === 'block') {
        burst(game, hit.point[0], hit.point[1], hit.point[2], 3, 0.9, 1.2, 0, [0.86, 0.86, 0.84]);
      }
    },

    killShard(shard) {
      const state = game.state;
      const middle = shard.y + shard.height / 2;
      game.enemies.remove(shard);
      state.kills += 1;
      state.combo = Math.min(COMBO.max, state.combo + 1);
      state.comboTimer = COMBO.window;
      const multiplier = 1 + (state.combo - 1) * COMBO.step;
      const worth = Math.round(shard.score * Math.min(2, multiplier));
      state.score += worth;
      state.shake = Math.max(state.shake, shard.boss ? 1.2 : 0.22);

      // A death: the body breaks into turning pieces, a ring goes out, and the air flashes black and red.
      spawnDebris(game, shard.x, middle, shard.z, shard.size, shard.boss ? 2.6 : 1);
      ring(game, shard.x, middle, shard.z, shard.boss ? shard.size * 2.4 : shard.size * 1.2);
      burst(game, shard.x, middle, shard.z, 10 + Math.round(shard.size * 6), 2.4, 2.6, 0, [0.0314, 0.0314, 0.0392]);
      burst(game, shard.x, middle, shard.z, 5, 1.6, 0.7, 0, [1, 0.1647, 0.1216]);
      if (shard.boss) {
        game.audio.bossKill();
        game.banner(`${shard.boss} ABBATTUTO`, 2.6);
      } else {
        game.audio.kill();
      }

      if (shard.split > 0) {
        game.enemies.spawnAdds('skitter', shard.split, shard.x, shard.y, shard.z);
        game.message('SI DIVIDE');
      }

      game.pickups.drop(game.rand, shard.x, middle, shard.z);
    },

    /** One coin taken: its effect, its points, and a little white ring where it was. */
    collect(type) {
      const state = game.state;
      state.coins += 1;
      state.score += PICKUP.score;
      if (type === 'heal') {
        state.health = Math.min(RUN.maxHealth, state.health + PICKUP.heal);
        game.message(`CURA +${PICKUP.heal}`);
      } else if (type === 'ammo') {
        game.weapon.reserve += PICKUP.ammo;
        game.message(`COLPI +${PICKUP.ammo}`);
      } else if (type === 'tnt') {
        game.run.tnt += 1;
        game.message('TNT +1');
      } else if (type === 'shield') {
        state.shield = true;
        game.message('SCUDO ATTIVO');
      }
      game.audio.coin();
      burst(game, game.player.pos.x, game.player.pos.y, game.player.pos.z, 8, 1.6, 0.4, 0, [0.9569, 0.9569, 0.9412]);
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
      const color = BLOCKS[id]?.color ?? [0.9569, 0.9569, 0.9412];
      burst(game, x + 0.5, y + 0.5, z + 0.5, 5, 1.1, 1.4, 0, color);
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
      if (amount >= 2) game.audio.hurt();
      state.health -= amount;
      state.sinceDamage = 0;
      state.damageFlash = Math.min(1, state.damageFlash + amount * 0.045 + 0.18);
      if (amount >= 8) state.shake = Math.max(state.shake, Math.min(0.9, amount * 0.035));
      if (state.health <= 0) {
        state.health = 0;
        game.lose(reason);
      }
    },

    win() {
      const state = game.state;
      if (state.mode !== MODE.PLAY) return;
      state.mode = MODE.WON;
      state.message = '';
      state.banner = '';
      burst(game, game.player.pos.x, game.player.pos.y, game.player.pos.z, 60, 5, 1.6, 3, [0.9569, 0.9569, 0.9412]);
      commitBest(state);
    },

    lose(reason) {
      const state = game.state;
      if (state.mode !== MODE.PLAY) return;
      state.mode = MODE.LOST;
      state.lostReason = reason;
      state.message = '';
      state.banner = '';
      commitBest(state);
    },
  };

  game.reset(seed);
  return game;
}

function commitBest(state) {
  if (state.score > best) {
    best = state.score;
    writeBest(best);
  }
  state.best = best;
}

function fillAmbient(game) {
  const rand = game.rand;
  game.ambient.length = 0;
  const world = game.world;
  for (let i = 0; i < AMBIENT_PARTICLES; i += 1) {
    game.ambient.push({
      x: -3 + rand() * (world.sx + 6),
      y: -4 + rand() * (world.sy + 10),
      z: -3 + rand() * (world.sz + 6),
      speed: 2.2 + rand() * 3.4,
    });
  }
}

function updateAmbient(game, dt) {
  const top = game.world.sy + 6;
  for (const mote of game.ambient) {
    mote.y -= mote.speed * dt;
    if (mote.y < -4) mote.y = top;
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

/** The pieces a dead shard leaves: small boxes thrown out, turning as they fall, gone in a moment. */
function spawnDebris(game, x, y, z, size, scale) {
  const rand = game.rand;
  const count = Math.round(KILLFX.debris * Math.min(3, scale));
  for (let i = 0; i < count; i += 1) {
    const angle = rand() * Math.PI * 2;
    const rise = rand() * Math.PI - Math.PI / 2;
    const speed = 1.6 + rand() * 4.2 * Math.min(2, scale);
    game.debris.push({
      x: x + (rand() - 0.5) * size * 0.5,
      y: y + (rand() - 0.5) * size * 0.5,
      z: z + (rand() - 0.5) * size * 0.5,
      vx: Math.cos(angle) * Math.cos(rise) * speed,
      vy: Math.sin(rise) * speed + 1.5,
      vz: Math.sin(angle) * Math.cos(rise) * speed,
      size: (0.07 + rand() * 0.13) * Math.min(2, scale),
      rot: rand() * Math.PI * 2,
      rotV: (rand() - 0.5) * 16,
      life: KILLFX.life * (0.6 + rand() * 0.7),
      color: rand() < 0.35 ? [1, 0.1647, 0.1216] : [0.0314, 0.0314, 0.0392],
    });
  }
}

/** A ring on the floor, for a death or a slam: it grows and fades out. */
function ring(game, x, y, z, size) {
  game.rings.push({ x, y, z, r: 0.18, max: Math.max(0.5, size), life: KILLFX.ringLife, maxLife: KILLFX.ringLife });
}

function updateDebris(game, dt) {
  for (let i = game.debris.length - 1; i >= 0; i -= 1) {
    const p = game.debris[i];
    p.vy -= 16 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.rot += p.rotV * dt;
    p.life -= dt;
    if (p.life <= 0) game.debris.splice(i, 1);
  }
  for (let i = game.rings.length - 1; i >= 0; i -= 1) {
    const r = game.rings[i];
    r.life -= dt;
    r.r += (r.max - r.r) * Math.min(1, dt * 7);
    if (r.life <= 0) game.rings.splice(i, 1);
  }
}

function updateTracers(game, dt) {
  const list = game.tracers;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    list[i].t -= dt;
    if (list[i].t <= 0) list.splice(i, 1);
  }
}

function burst(game, x, y, z, count, speed, life, lift, color) {
  const rand = game.rand;
  const c = color ?? [0.9569, 0.9569, 0.9412];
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
      color: c,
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

  game.state.shake = Math.max(game.state.shake, 1.15);
  game.audio.explosion();
  ring(game, center[0], center[1], center[2], TNT.radius * 1.4);
  burst(game, center[0], center[1], center[2], 46, 9, 1.1, 2, [0.9569, 0.9569, 0.9412]);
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
