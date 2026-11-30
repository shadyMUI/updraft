// Boot and the one loop. The page fits a 1280 x 720 stage to the window, the game advances in fixed
// 1/60 s steps, and the renderer paints the world while the HUD paints over it. ?seed=N fixes both
// islands, so a run can be replayed and shared.

import { STEP, VIEW } from './config.js';
import { createGame, MODE } from './game.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createRenderer } from './render.js';

const MAX_FRAME = 0.1;
const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const stage = document.getElementById('stage');
const canvas = document.getElementById('game');
const hudCanvas = document.getElementById('hud');
const ui = document.getElementById('ui');

const game = createGame(seed);
window.__updraft = game;
const renderer = createRenderer(canvas);

let hud = null;
let input = null;
let screen = 'title';
let accumulator = 0;
let last = performance.now();

const actions = {
  start: startRun,
  commands: openCommands,
  back: showTitle,
  resume: resumeRun,
  restart: startRun,
  title: showTitle,
};

function fit() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
}
window.addEventListener('resize', fit);
fit();

function showTitle() {
  game.reset(game.seed);
  game.state.mode = MODE.TITLE;
  screen = 'title';
  input.setEnabled(false);
  input.exitLock();
  hud.setMode('title', game);
  hud.setSelection(0);
  document.body.classList.remove('playing');
}

function openCommands() {
  screen = 'commands';
  hud.setMode('commands', game);
}

function startRun() {
  game.startRun();
  game.message('SHIFT GRAVITÀ · CLICK SPARA · 4 TNT');
  game.state.messageTimer = 4;
  screen = 'play';
  input.setEnabled(true);
  input.reset();
  input.requestLock();
  hud.setMode('play', game);
  document.body.classList.add('playing');
  accumulator = 0;
}

function pauseRun() {
  if (game.state.mode !== MODE.PLAY) return;
  game.state.mode = MODE.PAUSED;
  game.state.pauseIndex = 0;
  screen = 'paused';
  input.setEnabled(false);
  input.exitLock();
  hud.setMode('paused', game);
  hud.setSelection(0);
  document.body.classList.remove('playing');
}

function resumeRun() {
  if (game.state.mode !== MODE.PAUSED) return;
  game.state.mode = MODE.PLAY;
  screen = 'play';
  input.setEnabled(true);
  input.reset();
  input.requestLock();
  hud.setMode('play', game);
  document.body.classList.add('playing');
}

function enterEnd(kind) {
  screen = kind;
  input.setEnabled(false);
  input.exitLock();
  hud.setMode(kind, game);
  document.body.classList.remove('playing');
}

function handleMenus(controls) {
  if (screen === 'title') {
    if (controls.up || controls.down) {
      game.state.menuIndex = game.state.menuIndex === 0 ? 1 : 0;
      hud.setSelection(game.state.menuIndex);
    }
    if (controls.confirm) {
      if (game.state.menuIndex === 0) startRun();
      else openCommands();
    }
  } else if (screen === 'commands') {
    if (controls.confirm || controls.pause) showTitle();
  } else if (screen === 'paused') {
    if (controls.up || controls.down) {
      const dir = controls.up ? -1 : 1;
      game.state.pauseIndex = (game.state.pauseIndex + dir + 3) % 3;
      hud.setSelection(game.state.pauseIndex);
    }
    if (controls.confirm) {
      if (game.state.pauseIndex === 0) resumeRun();
      else if (game.state.pauseIndex === 1) startRun();
      else showTitle();
    }
    if (controls.pause) resumeRun();
  } else if (screen === 'play') {
    if (controls.pause) pauseRun();
  } else if (screen === 'won' || screen === 'lost') {
    if (controls.confirm) startRun();
    else if (controls.title) showTitle();
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, MAX_FRAME);
  last = now;

  const controls = input.consume();
  handleMenus(controls);

  accumulator += dt;
  let first = true;
  let guard = 0;
  while (accumulator >= STEP && guard < 8) {
    const stepControls = first
      ? controls
      : {
          ...controls,
          dig: 0,
          place: 0,
          slot: -1,
          flip: 0,
          reload: 0,
          pause: 0,
          confirm: 0,
          up: 0,
          down: 0,
          title: 0,
          wheel: 0,
          lookX: 0,
          lookY: 0,
        };
    game.step(STEP, stepControls);
    first = false;
    accumulator -= STEP;
    guard += 1;
    if (game.state.mode === MODE.WON && screen === 'play') enterEnd('won');
    else if (game.state.mode === MODE.LOST && screen === 'play') enterEnd('lost');
  }
  if (accumulator > STEP * 8) accumulator = 0;

  renderer.draw(game);
  hud.update(game);
  hud.frame(game);
}

if (!renderer.failed) {
  input = createInput(canvas);
  hud = createHud(ui, hudCanvas, actions);
  input.onUnlock = () => {
    if (screen === 'play') pauseRun();
  };

  hud.setMode('title', game);
  hud.setSelection(0);
  input.setEnabled(false);
  requestAnimationFrame(frame);
}
