// Everything the player reads that is not the 3D world: the corner readouts, the life bar, the gravity
// arrow, the five-slot hotbar, the thin crosshair, the little messages, and the gun drawn as flat white
// and black rectangles in the bottom right corner. The title, the commands panel, the pause menu and the
// two end cards live in the same overlay; only the title's backdrop is the 45% black the world shows
// through, and the centre of the screen is never covered while a run is going.

import { BLOCKS, HOTBAR, GUN_SLOT, PALETTE, VIEW } from './config.js';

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

export function createHud(uiRoot, canvas, actions) {
  const ctx = canvas.getContext('2d');
  let mode = 'title';
  let menuButtons = [];
  let slotEls = [];
  let scoreEl;
  let lifeEl;
  let ammoEl;
  let gravEl;
  let messageEl;
  let hudLayer;
  let overlay;
  let flashEl;

  build();

  function build() {
    hudLayer = document.createElement('div');
    hudLayer.className = 'hud-layer';
    hudLayer.innerHTML = `
      <div class="hud-tl">
        <div class="hud-score" id="hud-score">PUNTI 0000</div>
        <div class="lifebar"><div class="life-fill" id="hud-life"></div></div>
      </div>
      <div class="hud-tr">
        <div class="hud-ammo" id="hud-ammo">COLPI 30/120</div>
        <div class="hud-grav" id="hud-grav">GRAVITA <b>▼</b></div>
      </div>
      <div class="hotbar" id="hud-hotbar"></div>
      <div class="hud-message" id="hud-message"></div>
    `;
    uiRoot.appendChild(hudLayer);

    scoreEl = hudLayer.querySelector('#hud-score');
    lifeEl = hudLayer.querySelector('#hud-life');
    ammoEl = hudLayer.querySelector('#hud-ammo');
    gravEl = hudLayer.querySelector('#hud-grav');
    messageEl = hudLayer.querySelector('#hud-message');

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
          <p class="hint">INVIO O CLICK PER INIZIARE</p>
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
            ${row('SHIFT', 'INVERTI GRAVITÀ')}
            ${row('CLICK SINISTRO', 'SPARA / SCAVA')}
            ${row('CLICK DESTRO', 'PIAZZA')}
            ${row('1 - 5', 'HOTBAR')}
            ${row('ROTELLA', 'HOTBAR')}
            ${row('R', 'RICARICA')}
            ${row('P', 'PAUSA')}
            ${row('ESC', 'MENU')}
          </div>
          <p class="hint">INVIO PER TORNARE</p>
        </div>
      `;
    } else if (next === 'paused') {
      overlay.classList.add('deep');
      overlay.innerHTML = `
        <div class="panel pause">
          <h2>PAUSA</h2>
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
      const state = game ? game.state : { score: 0, time: 0, kills: 0, lostReason: '' };
      const heading = next === 'won' ? 'VITTORIA' : state.lostReason || 'UCCISO';
      overlay.innerHTML = `
        <div class="panel end">
          <h2>${heading}</h2>
          <div class="rows">
            ${row('TEMPO', clock(state.time))}
            ${row('PUNTI', pad4(state.score))}
            ${row('SHARD', String(state.kills))}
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

  function update(game) {
    const state = game.state;
    scoreEl.textContent = `PUNTI ${pad4(state.score)}`;
    lifeEl.style.width = `${Math.max(0, Math.min(100, (state.health / 100) * 100))}%`;
    ammoEl.textContent = game.weapon.reloading
      ? 'COLPI RICARICA'
      : `COLPI ${game.weapon.mag}/${game.weapon.reserve}`;
    gravEl.innerHTML = `GRAVITA <b>${game.gravity.sign > 0 ? '▼' : '▲'}</b>`;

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
      } else if (item.kind === 'tnt') {
        el.icon.style.background = WHITE;
        el.icon.style.border = `2px solid ${RED}`;
      } else {
        el.icon.style.background = WHITE;
        el.icon.style.border = `1px solid ${BLACK}`;
        el.icon.style.height = '6px';
      }
    });

    if (state.messageTimer > 0 && state.message !== '') {
      messageEl.textContent = state.message;
      messageEl.style.opacity = '0.85';
    } else {
      messageEl.style.opacity = '0';
    }
  }

  function drawCrosshair() {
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

  function frame(game) {
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    const running = game.state.mode === 'play' || game.state.mode === 'paused';
    if (running) {
      drawCrosshair();
      if (game.run.slot === GUN_SLOT) drawWeapon(game);
    }
    if (flashEl) flashEl.style.opacity = game.gravity.flash > 0 ? '0.85' : '0';
  }

  return { setMode, setSelection, update, frame, get mode() { return mode; } };
}
