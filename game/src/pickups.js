// The coins a killed shard leaves behind. A coin is a point with one effect: it falls under the world's
// gravity until it finds a floor, rests there spinning, and is pulled in once the player comes close,
// then hands its effect back to the run. Nothing here decides what a coin does: game.js does.

import { DROPS, PICKUP } from './config.js';

export function createPickups() {
  const list = [];

  /** One weighted roll over DROPS: what a shard leaves behind. */
  function roll(rand) {
    const total = DROPS.reduce((sum, drop) => sum + drop.weight, 0);
    let value = rand() * total;
    for (const drop of DROPS) {
      value -= drop.weight;
      if (value <= 0) return drop.type;
    }
    return DROPS[0].type;
  }

  function drop(rand, x, y, z, type) {
    const kind = type ?? roll(rand);
    if (kind === 'none') return;
    list.push({
      x,
      y,
      z,
      vy: 0,
      type: kind,
      spin: rand() * Math.PI * 2,
      age: 0,
      settled: false,
    });
  }

  /**
   * Every coin a step: magnet, fall, rest, expire. Calls onGrab(type) for each one taken. `magnetScale`
   * widens the pull while the body is upside down, so a flip sweeps the floor of what it dropped.
   */
  function update(dt, world, player, onGrab, magnetScale = 1) {
    const magnet = PICKUP.magnet * magnetScale;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const coin = list[i];
      coin.age += dt;
      coin.spin += dt * 2.4;

      if (coin.age > PICKUP.life) {
        list.splice(i, 1);
        continue;
      }

      const dx = player.pos.x - coin.x;
      const dy = player.pos.y - 0.15 - coin.y;
      const dz = player.pos.z - coin.z;
      const dist = Math.hypot(dx, dy, dz);

      if (dist < PICKUP.grab) {
        list.splice(i, 1);
        onGrab(coin.type, coin);
        continue;
      }
      if (dist < magnet) {
        const k = Math.min(1, (PICKUP.speed * dt) / (dist || 1));
        coin.x += dx * k;
        coin.y += dy * k;
        coin.z += dz * k;
        coin.vy = 0;
        continue;
      }

      coin.vy = Math.max(-PICKUP.fallSpeed, coin.vy - 26 * dt);
      coin.y += coin.vy * dt;

      const cx = Math.floor(coin.x);
      const cz = Math.floor(coin.z);
      const bottom = Math.floor(coin.y - PICKUP.size / 2);
      if (coin.vy <= 0 && world.solid(cx, bottom, cz)) {
        coin.y = bottom + 1 + PICKUP.size / 2;
        coin.vy = 0;
        coin.settled = true;
      }

      // Never leave a coin buried in a block: push it up until it is clear.
      for (let guard = 0; guard < 8 && world.solid(Math.floor(coin.x), Math.floor(coin.y), Math.floor(coin.z)); guard += 1) {
        coin.y += 0.5;
      }
    }
  }

  function reset() {
    list.length = 0;
  }

  return { list, drop, update, reset };
}
