// UPDRAFT: every number the game is tuned with, in one place. One fixed simulation step, the
// world's size, the seven block kinds, the player's body and personal gravity, the weapon, the
// shards, TNT and the run's rules. Blocks are unit cubes; y is up; seconds and units throughout.

/** One fixed simulation step, in seconds. */
export const STEP = 1 / 60;
/** The drawing surface, in pixels; the stage is scaled to fit the window. */
export const VIEW = { width: 1280, height: 720 };
/** The vertical field of view of the first-person camera, in degrees. */
export const FOV = 80;
/** The world volume, in blocks: 72 x 48 x 72 — wider islands, more room to fly. */
export const WORLD = { sx: 72, sy: 48, sz: 72 };

/** The atlas layers of the procedural texture array. Layer 0 is flat white, for everything untextured. */
export const TEX = { flat: 0, turf: 1, clay: 2, slate: 3, grit: 4, ember: 5, rind: 6 };

/** The three colours of the whole game, and nothing else. */
export const PALETTE = {
  white: '#f4f4f0',
  black: '#08080a',
  red: '#ff2a1f',
};

export const AIR = 0;
export const TURF = 1;
export const CLAY = 2;
export const SLATE = 3;
export const GRIT = 4;
export const EMBER = 5;
export const RIND = 6;

/** Flat faces, fixed shade: tops catch the light, sides are a little darker, undersides darker still. */
export const SHADE = { top: 1.0, side: 0.86, bottom: 0.7 };

/**
 * The seven block kinds. `solid` stops the body and the shards; `opaque` hides the face behind it;
 * `loose` blocks fall one cell at a time with the world's gravity; ember is not solid, it is what
 * burns; rind is the indestructible shell of each island.
 */
export const BLOCKS = [
  { key: 'air', name: 'ARIA', color: null, tex: TEX.flat, solid: false, opaque: false, loose: false, lethal: false },
  { key: 'turf', name: 'TURF', color: [0.9569, 0.9569, 0.9412], tex: TEX.turf, solid: true, opaque: true, loose: false, lethal: false },
  { key: 'clay', name: 'CLAY', color: [0.9569, 0.9569, 0.9412], tex: TEX.clay, solid: true, opaque: true, loose: false, lethal: false },
  { key: 'slate', name: 'SLATE', color: [0.8627, 0.8627, 0.8392], tex: TEX.slate, solid: true, opaque: true, loose: false, lethal: false },
  { key: 'grit', name: 'GRIT', color: [0.9098, 0.8863, 0.8235], tex: TEX.grit, solid: true, opaque: true, loose: true, lethal: false },
  { key: 'ember', name: 'EMBER', color: [1.0, 0.1647, 0.1216], tex: TEX.ember, solid: false, opaque: false, loose: false, lethal: true },
  { key: 'rind', name: 'RIND', color: [0.0314, 0.0314, 0.0392], tex: TEX.rind, solid: true, opaque: true, loose: false, lethal: false },
];

/** How often, in seconds, a loose block takes one step down. World gravity, always downward. */
export const FALL_EVERY = 0.12;

/** The body: a narrow box, quick, with a short hop and a generous reach. */
export const PLAYER = {
  width: 0.6,
  depth: 0.6,
  height: 1.7,
  speed: 6,
  jump: 9,
  gravity: 26,
  maxFall: 30,
  eye: 0.68,
  reach: 40,
};

/**
 * A flip: the cooldown, how long the camera takes to roll over, the white flash at the press, and the
 * shockwave that goes out from the body — the flip is a weapon, not only a way up.
 */
export const FLIP = { cooldown: 0.6, time: 0.35, flash: 0.08, shock: 3.8, shockDamage: 1 };

/** The one weapon: a hitscan machine gun. */
export const WEAPON = {
  rate: 8,
  mag: 40,
  reserve: 200,
  reload: 1.2,
  reach: 40,
  tracer: 0.08,
  recoil: 0.004,
};

/** The enemies in general: how many, how fast they arrive, and what a touch costs. */
export const ENEMY = {
  size: 0.8,
  speed: 3.2,
  firstWave: 6,
  perWave: 3,
  maxAlive: 40,
  score: 100,
  touch: 10,
  iframe: 1.0,
};

/**
 * Eleven kinds of shard plus the two bosses. `size` is the width and depth of the box, `height` its
 * vertical extent from `y`, `fly` marks those that ignore the islands, and `behavior` is the pattern the
 * enemy body runs: a walker, a leaper, a charger, a circler, a diver, a sniper or a boss.
 */
