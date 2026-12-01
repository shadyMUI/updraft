// Everything the player reads that is not the 3D world: the corner readouts, the life bar, the gravity
// arrow, the wave counter, the coins, the combo, the five-slot hotbar, the thin crosshair with its hit
// marker, the little messages and the big wave banners, the shield frame and the red edge of a bad hit,
// plus the gun drawn as flat white and black rectangles. The title, the commands panel, the pause menu
// and the two end cards live in the same overlay; only the title's backdrop is the 45% black the world
// shows through, and the centre of the screen is never covered while a run is going.

import { BLOCKS, HOTBAR, GUN_SLOT, PALETTE, VIEW, COMBO, RUN } from './config.js';

const WHITE = PALETTE.white;
const BLACK = PALETTE.black;
const RED = PALETTE.red;

const pad4 = (n) => String(Math.max(0, Math.floor(n))).padStart(4, '0');

function clock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function multLabel(combo) {
  const value = 1 + (combo - 1) * COMBO.step;
  return `×${value.toFixed(1).replace('.', ',')}`;
}

export function createHud(uiRoot, canvas, actions) {
  const ctx = canvas.getContext('2d');
  let mode = 'title';
  let menuButtons = [];
  let slotEls = [];
  let scoreEl;
  let lifeEl;
  let fuelEl;
  let ammoEl;
  let gravEl;
  let coinsEl;
  let waveEl;
  let comboEl;
  let messageEl;
  let bannerEl;
  let bossEl;
  let bossNameEl;
  let bossFillEl;
  let hudLayer;
  let overlay;
  let flashEl;
  let last = {};

  build();

  function build() {
    hudLayer = document.createElement('div');
    hudLayer.className = 'hud-layer';
    hudLayer.innerHTML = `
      <div class="hud-tl">
        <div class="hud-score" id="hud-score">PUNTI 0000</div>
        <div class="lifebar"><div class="life-fill" id="hud-life"></div></div>
        <div class="fuelbar"><div class="fuel-fill" id="hud-fuel"></div></div>
        <div class="hud-wave" id="hud-wave"></div>
        <div class="hud-combo" id="hud-combo"></div>
      </div>
      <div class="hud-tr">
        <div class="hud-ammo" id="hud-ammo">COLPI 40/200</div>
        <div class="hud-grav" id="hud-grav">GRAVITA <b>▼</b></div>
        <div class="hud-coins" id="hud-coins">MONETE 0</div>
      </div>
      <div class="bossbar" id="hud-boss">
        <div class="boss-name" id="hud-boss-name"></div>
        <div class="boss-track"><div class="boss-fill" id="hud-boss-fill"></div></div>
      </div>
      <div class="hotbar" id="hud-hotbar"></div>
      <div class="hud-banner" id="hud-banner"></div>
      <div class="hud-message" id="hud-message"></div>
    `;
    uiRoot.appendChild(hudLayer);

    scoreEl = hudLayer.querySelector('#hud-score');
    lifeEl = hudLayer.querySelector('#hud-life');
    fuelEl = hudLayer.querySelector('#hud-fuel');
    ammoEl = hudLayer.querySelector('#hud-ammo');
    gravEl = hudLayer.querySelector('#hud-grav');
    coinsEl = hudLayer.querySelector('#hud-coins');
    waveEl = hudLayer.querySelector('#hud-wave');
    comboEl = hudLayer.querySelector('#hud-combo');
    messageEl = hudLayer.querySelector('#hud-message');
    bannerEl = hudLayer.querySelector('#hud-banner');
    bossEl = hudLayer.querySelector('#hud-boss');
    bossNameEl = hudLayer.querySelector('#hud-boss-name');
    bossFillEl = hudLayer.querySelector('#hud-boss-fill');

    const bar = hudLayer.querySelector('#hud-hotbar');
    slotEls = HOTBAR.map((item, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      const key = document.createElement('span');
      key.className = 'slot-key';
      key.textContent = item.key;
      const icon = document.createElement('span');
      icon.className = 'slot-icon';
      const count = document.createElement('span');
      count.className = 'slot-count';
      slot.append(key, icon, count);
      bar.appendChild(slot);

      return { slot, icon, count };
    });

    overlay = document.createElement('div');
    overlay.className = 'overlay';
    uiRoot.appendChild(overlay);

    flashEl = document.getElementById('flash');
  }

  function dispatch(action) {
    if (typeof actions[action] === 'function') actions[action]();
  }

  function wire() {
    menuButtons = [];
    for (const button of overlay.querySelectorAll('[data-act]')) {
      menuButtons.push(button);
      button.tabIndex = -1;
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        button.blur();
        dispatch(button.dataset.act);
      });
    }
    if (mode === 'title') {
      overlay.addEventListener('click', () => dispatch('start'));
    }
  }

  function row(label, value) {
    return `<div class="row"><span>${label}</span><span>${value}</span></div>`;
  }

  function setMode(next, game) {
    mode = next;
    overlay.innerHTML = '';
    overlay.className = 'overlay';
    hudLayer.classList.toggle('on', next === 'play' || next === 'paused');
    if (next === 'play') return;

    overlay.classList.add('on');
    if (next === 'title') {
      overlay.classList.add('shallow');
      overlay.innerHTML = `
        <div class="title-wrap">
          <h1>UPDRAFT</h1>
          <p class="sub">LA GRAVITÀ È SOLO TUA</p>
          <div class="menu">
            <button class="btn solid" data-act="start">GIOCA</button>
            <button class="btn" data-act="commands">COMANDI</button>
          </div>
          <p class="hint">INVIO O CLICK PER INIZIARE · ${RUN.winWave} ONDATE PER VINCERE</p>
        </div>
      `;
    } else if (next === 'commands') {
      overlay.classList.add('deep');
      overlay.innerHTML = `
        <div class="panel">
          <h2>COMANDI</h2>
          <div class="rows">
            ${row('WASD', 'MUOVI')}
            ${row('SPAZIO', 'SALTA')}
            ${row('SPAZIO IN ARIA', 'JETPACK')}
            ${row('SHIFT', 'INVERTI · ONDA D\'URTO')}
            ${row('CLICK SINISTRO', 'SPARA / SCAVA')}
            ${row('CLICK DESTRO', 'PIAZZA')}
            ${row('1 - 5', 'HOTBAR')}
            ${row('ROTELLA', 'HOTBAR')}
            ${row('R', 'RICARICA')}
            ${row('P', 'PAUSA')}
            ${row('ESC', 'MENU')}
            ${row('MONETE', 'CURA · COLPI · TNT · SCUDO')}
          </div>
          <p class="hint">INVIO PER TORNARE</p>
        </div>
      `;
    } else if (next === 'paused') {
      const state = game ? game.state : { wave: 0, coins: 0 };
      overlay.classList.add('deep');
      overlay.innerHTML = `
        <div class="panel pause">
          <h2>PAUSA</h2>
          <div class="rows narrow">
            ${row('ONDATA', `${Math.max(1, state.wave)} / ${RUN.winWave}`)}
            ${row('MONETE', String(state.coins))}
          </div>
          <div class="menu">
            <button class="btn solid" data-act="resume">RIPRENDI</button>
            <button class="btn" data-act="restart">RICOMINCIA</button>
            <button class="btn" data-act="title">TITOLO</button>
          </div>
          <p class="hint">P O ESC PER RIPRENDERE</p>
        </div>
      `;
    } else if (next === 'won' || next === 'lost') {
      overlay.classList.add('deep');
      const state = game
        ? game.state
        : { score: 0, time: 0, kills: 0, coins: 0, wave: 0, best: 0, lostReason: '' };
      const heading = next === 'won' ? 'VITTORIA' : state.lostReason || 'UCCISO';
      const where = next === 'won' ? `${RUN.winWave} / ${RUN.winWave}` : `${Math.max(1, state.wave)} / ${RUN.winWave}`;
      overlay.innerHTML = `
        <div class="panel end">
          <h2>${heading}</h2>
          <div class="rows">
            ${row('ONDATA', where)}
            ${row('TEMPO', clock(state.time))}
            ${row('PUNTI', pad4(state.score))}
            ${row('SHARD', String(state.kills))}
            ${row('MONETE', String(state.coins ?? 0))}
            ${row('RECORD', pad4(state.best ?? 0))}
          </div>
          <p class="hint">INVIO PER RIGIOCARE · T PER IL TITOLO</p>
        </div>
      `;
    }
    wire();
  }

  function setSelection(index) {
    menuButtons.forEach((button, i) => button.classList.toggle('sel', i === index));
  }

  /** Only touch the DOM when the value actually changed: this runs sixty times a second. */
  function text(el, key, value) {
    if (last[key] === value) return;
    last[key] = value;
    el.textContent = value;
  }

  function update(game) {
    const state = game.state;
    const reloading = game.weapon.reloading;
    const ammo = reloading ? 'RICARICA' : `COLPI ${game.weapon.mag}/${game.weapon.reserve}`;
    const gravity = game.gravity.sign > 0 ? '▼' : '▲';

    text(scoreEl, 'score', `PUNTI ${pad4(state.score)}`);
    text(ammoEl, 'ammo', ammo);
    text(coinsEl, 'coins', `MONETE ${state.coins ?? 0}`);
    text(waveEl, 'wave', state.wave > 0 ? `ONDATA ${state.wave} · ${state.waveLeft}` : '');
    text(
      comboEl,
      'combo',
      state.combo >= 2 ? `COMBO ${multLabel(state.combo)}` : '',
    );

    const life = Math.max(0, Math.min(100, state.health));
    const lifeWidth = `${life}%`;
    if (last.life !== lifeWidth) {
      last.life = lifeWidth;
      lifeEl.style.width = lifeWidth;
      lifeEl.classList.toggle('low', life < 35);
    }

    const fuel = Math.max(0, Math.min(100, (game.player.fuel / 100) * 100));
    const fuelWidth = `${fuel}%`;
    if (last.fuel !== fuelWidth) {
      last.fuel = fuelWidth;
      fuelEl.style.width = fuelWidth;
      fuelEl.classList.toggle('empty', fuel < 12);
    }

    if (last.gravity !== gravity) {
      last.gravity = gravity;
      gravEl.innerHTML = `GRAVITA <b>${gravity}</b>`;
      gravEl.classList.toggle('up', game.gravity.sign < 0);
    }

    // The hotbar's five slots.
    HOTBAR.forEach((item, i) => {
      const el = slotEls[i];
      el.slot.classList.toggle('sel', game.run.slot === i);
      let count = '';
      if (item.kind === 'block') count = String(game.run.carried[item.block] ?? 0);
      else if (item.kind === 'tnt') count = String(game.run.tnt);
      else if (item.kind === 'gun') count = String(game.weapon.mag);
      el.count.textContent = count;

      if (item.kind === 'block') {
        const color = BLOCKS[item.block].color;
        el.icon.style.background = `rgb(${Math.round(color[0] * 255)}, ${Math.round(color[1] * 255)}, ${Math.round(color[2] * 255)})`;
        el.icon.style.border = `1px solid ${BLACK}`;
        el.icon.style.height = '16px';
      } else if (item.kind === 'tnt') {
        el.icon.style.background = WHITE;
        el.icon.style.border = `2px solid ${RED}`;
        el.icon.style.height = '16px';
      } else {
        el.icon.style.background = WHITE;
        el.icon.style.border = `1px solid ${BLACK}`;
        el.icon.style.height = '6px';
      }
    });

    // The boss: its name over a bar that drains with it.
    const bossName = state.bossName ?? '';
    if (last.boss !== bossName) {
      last.boss = bossName;
      bossEl.classList.toggle('on', bossName !== '');
      bossNameEl.textContent = bossName;
    }
    if (bossName) {
      const pct = state.bossMax > 0 ? Math.max(0, (state.bossHp / state.bossMax) * 100) : 0;
      const width = `${pct}%`;
      if (last.bossWidth !== width) {
        last.bossWidth = width;
        bossFillEl.style.width = width;
      }
    }

    if (state.messageTimer > 0 && state.message !== '') {
      text(messageEl, 'message', state.message);
      messageEl.style.opacity = '0.85';
    } else {
      messageEl.style.opacity = '0';
    }

    if (state.bannerTimer > 0 && state.banner !== '') {
      text(bannerEl, 'banner', state.banner);
      bannerEl.style.opacity = String(Math.min(1, state.bannerTimer * 1.6));
    } else {
      bannerEl.style.opacity = '0';
    }

    hudLayer.classList.toggle('hurt', life < 35);
  }

  function drawCrosshair(game) {
    const cx = VIEW.width / 2;
    const cy = VIEW.height / 2;
    const gap = 5;
    const len = 9;
    ctx.lineCap = 'butt';
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass === 0 ? BLACK : WHITE;
      ctx.lineWidth = pass === 0 ? 3 : 1;
      ctx.beginPath();
      ctx.moveTo(cx - gap - len, cy);
      ctx.lineTo(cx - gap, cy);
      ctx.moveTo(cx + gap, cy);
      ctx.lineTo(cx + gap + len, cy);
      ctx.moveTo(cx, cy - gap - len);
      ctx.lineTo(cx, cy - gap);
      ctx.moveTo(cx, cy + gap);
      ctx.lineTo(cx, cy + gap + len);
      ctx.stroke();
    }

    // A hit flashes four short red ticks around the crosshair.
    const hit = game.state.hitMarker;
    if (hit > 0) {
      const spread = 12;
      ctx.strokeStyle = RED;
      ctx.lineWidth = 2;
      ctx.globalAlpha = Math.min(1, hit * 9);
      ctx.beginPath();
      ctx.moveTo(cx - spread - 4, cy - spread - 4);
      ctx.lineTo(cx - spread, cy - spread);
      ctx.moveTo(cx + spread + 4, cy - spread - 4);
      ctx.lineTo(cx + spread, cy - spread);
      ctx.moveTo(cx - spread - 4, cy + spread + 4);
      ctx.lineTo(cx - spread, cy + spread);
      ctx.moveTo(cx + spread + 4, cy + spread + 4);
      ctx.lineTo(cx + spread, cy + spread);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function rect(x, y, w, h, fill, stroke, line) {
    if (fill !== null) {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
    }
    if (stroke !== null) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = line || 3;
      ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
    }
  }

  function drawWeapon(game) {
    const weapon = game.weapon;
    const kick = weapon.kick;
    const sway = Math.sin(game.state.time * 1.7) * 2;
    const x = VIEW.width - 330;
    const y = VIEW.height - 200 - kick * 16 + sway;
    const flash = weapon.flash > 0;

    ctx.save();
    ctx.translate(x, y);

    // Stock and receiver.
    rect(0, 34, 46, 40, BLACK, null);
    rect(34, 20, 132, 46, WHITE, BLACK, 3);
    rect(44, 8, 86, 14, BLACK, null);
    // Grip and magazine.
    rect(58, 66, 32, 62, WHITE, BLACK, 3);
    rect(100, 66, 30, 48, WHITE, BLACK, 3);
    rect(103, 70, 24, 6, BLACK, null);
    rect(103, 82, 24, 6, BLACK, null);
    // Barrel and front sight.
    rect(166, 32, 78, 16, WHITE, BLACK, 3);
    rect(208, 16, 10, 18, BLACK, null);
    rect(166, 26, 22, 8, BLACK, null);

    if (flash) {
      ctx.beginPath();
      ctx.moveTo(246, 40);
      ctx.lineTo(276, 26);
      ctx.lineTo(262, 40);
      ctx.lineTo(282, 46);
      ctx.lineTo(258, 50);
      ctx.lineTo(268, 66);
      ctx.lineTo(246, 50);
      ctx.closePath();
      ctx.fillStyle = WHITE;
      ctx.fill();
      ctx.strokeStyle = BLACK;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The red edge of a wound, and the white frame of a shield. */
  function drawState(game) {
    const state = game.state;
    const hurt = Math.max(0, (35 - state.health) / 35);
    const strength = Math.min(1, hurt * 0.75 + state.damageFlash * 0.85);
    if (strength > 0.01) {
      const gradient = ctx.createRadialGradient(640, 360, 210, 640, 360, 780);
      gradient.addColorStop(0, 'rgba(255,42,31,0)');
      gradient.addColorStop(1, `rgba(255,42,31,${(0.6 * strength).toFixed(3)})`);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    }

    if (state.shield) {
      const inset = 12 + Math.sin(state.time * 4.2) * 2;
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.55 + Math.sin(state.time * 4.2) * 0.2;
      ctx.strokeRect(inset, inset, VIEW.width - inset * 2, VIEW.height - inset * 2);
      ctx.globalAlpha = 1;
    }
  }

  function frame(game) {
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    const running = game.state.mode === 'play' || game.state.mode === 'paused';
    if (running) {
      drawCrosshair(game);
      if (game.run.slot === GUN_SLOT) drawWeapon(game);
      drawState(game);
    }
    if (flashEl) flashEl.style.opacity = game.gravity.flash > 0 ? '0.85' : '0';
  }

  return { setMode, setSelection, update, frame, get mode() { return mode; } };
}
