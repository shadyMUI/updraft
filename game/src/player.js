// The player's body: a 0.6 x 1.7 x 0.6 box that moves six units a second and collides with the blocks
// one axis at a time. Because the only gravity that is ever flipped is this body's own, the same
// collision code walks a floor and a ceiling: jump pushes along the personal up, and "landing" is any
// collision in the direction the body is being pulled.

import { PLAYER } from './config.js';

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
    },

    /** Put the body's middle at a point, with no velocity. Used by the staged scenes. */
    put(x, y, z) {
      player.pos.x = x;
      player.pos.y = y;
      player.pos.z = z;
      player.vel.x = 0;
      player.vel.y = 0;
      player.vel.z = 0;
      player.knockX = 0;
      player.knockZ = 0;
      player.onGround = false;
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
     * then move and resolve x, z and y in turn. Returns { fell } when the body leaves the world.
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
        wishX = (fx * mz + rx * mx) * PLAYER.speed;
        wishZ = (fz * mz + rz * mx) * PLAYER.speed;
      }

      player.knockX *= Math.exp(-dt * 7);
      player.knockZ *= Math.exp(-dt * 7);
      player.vel.x = wishX + player.knockX;
      player.vel.z = wishZ + player.knockZ;

      if (controls.jump && player.onGround) {
        player.vel.y = PLAYER.jump * sign;
        player.onGround = false;
      }
      player.vel.y -= sign * PLAYER.gravity * dt;
      if (player.vel.y > PLAYER.maxFall) player.vel.y = PLAYER.maxFall;
      if (player.vel.y < -PLAYER.maxFall) player.vel.y = -PLAYER.maxFall;

      moveAxis(world, player.pos, 0, player.vel.x * dt);
      moveAxis(world, player.pos, 2, player.vel.z * dt);

      player.onGround = false;
      const amountY = player.vel.y * dt;
      const hitY = moveAxis(world, player.pos, 1, amountY);
      if (hitY) {
        if (amountY * sign < 0) player.onGround = true;
        player.vel.y = 0;
      }

      const walking = player.onGround && len > 0.001;
      player.bobPhase += dt * (walking ? 10 : 2);
      player.bobAmount += ((walking ? 1 : 0) - player.bobAmount) * Math.min(1, dt * 8);

      if (player.pos.y < -6 || player.pos.y > 46) return { fell: true };
      return { fell: false };
    },
  };
  return player;
}