export const SHARDS = {
  crawler: { hp: 1, speed: 2.7, size: 0.78, height: 0.62, score: 100, fly: false, behavior: 'walk' },
  skitter: { hp: 1, speed: 4.3, size: 0.46, height: 0.34, score: 80, fly: false, behavior: 'walk' },
  darter: { hp: 1, speed: 4.9, size: 0.5, height: 1.0, score: 150, fly: false, behavior: 'walk' },
  brute: { hp: 3, speed: 1.9, size: 1.2, height: 1.05, score: 250, fly: false, behavior: 'walk' },
  leaper: { hp: 2, speed: 3.2, size: 0.72, height: 0.58, score: 180, fly: false, behavior: 'leap' },
  charger: { hp: 2, speed: 5.2, size: 0.9, height: 0.8, score: 220, fly: false, behavior: 'charge' },
  splitter: { hp: 2, speed: 2.4, size: 0.95, height: 0.95, score: 200, fly: false, behavior: 'walk', split: 3 },
  drone: { hp: 1, speed: 3.3, size: 0.62, height: 0.5, score: 175, fly: true, behavior: 'fly' },
  spore: { hp: 2, speed: 2.7, size: 0.8, height: 0.7, score: 220, fly: true, behavior: 'bomb' },
  sniper: { hp: 2, speed: 2.2, size: 0.66, height: 0.72, score: 260, fly: true, behavior: 'sniper', cadence: 2.4, shot: 11, damage: 12 },
  warden: {
    hp: 46, speed: 1.7, size: 2.5, height: 2.4, score: 2500, fly: false, behavior: 'boss', boss: 'WARDEN',
    cadence: 2.6, shot: 9, damage: 16,
  },
  monolith: {
    hp: 74, speed: 1.5, size: 3.1, height: 2.9, score: 5000, fly: true, behavior: 'boss', boss: 'MONOLITE',
    cadence: 1.9, shot: 10, damage: 15,
  },
};

/** Which wave brings which boss, and how many small shards come with it. */
export const WAVES = { bossAt: { 4: 'warden', 8: 'monolith' }, adds: 4 };

/** The two bosses alternate between an area attack, a volley and calling in more shards. */
export const BOSS = {
  slamRadius: 7.5,
  slamDamage: 18,
  volley: 6,
  spread: 0.5,
  summon: 3,
};

/** A death: shards of the body, a ring, and a short red flash. */
export const KILLFX = { debris: 9, life: 0.9, ring: 2.4, ringLife: 0.45 };

/** Enemy shots: slow enough to be dodged, and they die against a block. */
export const SHOT = { size: 0.26, life: 3.2, damage: 12 };

/** The audio mix: a quiet master, because everything here is synthesised on the fly. */
export const AUDIO = { master: 0.32 };

/**
 * The jetpack: held jump in the air burns fuel and pushes along the personal up. Fuel comes back while
 * the body stands on something, so a long flight is always paid for by a landing.
 */
export const JETPACK = { fuel: 100, drain: 30, refill: 24, thrust: 46, maxRise: 10 };

/**
 * What a killed shard can leave behind, as weights: most of the time a coin, sometimes nothing. The
 * plain shard is the common case, so the floor does not turn into a carpet of coins.
 */
export const DROPS = [
  { type: 'heal', weight: 30 },
  { type: 'ammo', weight: 26 },
  { type: 'tnt', weight: 11 },
  { type: 'shield', weight: 7 },
  { type: 'none', weight: 26 },
];

/** A pickup: a spinning coin that falls, is pulled in and then does its one thing. */
export const PICKUP = {
  size: 0.42,
  magnet: 2.2,
  /** How much wider the pull is while the body is upside down: the flip is how you vacuum the floor. */
  invertedMagnet: 2.2,
  grab: 0.85,
  fallSpeed: 9,
  speed: 7,
  life: 30,
  heal: 25,
  ammo: 24,
  score: 25,
  shieldTime: 3,
};

/** Killing shards in quick succession multiplies what they are worth, up to a point. */
export const COMBO = { window: 2.4, max: 3, step: 0.5 };

/** The body's forgiveness: a late jump, an early jump, and a step up onto one block. */
export const JUMP = { coyote: 0.11, buffer: 0.13, stepUp: 1.02 };

/** TNT: lit the moment it is placed, and everything it touches within its radius. */
export const TNT = {
  fuse: 1.2,
  radius: 2.2,
  killRadius: 3,
  damage: 40,
  damageRange: 6,
  count: 3,
  size: 0.7,
};

/** The run: how many waves it takes to win, the body's life, and how it comes back. */
export const RUN = {
  winWave: 8,
  maxHealth: 100,
  regenDelay: 4,
  regenRate: 1.6,
  emberDps: 25,
};

/** The white motes that always fall through the void: the world's gravity, against the player's. */
export const AMBIENT_PARTICLES = 300;
/** How long a line of the HUD's little messages stays up. */
export const MESSAGE_TIME = 1.6;

/**
 * The five hotbar slots. Slots 0-2 place blocks, 3 places TNT (which lights at once), 4 holds the
 * gun. `start` is what the run carries of it.
 */
export const HOTBAR = [
  { kind: 'block', block: CLAY, key: '1', label: 'CLAY', start: 24 },
  { kind: 'block', block: SLATE, key: '2', label: 'SLATE', start: 16 },
  { kind: 'block', block: GRIT, key: '3', label: 'GRIT', start: 12 },
  { kind: 'tnt', key: '4', label: 'TNT', start: TNT.count },
  { kind: 'gun', key: '5', label: 'GUN' },
];

/** The gun's slot in the hotbar. */
export const GUN_SLOT = 4;
