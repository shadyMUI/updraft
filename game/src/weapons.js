// The one weapon: a hitscan machine gun. Eight shots a second while the trigger is held, thirty in
// the magazine and a hundred and twenty in reserve, a 1.2 s reload. Every shot is a ray from the
// middle of the screen, and the voxel walk below (Amanatides and Woo's DDA) finds the first block it
// meets, while the same ray is tested against every shard's box: whichever is nearer is what is hit.

import { WEAPON } from './config.js';

/** The first solid block along a ray, or null. Returns the cell, the face normal and the hit point. */
export function raycastBlock(world, origin, dir, reach) {
  let x = Math.floor(origin[0]);
  let y = Math.floor(origin[1]);
  let z = Math.floor(origin[2]);

  const stepX = dir[0] > 0 ? 1 : dir[0] < 0 ? -1 : 0;
  const stepY = dir[1] > 0 ? 1 : dir[1] < 0 ? -1 : 0;
  const stepZ = dir[2] > 0 ? 1 : dir[2] < 0 ? -1 : 0;

  const deltaX = stepX === 0 ? Infinity : Math.abs(1 / dir[0]);
  const deltaY = stepY === 0 ? Infinity : Math.abs(1 / dir[1]);
  const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dir[2]);

  let maxX = stepX > 0 ? (x + 1 - origin[0]) / dir[0] : stepX < 0 ? (x - origin[0]) / dir[0] : Infinity;
  let maxY = stepY > 0 ? (y + 1 - origin[1]) / dir[1] : stepY < 0 ? (y - origin[1]) / dir[1] : Infinity;
  let maxZ = stepZ > 0 ? (z + 1 - origin[2]) / dir[2] : stepZ < 0 ? (z - origin[2]) / dir[2] : Infinity;

  let normal = [0, 0, 0];
  let t = 0;
  for (let guard = 0; guard < 512; guard += 1) {
    if (world.solid(x, y, z)) {
      return {
        block: { x, y, z },
        normal,
        dist: t,
        point: [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t],
      };
    }
    if (maxX < maxY && maxX < maxZ) {
      x += stepX;
      t = maxX;
      maxX += deltaX;
      normal = [-stepX, 0, 0];
    } else if (maxY < maxZ) {
      y += stepY;
      t = maxY;
      maxY += deltaY;
      normal = [0, -stepY, 0];
    } else {
      z += stepZ;
      t = maxZ;
      maxZ += deltaZ;
      normal = [0, 0, -stepZ];
    }
    if (t > reach) return null;
  }
  return null;
}

/** Where a ray enters a box, or null: the slab test, one axis at a time. */
function rayBox(origin, dir, min, max) {
  let near = 0;
  let far = Infinity;
  for (let axis = 0; axis < 3; axis += 1) {
    if (Math.abs(dir[axis]) < 1e-8) {
      if (origin[axis] < min[axis] || origin[axis] > max[axis]) return null;
      continue;
    }
    let t1 = (min[axis] - origin[axis]) / dir[axis];
    let t2 = (max[axis] - origin[axis]) / dir[axis];
    if (t1 > t2) {
      const swap = t1;
      t1 = t2;
      t2 = swap;
    }
    near = Math.max(near, t1);
    far = Math.min(far, t2);
    if (near > far) return null;
  }
  return near;
}

/** The first thing the ray meets, block or shard, whichever is nearer. */
export function raycast(world, shards, origin, dir, reach) {
  const blockHit = raycastBlock(world, origin, dir, reach);
  let best = null;
  if (blockHit !== null) {
    best = {
      kind: 'block',
      dist: blockHit.dist,
      point: blockHit.point,
      block: blockHit.block,
      normal: blockHit.normal,
      shard: null,
    };
  }
  for (const shard of shards) {
    const half = shard.size / 2;
    const tall = shard.height ?? shard.size;
    const min = [shard.x - half, shard.y, shard.z - half];
    const max = [shard.x + half, shard.y + tall, shard.z + half];
    const t = rayBox(origin, dir, min, max);
    if (t === null || t < 0 || t > reach) continue;
    if (best !== null && t >= best.dist) continue;
    best = {
      kind: 'shard',
      dist: t,
      point: [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t],
      block: null,
      normal: null,
      shard,
    };
  }
  return best;
}

export function createWeapon() {
  const weapon = {
    mag: WEAPON.mag,
    reserve: WEAPON.reserve,
    cooldown: 0,
    reloading: false,
    reloadT: 0,
    flash: 0,
    kick: 0,

    reset() {
      weapon.mag = WEAPON.mag;
      weapon.reserve = WEAPON.reserve;
      weapon.cooldown = 0;
      weapon.reloading = false;
      weapon.reloadT = 0;
      weapon.flash = 0;
      weapon.kick = 0;
    },

    update(dt) {
      if (weapon.cooldown > 0) weapon.cooldown = Math.max(0, weapon.cooldown - dt);
      if (weapon.flash > 0) weapon.flash = Math.max(0, weapon.flash - dt);
      if (weapon.kick > 0) weapon.kick = Math.max(0, weapon.kick - dt * 6);
      if (weapon.reloading) {
        weapon.reloadT -= dt;
        if (weapon.reloadT <= 0) {
          const room = WEAPON.mag - weapon.mag;
          const taken = Math.min(room, weapon.reserve);
          weapon.mag += taken;
          weapon.reserve -= taken;
          weapon.reloading = false;
          weapon.reloadT = 0;
        }
      }
    },

    /** Start a reload if there is anything to reload with. */
    reload() {
      if (weapon.reloading) return false;
      if (weapon.mag >= WEAPON.mag || weapon.reserve <= 0) return false;
      weapon.reloading = true;
      weapon.reloadT = WEAPON.reload;
      return true;
    },

    /** One trigger pull, if the gun is ready. */
    tryFire() {
      if (weapon.reloading || weapon.cooldown > 0) return false;
      if (weapon.mag <= 0) {
        weapon.reload();
        return false;
      }
      weapon.mag -= 1;
      weapon.cooldown = 1 / WEAPON.rate;
      weapon.flash = 0.05;
      weapon.kick = 1;
      return true;
    },
  };
  return weapon;
}
