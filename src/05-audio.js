// ============================================================
// Procedural Web Audio SFX + Light Music Loop (Zero Audio Files)
// Starts strictly after first user gesture; mutes cleanly during ads/blur.
// ============================================================
const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
const MUSIC_NOTES = [
  523.25, 659.25, 783.99, 659.25,
  587.33, 739.99, 880.00, 739.99,
  440.00, 523.25, 659.25, 523.25,
  392.00, 493.88, 587.33, 493.88
];

const AUDIO = {
  ctx: null,
  master: null,
  musicGain: null,
  noiseBuf: null,
  sfxOn: true,
  musicOn: true,
  level: 0.55,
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
        comp.threshold.value = -16;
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
      const freq = MUSIC_NOTES[this.musicStep % MUSIC_NOTES.length];
      const isBass = this.musicStep % 4 === 0;
      this.musicStep++;
      const t = this.ctx.currentTime + 0.02;
      this._osc('sine', freq, freq, 0.24, 0.28, t, 0.01, this.musicGain);
      if (isBass) {
        this._osc('triangle', freq * 0.5, freq * 0.5, 0.42, 0.22, t, 0.015, this.musicGain);
      }
    }, 265);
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
    const gap = { squelch: 0.05, boing: 0.06, bond: 0.05, wind: 0.9, click: 0.03 }[name] || 0.03;
    if (this.last[name] && now - this.last[name] < gap) return;
    if (this.voices > 24 && !['splat', 'win', 'perfect', 'gellock', 'hurt'].includes(name)) return;
    this.last[name] = now;
    const t = now + 0.005;

    switch (name) {
      case 'drop':
        this._osc('sine', 420, 230, 0.09, 0.12, t);
        break;
      case 'squelch':
        // Juicy jelly squash + subtle wobble bounce
        this._osc('sine', 290 * param, 92, 0.14, 0.22, t);
        this._osc('triangle', 140 * param, 260 * param, 0.11, 0.10, t + 0.05);
        this._noise(0.09, 0.11, t, 'bandpass', 1200, 380, 2.2);
        break;
      case 'thud':
        this._osc('sine', 145, 48, 0.22, 0.30, t);
        this._noise(0.12, 0.16, t, 'lowpass', 650, 120, 1.2);
        break;
      case 'boing':
        this._osc('sine', 190, 520, 0.14, 0.22, t);
        this._osc('sine', 520, 290, 0.16, 0.14, t + 0.11);
        this._osc('sine', 290, 410, 0.12, 0.08, t + 0.24);
        break;
      case 'perfect': {
        // Rising musical ding with streak!
        const idx = clamp((param | 0) - 1, 0, PENTATONIC.length - 1);
        const f = PENTATONIC[idx];
        this._osc('triangle', f, f * 1.005, 0.24, 0.20, t);
        this._osc('sine', f * 2, f * 2, 0.18, 0.09, t + 0.015);
        break;
      }
      case 'gellock':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
          this._osc('triangle', f, f, 0.26, 0.16, t + i * 0.045)
        );
        break;
      case 'bond':
        this._osc('sine', 420, 740, 0.10, 0.12, t);
        break;
      case 'wind':
        this._noise(0.65, 0.09, t, 'bandpass', 340, 1100, 2.5, 0.18);
        break;
      case 'hurt':
        this._osc('sine', 240, 95, 0.22, 0.22, t);
        this._osc('triangle', 180, 80, 0.24, 0.14, t + 0.06);
        break;
      case 'splat':
        // Big comedic jelly splat + wobbly boings!
        this._noise(0.42, 0.28, t, 'lowpass', 1400, 160, 1.2);
        this._osc('sawtooth', 260, 62, 0.34, 0.16, t);
        this._osc('sine', 165, 380, 0.16, 0.16, t + 0.14);
        this._osc('sine', 380, 130, 0.24, 0.14, t + 0.26);
        this._noise(0.18, 0.16, t + 0.12, 'bandpass', 950, 240, 2.0);
        break;
      case 'win':
        [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5].forEach((f, i) =>
          this._osc('triangle', f, f, 0.22, 0.15, t + i * 0.08)
        );
        break;
      case 'coin':
      case 'buy':
        this._osc('sine', 1174.66, 1174.66, 0.08, 0.12, t);
        this._osc('sine', 1567.98, 1567.98, 0.15, 0.12, t + 0.06);
        break;
      case 'click':
        this._osc('sine', 960, 720, 0.035, 0.07, t);
        break;
    }
  }
};
