// Keyboard, mouse and pointer lock. Held keys are read as state; presses are queued as edges and handed
// to the game once per frame, then cleared. Mouse buttons only count while the game is running, so the
// click that starts a run never fires a shot; the first shot comes from the next click, once the mouse
// is captured (or, if the browser refuses the lock, from the click after the game has started).

export function createInput(canvas) {
  const held = new Set();
  const edges = {
    dig: 0,
    place: 0,
    jumpPressed: 0,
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
  let fireHeld = false;
  let wheelAcc = 0;
  let enabled = false;
  let locked = false;
  let onUnlock = null;

  function resetEdges() {
    edges.dig = 0;
    edges.place = 0;
    edges.jumpPressed = 0;
    edges.slot = -1;
    edges.flip = 0;
    edges.reload = 0;
    edges.pause = 0;
    edges.confirm = 0;
    edges.up = 0;
    edges.down = 0;
    edges.title = 0;
    edges.wheel = 0;
    edges.lookX = 0;
    edges.lookY = 0;
  }

  function onKeyDown(event) {
    const code = event.code;
    if (code === 'Space' || code === 'Tab' || code.startsWith('Arrow')) event.preventDefault();
    if (event.repeat) return;
    held.add(code);
    if (code === 'ShiftLeft' || code === 'ShiftRight') edges.flip = 1;
    else if (code === 'Digit1') edges.slot = 0;
    else if (code === 'Digit2') edges.slot = 1;
    else if (code === 'Digit3') edges.slot = 2;
    else if (code === 'Digit4') edges.slot = 3;
    else if (code === 'Digit5') edges.slot = 4;
    else if (code === 'Space') edges.jumpPressed = 1;
    else if (code === 'KeyR') edges.reload = 1;
    else if (code === 'KeyP' || code === 'Escape') edges.pause = 1;
    else if (code === 'Enter' || code === 'NumpadEnter') edges.confirm = 1;
    else if (code === 'ArrowUp') edges.up = 1;
    else if (code === 'ArrowDown') edges.down = 1;
    else if (code === 'KeyT') edges.title = 1;
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onMouseDown(event) {
    if (!enabled) return;
    if (!locked && event.target !== canvas) return;
    if (event.button === 0) {
      edges.dig = 1;
      fireHeld = true;
    } else if (event.button === 2) {
      edges.place = 1;
    }
  }

  function onMouseUp(event) {
    if (event.button === 0) fireHeld = false;
  }

  function onMouseMove(event) {
    if (!enabled) return;
    if (!locked && event.target !== canvas) return;
    edges.lookX += event.movementX || 0;
    edges.lookY += event.movementY || 0;
  }

  /**
   * The wheel: one notch, one slot. A mouse reports a hundred pixels a notch and a trackpad reports many
   * tiny deltas, so the raw delta is gathered and spent in whole notches instead of once per event.
   */
  function onWheel(event) {
    if (!enabled) return;
    event.preventDefault();
    wheelAcc += event.deltaMode === 0 ? event.deltaY / 100 : Math.sign(event.deltaY);
    while (wheelAcc >= 1) {
      edges.wheel += 1;
      wheelAcc -= 1;
    }
    while (wheelAcc <= -1) {
      edges.wheel -= 1;
      wheelAcc += 1;
    }
    if (Math.abs(wheelAcc) > 4) wheelAcc = Math.sign(wheelAcc) * 4;
    edges.wheel = Math.max(-3, Math.min(3, edges.wheel));
  }

  function onLockChange() {
    const was = locked;
    locked = document.pointerLockElement === canvas;
    if (!locked && was && typeof onUnlock === 'function') onUnlock();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  document.addEventListener('pointerlockchange', onLockChange);

  const input = {
    get locked() {
      return locked;
    },

    set onUnlock(fn) {
      onUnlock = fn;
    },

    setEnabled(value) {
      enabled = value;
      if (!value) {
        held.clear();
        fireHeld = false;
        resetEdges();
      }
    },

    reset() {
      resetEdges();
      fireHeld = false;
      wheelAcc = 0;
    },

    requestLock() {
      if (document.pointerLockElement === canvas) return;
      try {
        const result = canvas.requestPointerLock();
        if (result && typeof result.catch === 'function') result.catch(() => {});
      } catch {
        // Refused: the game runs anyway, and mouse look still works over the canvas.
      }
    },

    exitLock() {
      if (document.pointerLockElement === canvas) {
        try {
          document.exitPointerLock();
        } catch {
          // Nothing to release.
        }
      }
    },

    /** The frame's controls: held state, this frame's edges and the mouse movement, then the edges clear. */
    consume() {
      const controls = {
        moveX: (held.has('KeyD') ? 1 : 0) - (held.has('KeyA') ? 1 : 0),
        moveZ: (held.has('KeyW') ? 1 : 0) - (held.has('KeyS') ? 1 : 0),
        jump: held.has('Space'),
        jumpPressed: edges.jumpPressed,
        fireHeld,
        dig: edges.dig,
        place: edges.place,
        slot: edges.slot,
        flip: edges.flip,
        reload: edges.reload,
        pause: edges.pause,
        confirm: edges.confirm,
        up: edges.up,
        down: edges.down,
        title: edges.title,
        wheel: edges.wheel,
        lookX: edges.lookX,
        lookY: edges.lookY,
      };
      resetEdges();
      return controls;
    },
  };
  return input;
}
