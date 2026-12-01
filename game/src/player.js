// The player's body: a 0.6 x 1.7 x 0.6 box that moves six units a second and collides with the blocks
// one axis at a time. Because the only gravity that is ever flipped is this body's own, the same
// collision code walks a floor and a ceiling: jump pushes along the personal up, and "landing" is any
// collision in the direction the body is being pulled.
//
// Three small forgivings make the body feel solid rather than slippery: a jump that lands a moment
// after the ledge does (coyote time), a jump pressed a moment before the landing (buffer), and a step
// up onto a single block when walking into one. Held in the air, the jump becomes the jetpack.
//
// While the gravity is inverted the camera rolls over, so the axis the player sees as "right" is the
// world's left: every lateral input and the mouse turn are multiplied by the sign, or the body would
// strafe the wrong way upside down.

import { PLAYER, JUMP, JETPACK } from './config.js';

const HALF_W = PLAYER.width / 2;
const HALF_H = PLAYER.height / 2;
const HALF_D = PLAYER.depth / 2;
const EPS = 1e-4;

/**
 * Move one axis and resolve against every solid cell the box then overlaps. The bounds are taken from
 * all the collisions, so a box pressed into a corner is pushed out to the nearest face, whichever way
 * it was travelling.
 */
function moveAxis(world, pos, axis, amount) {
  if (amount === 0) return false;
  if (axis === 0) pos.x += amount;
  else if (axis === 1) pos.y += amount;
  else pos.z += amount;

  const x0 = Math.floor(pos.x - HALF_W + 1e-6);
  const x1 = Math.floor(pos.x + HALF_W - 1e-6);
  const y0 = Math.floor(pos.y - HALF_H + 1e-6);
  const y1 = Math.floor(pos.y + HALF_H - 1e-6);
  const z0 = Math.floor(pos.z - HALF_D + 1e-6);
  const z1 = Math.floor(pos.z + HALF_D - 1e-6);

  let hit = false;
  let bound = amount > 0 ? Infinity : -Infinity;
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        if (!world.solid(x, y, z)) continue;
        hit = true;
        if (axis === 0) bound = amount > 0 ? Math.min(bound, x) : Math.max(bound, x + 1);
        else if (axis === 1) bound = amount > 0 ? Math.min(bound, y) : Math.max(bound, y + 1);
        else bound = amount > 0 ? Math.min(bound, z) : Math.max(bound, z + 1);
      }
    }
  }
  if (!hit) return false;
  if (axis === 0) pos.x = amount > 0 ? bound - HALF_W - EPS : bound + HALF_W + EPS;
  else if (axis === 1) pos.y = amount > 0 ? bound - HALF_H - EPS : bound + HALF_H + EPS;
  else pos.z = amount > 0 ? bound - HALF_D - EPS : bound + HALF_D + EPS;
  return true;
}

