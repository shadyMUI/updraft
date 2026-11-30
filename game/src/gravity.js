// The player's own gravity: a sign that is +1 (down) or -1 (up), and nothing else in the world ever
// changes it. A flip is on a short cooldown, flashes the screen white for a moment, and rolls the
// camera over 180 degrees so the island you were standing under becomes the floor.

import { FLIP } from './config.js';

const smooth = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function createGravity() {
  const gravity = {
    sign: 1,
    cooldown: 0,
    flash: 0,
    roll: 0,
    rollFrom: 0,
    rollTo: 0,
    rollT: 1,

    reset() {
      gravity.sign = 1;
      gravity.cooldown = 0;
      gravity.flash = 0;
      gravity.roll = 0;
      gravity.rollFrom = 0;
      gravity.rollTo = 0;
      gravity.rollT = 1;
    },

    /** Turn gravity over, unless the cooldown is still running. Returns whether it turned. */
    flip() {
      if (gravity.cooldown > 0) return false;
      gravity.sign *= -1;
      gravity.cooldown = FLIP.cooldown;
      gravity.flash = FLIP.flash;
      gravity.rollFrom = gravity.roll;
      gravity.rollTo = gravity.sign > 0 ? 0 : Math.PI;
      gravity.rollT = 0;
      return true;
    },

    update(dt) {
      if (gravity.cooldown > 0) gravity.cooldown = Math.max(0, gravity.cooldown - dt);
      if (gravity.flash > 0) gravity.flash = Math.max(0, gravity.flash - dt);
      if (gravity.rollT < 1) {
        gravity.rollT = Math.min(1, gravity.rollT + dt / FLIP.time);
        gravity.roll = gravity.rollFrom + (gravity.rollTo - gravity.rollFrom) * smooth(gravity.rollT);
      }
    },
  };
  return gravity;
}
