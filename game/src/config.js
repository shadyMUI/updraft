// UPDRAFT: every number the game is tuned with, in one place. One fixed simulation step, the
// world's size, the seven block kinds, the player's body and personal gravity, the weapon, the
// shards, TNT and the run's rules. Blocks are unit cubes; y is up; seconds and units throughout.

/** One fixed simulation step, in seconds. */
export const STEP = 1 / 60;
/** The drawing surface, in pixels; the stage is scaled to fit the window. */
export const VIEW = { width: 1280, height: 720 };
/** The vertical field of view of the first-person camera, in degrees. */
export const FOV = 80;
/** The world volume, in blocks: 56 x 40 x 56. */
export const WORLD = { sx: 56, sy: 40, sz: 56 };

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
  { key: 'air', name: 'ARIA', color: null, solid: false, opaque: false, loose: false, lethal: false },
  { key: 'turf', name: 'TURF', color: [0.9569, 0.9569, 0.9412], solid: true, opaque: true, loose: false, lethal: false },
  { key: 'clay', name: 'CLAY', color: [0.9569, 0.9569, 0.9412], solid: true, opaque: true, loose: false, lethal: false },
  { key: 'slate', name: 'SLATE', color: [0.8627, 0.8627, 0.8392], solid: true, opaque: true, loose: false, lethal: false },
  { key: 'grit', name: 'GRIT', color: [0.9098, 0.8863, 0.8235], solid: true, opaque: true, loose: true, lethal: false },
  { key: 'ember', name: 'EMBER', color: [1.0, 0.1647, 0.1216], solid: false, opaque: false, loose: false, lethal: true },
  { key: 'rind', name: 'RIND', color: [0.0314, 0.0314, 0.0392], solid: true, opaque: true, loose: false, lethal: false },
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

/** A flip: the cooldown, how long the camera takes to roll over, and the white flash at the press. */
export const FLIP = { cooldown: 0.6, time: 0.35, flash: 0.08 };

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

/** The one enemy: a black shard with a red eye, dead in a single hit. */
export const ENEMY = {
  size: 0.8,
  speed: 3.2,
  firstWave: 5,
  perWave: 2,
  maxAlive: 26,
  score: 100,
  touch: 10,
  iframe: 1.0,
};

/**
 * Three shapes of shard, introduced wave by wave: the plain one, a thin fast runner, and a fat brute
 * that takes two hits. Each brings its own size, pace and value; the body never changes.
 */
export const SHARDS = {
  base: { hp: 1, speed: 3.2, size: 0.8, score: 100 },
  runner: { hp: 1, speed: 4.8, size: 0.6, score: 150 },
  brute: { hp: 2, speed: 2.3, size: 1.15, score: 200 },
};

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