export function createPlayer() {
  const player = {
    pos: { x: 28, y: 20, z: 28 },
    vel: { x: 0, y: 0, z: 0 },
    yaw: 0.7,
    pitch: -0.05,
    onGround: false,
    knockX: 0,
    knockZ: 0,
    bobPhase: 0,
    bobAmount: 0,
    coyote: 0,
    buffer: 0,
    fuel: JETPACK.fuel,
    jetting: false,

    /** Stand on the low island's floor, near the middle, facing the void. */
    spawn(world) {
      const points = world.surfaceSpawnPoints();
      let best = null;
      let bestDist = Infinity;
      for (const point of points) {
        const dx = point.x - world.sx / 2;
        const dz = point.z - world.sz / 2;
        const dist = dx * dx + dz * dz;
        if (dist < bestDist) {
          bestDist = dist;
          best = point;
        }
      }
      const x = best ? best.x : world.sx / 2 + 0.5;
      const y = best ? best.y : 17;
      const z = best ? best.z : world.sz / 2 + 0.5;
      player.pos.x = x;
      player.pos.y = y + HALF_H;
      player.pos.z = z;
      player.vel.x = 0;
      player.vel.y = 0;
      player.vel.z = 0;
      player.yaw = 0.8;
      player.pitch = -0.04;
      player.onGround = true;
      player.knockX = 0;
      player.knockZ = 0;
      player.bobPhase = 0;
      player.bobAmount = 0;
      player.coyote = 0;
      player.buffer = 0;
      player.fuel = JETPACK.fuel;
      player.jetting = false;
    },

    /** A shove away from a shard: decays over a few tenths of a second. */
    shove(dx, dz) {
      player.knockX += dx;
      player.knockZ += dz;
    },

    /** The eye, offset toward the personal up and shaken by the walk. */
    eye(sign) {
      const bob = Math.sin(player.bobPhase) * 0.03 * player.bobAmount * sign;
      return [player.pos.x, player.pos.y + PLAYER.eye * sign + bob, player.pos.z];
    },

    /**
     * One step: read the controls, accelerate toward the personal down, jump along the personal up,
     * then move and resolve x, z and y in turn. Returns { fell, impact } where impact is how fast the
     * body arrived on the ground, for the dust the renderer kicks up.
     */
    update(dt, controls, world, sign) {
      const fx = Math.sin(player.yaw);
      const fz = -Math.cos(player.yaw);
      const rx = Math.cos(player.yaw);
      const rz = Math.sin(player.yaw);

      let mx = controls.moveX;
      let mz = controls.moveZ;
      const len = Math.hypot(mx, mz);
      let wishX = 0;
      let wishZ = 0;
      if (len > 0.001) {
        mx /= len;
        mz /= len;
        wishX = (fx * mz + rx * mx * sign) * PLAYER.speed;
        wishZ = (fz * mz + rz * mx * sign) * PLAYER.speed;
      }

      player.knockX *= Math.exp(-dt * 7);
      player.knockZ *= Math.exp(-dt * 7);
      player.vel.x = wishX + player.knockX;
      player.vel.z = wishZ + player.knockZ;

      const grounded = player.onGround;
      if (grounded) player.coyote = JUMP.coyote;
      else if (player.coyote > 0) player.coyote = Math.max(0, player.coyote - dt);
      if (controls.jumpPressed) player.buffer = JUMP.buffer;
      else if (player.buffer > 0) player.buffer = Math.max(0, player.buffer - dt);

      if (player.buffer > 0 && (grounded || player.coyote > 0)) {
        player.vel.y = PLAYER.jump * sign;
        player.onGround = false;
        player.coyote = 0;
        player.buffer = 0;
        player.bobAmount = 0;
      }

      player.vel.y -= sign * PLAYER.gravity * dt;

      // The jetpack: held jump away from the ground, along the personal up, while there is fuel.
      const rise = player.vel.y * sign;
      if (controls.jump && !grounded && player.coyote <= 0 && player.fuel > 0 && rise < JETPACK.maxRise) {
        player.vel.y += sign * JETPACK.thrust * dt;
        player.fuel = Math.max(0, player.fuel - JETPACK.drain * dt);
        player.jetting = true;
      } else {
        player.jetting = false;
      }
      if (grounded) player.fuel = Math.min(JETPACK.fuel, player.fuel + JETPACK.refill * dt);

      if (player.vel.y > PLAYER.maxFall) player.vel.y = PLAYER.maxFall;
      if (player.vel.y < -PLAYER.maxFall) player.vel.y = -PLAYER.maxFall;

      const startX = player.pos.x;
      const startY = player.pos.y;
      const startZ = player.pos.z;
      const dx = player.vel.x * dt;
      const dz = player.vel.z * dt;

      let blocked = moveAxis(world, player.pos, 0, dx);
      blocked = moveAxis(world, player.pos, 2, dz) || blocked;

      // Walk into a single block while standing: try the same move from one block higher, and keep it
      // only if it gets the body further along than the pushed-back attempt did.
      if (blocked && grounded && (dx !== 0 || dz !== 0)) {
        const lowX = player.pos.x;
        const lowY = player.pos.y;
        const lowZ = player.pos.z;
        player.pos.x = startX;
        player.pos.y = startY;
        player.pos.z = startZ;
        moveAxis(world, player.pos, 1, JUMP.stepUp * sign);
        moveAxis(world, player.pos, 0, dx);
        moveAxis(world, player.pos, 2, dz);
        const climbed = Math.hypot(player.pos.x - startX, player.pos.z - startZ);
        const crawled = Math.hypot(lowX - startX, lowZ - startZ);
        if (climbed < crawled + 0.05) {
          player.pos.x = lowX;
          player.pos.y = lowY;
          player.pos.z = lowZ;
        } else {
          player.vel.y = 0;
        }
      }

      player.onGround = false;
      const amountY = player.vel.y * dt;
      const impact = amountY * sign < 0 ? Math.abs(player.vel.y) : 0;
      const hitY = moveAxis(world, player.pos, 1, amountY);
      if (hitY) {
        if (amountY * sign < 0) player.onGround = true;
        player.vel.y = 0;
      }

      const walking = player.onGround && len > 0.001;
      player.bobPhase += dt * (walking ? 10 : 2);
      player.bobAmount += ((walking ? 1 : 0) - player.bobAmount) * Math.min(1, dt * 8);

      if (player.pos.y < -6 || player.pos.y > world.sy + 6) return { fell: true, impact: 0 };
      return { fell: false, impact: hitY ? impact : 0 };
    },
  };
  return player;
}
