// ============================================================
// Rich Layered Procedural Web Audio SFX + Altitude-Aware Music Loop
// Zero audio files; unlocks strictly after first click/tap/key.
// ============================================================
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
// Cheerful pastel dessert-cafe melody + bass progression (16 steps, ~114 BPM)
const MELODY = [
  523.25, 659.25, 783.99, 1046.5,
  880.00, 783.99, 659.25, 587.33,
  659.25, 783.99, 880.00, 783.99,
  659.25, 587.33, 523.25, 392.00
];
const BASS = [
  130.81, 0, 196.00, 0,
  174.61, 0, 220.00, 0,
  146.83, 0, 220.00, 0,
  196.00, 0, 146.83, 0
];

const AUDIO = {
  ctx: null,
  master: null,
  musicGain: null,
  noiseBuf: null,
  sfxOn: true,
  musicOn: true,
  level: 0.56,
  voices: 0,
  last: {},
  musicTimer: null,
  musicStep: 0,

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -15;
        comp.ratio.value = 4;
        this.master = this.ctx.createGain();
        this.master.gain.value = this.level;
        this.master.connect(comp);
        comp.connect(this.ctx.destination);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicOn ? 0.14 : 0;
        this.musicGain.connect(this.master);

        if (typeof portalApplyMute === 'function') portalApplyMute();

        const len = Math.floor(this.ctx.sampleRate * 0.8);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended' && !(typeof PORTAL !== 'undefined' && PORTAL.ad)) {
        this.ctx.resume();
      }
      this._startMusicLoop();
    } catch (_) {
      this.ctx = null;
    }
  },

  syncSettings(save) {
    this.sfxOn = save.sfx !== false;
    this.musicOn = save.music !== false;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicOn ? 0.14 : 0.0001, this.ctx.currentTime, 0.04);
    }
  },

  _startMusicLoop() {
    if (this.musicTimer) return;
    this.musicTimer = setInterval(() => {
      if (!this.musicOn || !this.ctx || this.ctx.state !== 'running') return;
      if (typeof PORTAL !== 'undefined' && (PORTAL.ad || PORTAL.mute)) return;
      if (document.hidden) return;
      const step = this.musicStep % MELODY.length;
      this.musicStep++;
      const t = this.ctx.currentTime + 0.02;
      const mFreq = MELODY[step];
      const bFreq = BASS[step];

      // Warm marimba melody note
      this._osc('triangle', mFreq, mFreq, 0.22, 0.24, t, 0.008, this.musicGain);
      this._osc('sine', mFreq * 2, mFreq * 2, 0.10, 0.07, t, 0.005, this.musicGain);

      // Bouncy bassline on alternating beats
      if (bFreq > 0) {
        this._osc('sine', bFreq, bFreq * 0.99, 0.34, 0.30, t, 0.012, this.musicGain);
      }

      // Soft airy bell sparkle when climbing high in Clouds / Space!
      const alt = (typeof GAME !== 'undefined' && GAME.heightM) ? GAME.heightM : 0;
      if (alt >= 22 && step % 2 === 1) {
        this._osc('sine', mFreq * 2, mFreq * 2, 0.26, 0.06, t + 0.04, 0.015, this.musicGain);
      }
    }, 255);
  },

  _env(g, t0, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  },

  _osc(type, f0, f1, dur, peak, t0, attack = 0.006, dest = null) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(24, f0), t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(24, f1), t0 + dur);
    this._env(g, t0, attack, peak, dur);
    o.connect(g);
    g.connect(dest || this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
    this.voices++;
    o.onended = () => { this.voices = Math.max(0, this.voices - 1); };
  },

  _noise(dur, peak, t0, filterType, f0, f1, q = 1, attack = 0.004) {
    if (!this.noiseBuf) return;
    const c = this.ctx;
    const s = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    s.buffer = this.noiseBuf;
    f.type = filterType;
    f.frequency.setValueAtTime(Math.max(40, f0), t0);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
    f.Q.value = q;
    this._env(g, t0, attack, peak, dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.master);
    s.start(t0, Math.random() * 0.35);
    s.stop(t0 + dur + 0.02);
    this.voices++;
    s.onended = () => { this.voices = Math.max(0, this.voices - 1); };
  },

  play(name, param = 1) {
    if (!this.sfxOn || !this.ctx || this.ctx.state !== 'running') return;
    if (typeof PORTAL !== 'undefined' && (PORTAL.ad || PORTAL.mute)) return;
    const now = this.ctx.currentTime;
    const gap = { squelch: 0.045, boing: 0.06, bond: 0.05, wind: 0.9, wobble: 0.45, click: 0.03 }[name] || 0.03;
    if (this.last[name] && now - this.last[name] < gap) return;
    if (this.voices > 26 && !['splat', 'win', 'perfect', 'gellock', 'hurt', 'milestone'].includes(name)) return;
    this.last[name] = now;
    const t = now + 0.005;

    switch (name) {
      case 'drop':
        this._osc('sine', 460, 220, 0.08, 0.11, t);
        break;
      case 'squelch':
        // Lush multi-layered jelly squelch + secondary rubbery wobble pop
        this._osc('sine', 310 * param, 88, 0.14, 0.24, t);
        this._osc('triangle', 120 * param, 275 * param, 0.11, 0.12, t + 0.045);
        this._osc('sine', 240 * param, 170 * param, 0.09, 0.07, t + 0.12);
        this._noise(0.085, 0.12, t, 'bandpass', 1350, 360, 2.4);
        break;
      case 'thud':
        this._osc('sine', 135, 42, 0.26, 0.32, t);
        this._osc('triangle', 95, 52, 0.18, 0.14, t + 0.03);
        this._noise(0.14, 0.18, t, 'lowpass', 620, 110, 1.3);
        break;
      case 'boing':
        this._osc('sine', 180, 560, 0.13, 0.22, t);
        this._osc('sine', 560, 270, 0.15, 0.15, t + 0.10);
        this._osc('sine', 270, 440, 0.14, 0.10, t + 0.22);
        this._osc('sine', 440, 330, 0.10, 0.05, t + 0.34);
        break;
      case 'wobble':
        // Subtle comical rubbery creak when tower leans precariously!
        this._osc('sine', 175, 235, 0.14, 0.09, t);
        this._osc('sine', 235, 165, 0.16, 0.07, t + 0.12);
        break;
      case 'perfect': {
        // Rising luminous harmonic bell ding with combo streak
        const idx = clamp((param | 0) - 1, 0, PENTATONIC.length - 1);
        const f = PENTATONIC[idx];
        this._osc('triangle', f, f * 1.004, 0.26, 0.22, t);
        this._osc('sine', f * 1.5, f * 1.5, 0.20, 0.10, t + 0.02);
        this._osc('sine', f * 2, f * 2, 0.18, 0.09, t + 0.035);
        break;
      }
      case 'gellock':
        [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) =>
          this._osc('triangle', f, f, 0.28, 0.15, t + i * 0.04)
        );
        break;
      case 'milestone':
        [659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
          this._osc('triangle', f, f, 0.24, 0.14, t + i * 0.065)
        );
        break;
      case 'bond':
        this._osc('sine', 420, 760, 0.11, 0.13, t);
        this._osc('sine', 640, 920, 0.08, 0.07, t + 0.04);
        break;
      case 'wind':
        this._noise(0.70, 0.09, t, 'bandpass', 320, 1150, 2.5, 0.18);
        break;
      case 'hurt':
        this._osc('sine', 250, 90, 0.24, 0.24, t);
        this._osc('triangle', 180, 75, 0.26, 0.15, t + 0.06);
        break;
      case 'splat':
        // Big comedic multi-boing jelly cascade splat!
        this._noise(0.46, 0.30, t, 'lowpass', 1500, 140, 1.3);
        this._osc('sawtooth', 290, 58, 0.38, 0.16, t);
        this._osc('sine', 160, 410, 0.15, 0.17, t + 0.12);
        this._osc('sine', 410, 125, 0.22, 0.14, t + 0.24);
        this._osc('sine', 220, 350, 0.14, 0.10, t + 0.38);
        this._noise(0.20, 0.18, t + 0.12, 'bandpass', 980, 220, 2.0);
        break;
      case 'win':
        [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) =>
          this._osc('triangle', f, f, 0.24, 0.15, t + i * 0.075)
        );
        break;
      case 'coin':
      case 'buy':
        this._osc('sine', 1174.66, 1174.66, 0.08, 0.13, t);
        this._osc('sine', 1567.98, 1567.98, 0.16, 0.13, t + 0.06);
        break;
      case 'click':
        this._osc('sine', 980, 740, 0.035, 0.07, t);
        break;
    }
  }
};
