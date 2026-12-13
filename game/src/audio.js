// Sound, synthesised live with WebAudio — no audio files to load.
//
// Short effects are little envelopes over oscillators and filtered noise:
// a soft tick for footsteps, a chime for a key, a clunk and slide for a
// door, a sting for a trap, an alarm swell when a sentry catches you, and
// a small fanfare at the exit. The ambient bed is two detuned pads
// breathing through a slow filter, pitched per world so each chart hums
// in its own key. Everything starts on the first user gesture, as
// browsers require, and a mute toggle silences the master gain.

const WORLD_SCALES = {
  mossgrove: [261.63, 329.63, 392.0, 493.88],   // C E G B
  emberdeep: [220.0, 261.63, 311.13, 392.0],    // A C Eb G
  frostveil: [293.66, 369.99, 440.0, 554.37],   // D F# A C#
  sunkenreef: [196.0, 246.94, 293.66, 392.0],   // G B D G
  gildedvaults: [349.23, 440.0, 523.25, 659.25],// F A C E
  voidspire: [185.0, 220.0, 261.63, 349.23],    // F# A C F
};

export class SoundBoard {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ambientNodes = [];
    this.ambientTimer = null;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  tone({ freq = 440, type = 'sine', seconds = 0.15, gain = 0.2, glideTo = null, delay = 0 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t0 + seconds);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  noise({ seconds = 0.12, gain = 0.15, freq = 1200, delay = 0 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * seconds));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const env = this.ctx.createGain();
    env.gain.value = gain;
    src.connect(filter).connect(env).connect(this.master);
    src.start(t0);
  }

  footstep() {
    this.noise({ seconds: 0.05, gain: 0.05, freq: 700 + Math.random() * 300 });
  }

  bump() {
    this.tone({ freq: 120, type: 'triangle', seconds: 0.07, gain: 0.1 });
  }

  pickupShard() {
    this.tone({ freq: 880, seconds: 0.12, gain: 0.14 });
    this.tone({ freq: 1318, seconds: 0.18, gain: 0.1, delay: 0.05 });
  }

  pickupKey() {
    this.tone({ freq: 659, type: 'triangle', seconds: 0.12, gain: 0.16 });
    this.tone({ freq: 988, type: 'triangle', seconds: 0.22, gain: 0.14, delay: 0.07 });
  }

  doorOpen() {
    this.noise({ seconds: 0.35, gain: 0.12, freq: 300 });
    this.tone({ freq: 196, type: 'sawtooth', seconds: 0.3, gain: 0.05, glideTo: 98 });
    this.tone({ freq: 784, seconds: 0.2, gain: 0.1, delay: 0.18 });
  }

  trapSting() {
    this.tone({ freq: 520, type: 'square', seconds: 0.16, gain: 0.1, glideTo: 180 });
    this.noise({ seconds: 0.1, gain: 0.12, freq: 2400 });
  }

  caughtAlarm() {
    this.tone({ freq: 440, type: 'sawtooth', seconds: 0.4, gain: 0.09, glideTo: 220 });
    this.tone({ freq: 554, type: 'sawtooth', seconds: 0.4, gain: 0.07, glideTo: 277, delay: 0.05 });
  }

  waystoneLit() {
    this.tone({ freq: 523, seconds: 0.3, gain: 0.1 });
    this.tone({ freq: 1046, seconds: 0.4, gain: 0.06, delay: 0.08 });
  }

  breachBlast() {
    this.noise({ seconds: 0.4, gain: 0.25, freq: 180 });
    this.tone({ freq: 90, type: 'sine', seconds: 0.35, gain: 0.2, glideTo: 45 });
  }

  fanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      this.tone({ freq, type: 'triangle', seconds: 0.32, gain: 0.16, delay: i * 0.11 });
    });
    this.tone({ freq: 261.63, type: 'sine', seconds: 0.9, gain: 0.1, delay: 0.1 });
  }

  click() {
    this.tone({ freq: 700, type: 'triangle', seconds: 0.05, gain: 0.07 });
  }

  startAmbient(worldId) {
    this.stopAmbient();
    if (!this.ctx) return;
    const scale = WORLD_SCALES[worldId] || WORLD_SCALES.mossgrove;
    const pad = (freq, detune, gainValue) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      gain.gain.linearRampToValueAtTime(gainValue, this.ctx.currentTime + 2.5);
      osc.connect(gain).connect(this.master);
      osc.start();
      this.ambientNodes.push({ osc, gain });
    };
    pad(scale[0] / 2, -4, 0.05);
    pad(scale[2] / 2, 5, 0.035);
    // Sparse plucked notes wandering the world's scale.
    const pluck = () => {
      if (!this.ctx) return;
      const freq = scale[Math.floor(Math.random() * scale.length)] * (Math.random() < 0.3 ? 2 : 1);
      this.tone({ freq, type: 'sine', seconds: 1.4, gain: 0.045 });
      this.ambientTimer = setTimeout(pluck, 2600 + Math.random() * 3800);
    };
    this.ambientTimer = setTimeout(pluck, 1200);
  }

  stopAmbient() {
    if (this.ambientTimer) clearTimeout(this.ambientTimer);
    this.ambientTimer = null;
    for (const { osc, gain } of this.ambientNodes) {
      try {
        gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.4);
        osc.stop(this.ctx.currentTime + 0.5);
      } catch {
        /* already stopped */
      }
    }
    this.ambientNodes = [];
  }
}
