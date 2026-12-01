// Sound, made from arithmetic: no files, no samples, no dependencies. One AudioContext is created the
// first time the player presses something (browsers refuse to start audio before a gesture), a noise
// buffer is generated once, and every effect is a short envelope over an oscillator or that noise. The
// jetpack is the only loop: a filtered noise that fades in while the fuel burns.

import { AUDIO } from './config.js';

export function createAudio(level = AUDIO.master) {
  let ctx = null;
  let master = null;
  let noiseBuffer = null;
  let jetSource = null;
  let jetGain = null;
  let jetOn = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = level;
    master.connect(ctx.destination);

    const seconds = 0.6;
    const length = Math.floor(ctx.sampleRate * seconds);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  /** A short tone: from one frequency to another, with an attack and an exponential tail. */
  function tone({ from, to = from, dur = 0.12, type = 'square', gain = 0.18, delay = 0 }) {
    const c = ensure();
    if (!c) return;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, from), t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  /** A burst of noise through a filter: the body of every impact. */
  function noise({ dur = 0.1, gain = 0.2, freq = 1200, q = 0.8, type = 'bandpass', delay = 0 }) {
    const c = ensure();
    if (!c || !noiseBuffer) return;
    const t = c.currentTime + delay;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;
    const env = c.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(env).connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  /** The jetpack's loop: one buffer source, started once, faded in and out by its gain. */
  function setJet(on) {
    if (on === jetOn) return;
    jetOn = on;
    const c = ensure();
    if (!c || !noiseBuffer) return;
    if (!jetSource) {
      jetSource = c.createBufferSource();
      jetSource.buffer = noiseBuffer;
      jetSource.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      jetGain = c.createGain();
      jetGain.gain.value = 0;
      jetSource.connect(filter).connect(jetGain).connect(master);
      jetSource.start();
    }
    jetGain.gain.setTargetAtTime(on ? 0.11 : 0.0001, c.currentTime, 0.06);
  }

  return {
    unlock() {
      ensure();
    },

    shot() {
      noise({ dur: 0.05, gain: 0.3, freq: 2400, q: 0.7 });
      tone({ from: 190, to: 70, dur: 0.06, type: 'square', gain: 0.1 });
    },

    dry() {
      tone({ from: 220, to: 180, dur: 0.03, gain: 0.06 });
    },

    hit() {
      tone({ from: 880, to: 520, dur: 0.05, type: 'triangle', gain: 0.12 });
    },

    kill() {
      noise({ dur: 0.16, gain: 0.22, freq: 700, q: 1.2 });
      tone({ from: 240, to: 62, dur: 0.2, type: 'sawtooth', gain: 0.1 });
    },

    bossKill() {
      noise({ dur: 0.7, gain: 0.3, freq: 380, q: 0.9 });
      tone({ from: 150, to: 40, dur: 0.9, type: 'sawtooth', gain: 0.16 });
      tone({ from: 320, to: 90, dur: 0.6, type: 'square', gain: 0.1, delay: 0.1 });
    },

    hurt() {
      tone({ from: 150, to: 55, dur: 0.24, type: 'sawtooth', gain: 0.16 });
    },

    coin() {
      tone({ from: 900, to: 900, dur: 0.05, type: 'square', gain: 0.07 });
      tone({ from: 1350, to: 1350, dur: 0.07, type: 'square', gain: 0.06, delay: 0.05 });
    },

    explosion() {
      noise({ dur: 0.5, gain: 0.34, freq: 280, q: 0.6, type: 'lowpass' });
      tone({ from: 95, to: 30, dur: 0.5, type: 'sine', gain: 0.2 });
    },

    flip() {
      tone({ from: 260, to: 980, dur: 0.2, type: 'sine', gain: 0.12 });
      noise({ dur: 0.16, gain: 0.12, freq: 1400, q: 0.6 });
    },

    jump() {
      tone({ from: 380, to: 620, dur: 0.09, type: 'triangle', gain: 0.05 });
    },

    land() {
      noise({ dur: 0.09, gain: 0.12, freq: 320, q: 0.7, type: 'lowpass' });
    },

    wave() {
      tone({ from: 300, to: 300, dur: 0.1, type: 'square', gain: 0.09 });
      tone({ from: 452, to: 452, dur: 0.14, type: 'square', gain: 0.08, delay: 0.12 });
    },

    boss() {
      tone({ from: 74, to: 44, dur: 0.9, type: 'sawtooth', gain: 0.16 });
      noise({ dur: 0.9, gain: 0.1, freq: 180, q: 0.5, type: 'lowpass' });
    },

    shotEnemy() {
      tone({ from: 520, to: 240, dur: 0.1, type: 'square', gain: 0.06 });
    },

    reload() {
      noise({ dur: 0.04, gain: 0.1, freq: 1800 });
      noise({ dur: 0.05, gain: 0.1, freq: 900, delay: 0.22 });
    },

    setJet,
  };
}
