/* ============================================================================
 * Audiology at Home — audio.js
 * Web Audio engine: calibrated pure tones, ear routing, pulsing, masking and
 * speech-shaped noise, plus the calibration / level model.
 *
 *  LEVEL MODEL
 *  -----------
 *  We want to present a tone of frequency f at L dB HL in a chosen ear.
 *
 *    amplitude(f, L) = base1k
 *                    * 10^( L / 20 )                      // the dB HL value
 *                    * 10^( RETSPL_REL_1K[f] / 20 )       // per-freq normal-threshold shape
 *
 *  `base1k` is the linear amplitude that equals 0 dB HL at 1 kHz. It is set by
 *  calibration. With no meter, we assume a sensible default and the scale is
 *  "relative dB HL". With a phone sound-level-meter reading we anchor it to true
 *  dB SPL → dB HL (RETSPL_1K_ABS). Output is clamped to avoid digital clipping;
 *  if a requested level cannot be produced the engine reports it so the UI can
 *  ask the user to raise the system volume.
 * ==========================================================================*/
window.AAH = window.AAH || {};

(function (AAH) {
  'use strict';

  const DATA = AAH.DATA;
  const LS_KEY = 'aah.calibration.v1';

  // Default calibration: 0 dB HL at 1 kHz maps to this linear amplitude.
  // Chosen so a comfortable mid-range (≈40–60 dB HL) sits at a normal listening
  // level when the system volume is around 60–75%, with headroom to ~95 dB HL.
  const DEFAULT_BASE_1K = 0.00035;
  const MAX_SAFE_AMP = 0.85; // never exceed this linear amplitude (anti-clip)

  const Audio = {
    ctx: null,
    masterGain: null,
    calibration: null,
    _activeNodes: new Set(),
    _running: new Map() // id -> stop function
  };

  /* ---- lifecycle --------------------------------------------------------- */

  Audio.init = function () {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1.0;
      this.masterGain.connect(this.ctx.destination);
    }
    this.loadCalibration();
    return this.ctx;
  };

  // Must be called from a user gesture to satisfy autoplay policies.
  Audio.resume = function () {
    this.init();
    if (this.ctx.state === 'suspended') return this.ctx.resume();
    return Promise.resolve();
  };

  /* ---- calibration ------------------------------------------------------- */

  Audio.defaultCalibration = function () {
    return {
      base1k: DEFAULT_BASE_1K,
      method: 'default',     // 'default' | 'volume' | 'slm'
      slmDb: null,           // measured dB SPL at the reference, if any
      slmRefHL: 70,          // the dB HL we asked the meter to measure at
      transducer: 'supra',   // informational
      systemVolumeNote: '',
      savedAt: null
    };
  };

  Audio.loadCalibration = function () {
    try {
      const raw = localStorage.getItem(LS_KEY);
      this.calibration = raw ? JSON.parse(raw) : this.defaultCalibration();
    } catch (e) {
      this.calibration = this.defaultCalibration();
    }
    return this.calibration;
  };

  Audio.saveCalibration = function (cal) {
    this.calibration = Object.assign(this.defaultCalibration(), cal || {});
    this.calibration.savedAt = new Date().toISOString();
    try { localStorage.setItem(LS_KEY, JSON.stringify(this.calibration)); } catch (e) {}
    return this.calibration;
  };

  Audio.resetCalibration = function () {
    this.calibration = this.defaultCalibration();
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
    return this.calibration;
  };

  // Compute the base1k amplitude implied by a sound-level-meter reading.
  // The user plays a known reference (refHL dB HL at 1 kHz) at amplitude A,
  // and measures `measuredSPL`. Since dB HL(1k) = dB SPL - RETSPL_1K_ABS, and
  // amplitude scales 20·log10, we can solve for the amplitude that equals 0 dB HL.
  Audio.base1kFromSLM = function (measuredSPL, refHL) {
    const refAmp = DEFAULT_BASE_1K * Math.pow(10, refHL / 20); // amp we actually played
    // measuredSPL corresponds to refHL+RETSPL_1K_ABS dB SPL ideally; the offset
    // between measured and expected tells us how the system maps amp→SPL.
    const expectedSPL = refHL + DATA.RETSPL_1K_ABS;
    const deltaDb = measuredSPL - expectedSPL; // system louder(+)/quieter(-) than assumed
    // base1k that yields 0 dB HL given the measured mapping:
    return (refAmp / Math.pow(10, refHL / 20)) * Math.pow(10, -deltaDb / 20);
  };

  /* ---- the level model --------------------------------------------------- */

  // Linear amplitude for a tone at frequency f and level L (dB HL).
  Audio.ampFor = function (f, dbHL) {
    const base = (this.calibration && this.calibration.base1k) || DEFAULT_BASE_1K;
    const ret = DATA.RETSPL_REL_1K[f];
    const corr = (ret === undefined) ? interpRetspl(f) : ret;
    return base * Math.pow(10, dbHL / 20) * Math.pow(10, corr / 20);
  };

  // The highest dB HL we can present at f without exceeding MAX_SAFE_AMP.
  Audio.maxLevelFor = function (f) {
    const base = (this.calibration && this.calibration.base1k) || DEFAULT_BASE_1K;
    const ret = DATA.RETSPL_REL_1K[f];
    const corr = (ret === undefined) ? interpRetspl(f) : ret;
    const ratio = MAX_SAFE_AMP / (base * Math.pow(10, corr / 20));
    return Math.floor(20 * Math.log10(ratio));
  };

  function interpRetspl(f) {
    // Log-frequency linear interpolation across the known correction points.
    const pts = Object.keys(DATA.RETSPL_REL_1K).map(Number).sort((a, b) => a - b);
    if (f <= pts[0]) return DATA.RETSPL_REL_1K[pts[0]];
    if (f >= pts[pts.length - 1]) return DATA.RETSPL_REL_1K[pts[pts.length - 1]];
    for (let i = 0; i < pts.length - 1; i++) {
      if (f >= pts[i] && f <= pts[i + 1]) {
        const t = (Math.log(f) - Math.log(pts[i])) / (Math.log(pts[i + 1]) - Math.log(pts[i]));
        return DATA.RETSPL_REL_1K[pts[i]] + t * (DATA.RETSPL_REL_1K[pts[i + 1]] - DATA.RETSPL_REL_1K[pts[i]]);
      }
    }
    return 0;
  }

  /* ---- routing helper: send a source to one or both ears ---------------- */
  // Returns a GainNode you connect your source into; its output is hard-routed
  // to the requested ear via a channel merger (clean isolation, no bleed).
  Audio.earRouter = function (ear /* 'left'|'right'|'both' */) {
    const ctx = this.ctx;
    const inGain = ctx.createGain();
    const merger = ctx.createChannelMerger(2);
    if (ear === 'left' || ear === 'both') inGain.connect(merger, 0, 0);
    if (ear === 'right' || ear === 'both') inGain.connect(merger, 0, 1);
    merger.connect(this.masterGain);
    inGain._merger = merger;
    return inGain;
  };

  /* ---- pure tone (pulsed or steady) ------------------------------------- */
  /*
   * opts: { freq, dbHL, ear, pulses, pulseMs, gapMs, steady, onEnd }
   * Returns { stop(), clipped, requestedDb, actualDb }.
   */
  Audio.playTone = function (opts) {
    this.init();
    const ctx = this.ctx;
    const o = Object.assign({
      freq: 1000, dbHL: 40, ear: 'both', pulses: 3, pulseMs: 225,
      gapMs: 225, steady: false, onEnd: null
    }, opts);

    let amp = this.ampFor(o.freq, o.dbHL);
    let clipped = false;
    let actualDb = o.dbHL;
    if (amp > MAX_SAFE_AMP) {
      amp = MAX_SAFE_AMP;
      clipped = true;
      actualDb = this.maxLevelFor(o.freq);
    }

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = o.freq;

    const env = ctx.createGain();
    env.gain.value = 0;
    const router = this.earRouter(o.ear);
    osc.connect(env);
    env.connect(router);

    const t0 = ctx.currentTime + 0.02;
    const ramp = 0.02; // 20 ms raised-cosine-ish ramp to avoid clicks/splatter
    let t = t0;

    if (o.steady) {
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(amp, t + ramp);
    } else {
      for (let i = 0; i < o.pulses; i++) {
        env.gain.setValueAtTime(0, t);
        env.gain.linearRampToValueAtTime(amp, t + ramp);
        env.gain.setValueAtTime(amp, t + o.pulseMs / 1000 - ramp);
        env.gain.linearRampToValueAtTime(0, t + o.pulseMs / 1000);
        t += (o.pulseMs + o.gapMs) / 1000;
      }
    }

    osc.start(t0);
    const stopAll = () => {
      try { env.gain.cancelScheduledValues(ctx.currentTime); } catch (e) {}
      try {
        env.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
        osc.stop(ctx.currentTime + 0.05);
      } catch (e) {}
      this._activeNodes.delete(osc);
    };

    if (!o.steady) {
      osc.stop(t + 0.05);
      osc.onended = () => { if (o.onEnd) o.onEnd(); };
    }
    this._activeNodes.add(osc);

    return { stop: stopAll, clipped, requestedDb: o.dbHL, actualDb, freq: o.freq };
  };

  /* ---- narrow-band masking noise (non-test ear) ------------------------- */
  /*
   * Band-pass-filtered white noise centered at `freq`, presented continuously
   * to `ear` at an approximate effective masking level (dB HL).
   */
  Audio.startMasking = function (opts) {
    this.init();
    const ctx = this.ctx;
    const o = Object.assign({ freq: 1000, dbHL: 40, ear: 'right' }, opts);

    const noise = makeNoiseSource(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = o.freq;
    bp.Q.value = 4; // ~1/3-octave-ish band

    const g = ctx.createGain();
    // Narrow-band noise needs more energy than a tone for the same masking; use
    // the same level model scaled up modestly. Educational approximation.
    let amp = this.ampFor(o.freq, o.dbHL) * 3.0;
    if (amp > MAX_SAFE_AMP) amp = MAX_SAFE_AMP;
    g.gain.value = 0;

    const router = this.earRouter(o.ear);
    noise.connect(bp); bp.connect(g); g.connect(router);
    g.gain.setTargetAtTime(amp, ctx.currentTime, 0.05);
    noise.start();

    const handle = {
      setLevel: (db) => {
        let a = this.ampFor(o.freq, db) * 3.0;
        if (a > MAX_SAFE_AMP) a = MAX_SAFE_AMP;
        g.gain.setTargetAtTime(a, ctx.currentTime, 0.05);
      },
      stop: () => {
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
        try { noise.stop(ctx.currentTime + 0.2); } catch (e) {}
      }
    };
    return handle;
  };

  /* ---- speech-shaped / broadband noise (for SNR speech tests) ----------- */
  Audio.startSpeechNoise = function (opts) {
    this.init();
    const ctx = this.ctx;
    const o = Object.assign({ ear: 'both', level: 0.06 }, opts);
    const noise = makeNoiseSource(ctx);

    // Shape toward the long-term average speech spectrum: gentle low-pass with
    // a slight presence bump.
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.value = 4000; lp.Q.value = 0.3;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass';
    hp.frequency.value = 120;
    const g = ctx.createGain(); g.gain.value = 0;
    const router = this.earRouter(o.ear);
    noise.connect(hp); hp.connect(lp); lp.connect(g); g.connect(router);
    g.gain.setTargetAtTime(o.level, ctx.currentTime, 0.05);
    noise.start();
    return {
      setLevel: (lin) => g.gain.setTargetAtTime(lin, ctx.currentTime, 0.05),
      stop: () => { g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); try { noise.stop(ctx.currentTime + 0.2); } catch (e) {} }
    };
  };

  function makeNoiseSource(ctx) {
    const seconds = 2;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    return src;
  }

  /* ---- arbitrary frequency sweep (for discrimination/range tests) ------- */
  Audio.playSteady = function (freq, dbHL, ear, durationMs) {
    const t = this.playTone({ freq, dbHL, ear, steady: true });
    const ctx = this.ctx;
    if (durationMs) setTimeout(() => t.stop(), durationMs);
    return t;
  };

  /* ---- stop everything --------------------------------------------------- */
  Audio.stopAll = function () {
    this._activeNodes.forEach(n => { try { n.stop(); } catch (e) {} });
    this._activeNodes.clear();
  };

  AAH.Audio = Audio;
})(window.AAH);
