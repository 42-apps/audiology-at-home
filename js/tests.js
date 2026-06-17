/* ============================================================================
 * Audiology at Home — tests.js
 * Pure-tone audiometry: the guided automatic test (modified Hughson–Westlake),
 * the manual custom-frequency test, and the masking test.
 * ==========================================================================*/
window.AAH = window.AAH || {};

(function (AAH) {
  'use strict';

  const U = AAH.U, el = U.el, Audio = AAH.Audio, DATA = AAH.DATA, app = AAH.app;

  // Clinical-ish presentation order (1 kHz first, retest, then lows).
  const ORDER = [1000, 2000, 3000, 4000, 6000, 8000, 1500, 500, 250, 125];
  function orderFreqs(set) { return ORDER.filter(f => set.includes(f)); }

  /* ====================================================================== *
   *  FULL HEARING TEST — automatic threshold search
   * ====================================================================== */
  app.register('fulltest', function () {
    const cfg = { ears: 'both', set: DATA.FREQS_OCTAVE.slice(), mode: 'auto' };
    const host = el('div');

    function renderConfig() {
      U.clear(host);
      const setChoices = [
        { key: 'octave', label: 'Octave (quick)', freqs: DATA.FREQS_OCTAVE, note: '5 frequencies' },
        { key: 'standard', label: 'Standard', freqs: DATA.FREQS_STANDARD, note: '6 frequencies' },
        { key: 'full', label: 'Full clinical', freqs: DATA.FREQS_FULL, note: '11 frequencies' }
      ];
      let chosenSet = 'octave';
      const earSeg = segmented(['both', 'right', 'left'], cfg.ears, v => cfg.ears = v, { both: 'Both ears', right: 'Right only', left: 'Left only' });
      const setSeg = el('div.seg', {}, setChoices.map(sc =>
        el('button.seg-btn' + (sc.key === chosenSet ? '.active' : ''), {
          onclick: (e) => {
            chosenSet = sc.key; cfg.set = sc.freqs.slice();
            host.querySelectorAll('.seg-set .seg-btn').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');
          }
        }, [el('span', { text: sc.label }), el('small', { text: sc.note })])
      ));
      setSeg.classList.add('seg-set');

      host.appendChild(app.page('Full hearing test', 'A guided pure-tone test that automatically finds your threshold at each frequency, the way a clinic does.', [
        app.calibrationNotice(),
        app.card('', [
          el('div.field', {}, [el('label', { text: 'Which ears?' }), earSeg]),
          el('div.field', {}, [el('label', { text: 'Frequency set' }), setSeg]),
          el('div.howto', {}, [
            el('h4', { text: 'How it works' }),
            el('ol', {}, [
              el('li', { html: 'You’ll hear short beeps that get softer and louder. <b>Press the big button (or the spacebar) the instant you hear a beep</b> — even a faint one.' }),
              el('li', { html: 'If you’re not sure you heard it, don’t press. The test brackets your softest audible level automatically.' }),
              el('li', { html: 'Occasional silent “catch” trials check you’re not pressing out of rhythm. Stay relaxed and honest.' })
            ])
          ]),
          el('div.row.gap.center', {}, [
            app.audioButton('▶︎ Begin test', () => runAuto(), 'primary big'),
            app.btn('Cancel', () => app.go('home'), 'ghost')
          ])
        ])
      ]));
    }

    function runAuto() {
      const ears = cfg.ears === 'both' ? ['right', 'left'] : [cfg.ears];
      const freqs = orderFreqs(cfg.set);
      const jobs = [];
      ears.forEach(ear => freqs.forEach(f => jobs.push({ ear, freq: f })));
      const ctrl = new AutoRunner(jobs, host);
      ctrl.start();
    }

    renderConfig();
    return { title: 'Full hearing test', node: host, onLeave: () => { Audio.stopAll(); AutoRunner.abortActive(); } };
  });

  /* ---- the automatic runner --------------------------------------------- */
  let ACTIVE = null;
  function AutoRunner(jobs, host) {
    this.jobs = jobs; this.host = host; this.i = 0;
    this.results = { right: {}, left: {} };
    this.aborted = false; this.paused = false;
    this.falsePositives = 0; this.catchTrials = 0;
    this._clickAt = null;
  }
  AutoRunner.abortActive = function () { if (ACTIVE) { ACTIVE.aborted = true; ACTIVE = null; } };

  AutoRunner.prototype.start = function () {
    ACTIVE = this;
    this.buildUI();
    this.loop();
  };

  AutoRunner.prototype.buildUI = function () {
    U.clear(this.host);
    this.miniWrap = el('div.mini-audiogram');
    this.statusEar = el('div.run-ear', { text: '' });
    this.statusFreq = el('div.run-freq', { text: '' });
    this.progress = el('div.run-progress');
    this.listenRing = el('button.hear-btn', { onclick: () => this.onClick() }, [
      el('span.hear-ring'),
      el('span.hear-label', { html: 'I HEAR IT' })
    ]);
    this.hint = el('div.run-hint', { text: 'Press the moment you hear a beep — or tap the spacebar.' });

    this._key = (e) => { if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); this.onClick(); } };
    window.addEventListener('keydown', this._key);

    this.host.appendChild(app.page('Listening test in progress', null, [
      el('div.run-layout', {}, [
        el('div.run-left', {}, [
          el('div.run-meta', {}, [this.statusEar, this.statusFreq]),
          this.listenRing,
          this.hint,
          this.progress,
          el('div.row.gap.center', {}, [
            app.btn('Pause', () => this.togglePause(), 'ghost'),
            app.btn('Skip frequency', () => { this.skip = true; }, 'ghost'),
            app.btn('Stop & save', () => this.finish(true), 'ghost danger')
          ])
        ]),
        el('div.run-right', {}, [el('h4', { text: 'Live audiogram' }), this.miniWrap])
      ])
    ]));
    this.renderMini();
  };

  AutoRunner.prototype.renderMini = function () {
    AAH.Audiogram.render(this.miniWrap, this.results, { width: 360, height: 300, showShade: true });
  };

  AutoRunner.prototype.onClick = function () {
    if (this._clickAt == null) this._clickAt = performance.now();
    this.listenRing.classList.add('pressed');
    setTimeout(() => this.listenRing.classList.remove('pressed'), 150);
  };

  AutoRunner.prototype.togglePause = function () {
    this.paused = !this.paused;
    this.hint.textContent = this.paused ? 'Paused — resume when ready.' : 'Press the moment you hear a beep.';
  };

  // Present one tone (or a silent catch trial); resolve {heard, falsePositive}.
  AutoRunner.prototype.present = async function (job, level, isCatch) {
    this._clickAt = null;
    const preDelay = 650 + Math.random() * 1500;
    await this.wait(preDelay);
    if (this.aborted) return { heard: false };
    const onset = performance.now();
    let toneLen = 1350; // 3 pulses * (225+225)
    this.listenRing.classList.add('armed');
    if (!isCatch) {
      const t = Audio.playTone({ freq: job.freq, dbHL: level, ear: job.ear, pulses: 3, pulseMs: 225, gapMs: 225 });
      if (t.clipped) toneLen = 1350;
    }
    await this.wait(toneLen + 850);
    this.listenRing.classList.remove('armed');
    const click = this._clickAt;
    const inWindow = click != null && click >= onset - 120;
    if (isCatch) { this.catchTrials++; if (inWindow) this.falsePositives++; return { heard: false, falsePositive: inWindow }; }
    return { heard: inWindow };
  };

  AutoRunner.prototype.wait = async function (ms) {
    const step = 60; let waited = 0;
    while (waited < ms) {
      if (this.aborted) return;
      while (this.paused && !this.aborted) await U.sleep(120);
      await U.sleep(step); waited += step;
    }
  };

  // Modified Hughson–Westlake for a single (ear, freq).
  AutoRunner.prototype.findThreshold = async function (job) {
    const maxLevel = Math.min(95, Audio.maxLevelFor(job.freq));
    let level = 35;                  // start clearly audible-ish
    let lastWasUp = false;
    const perLevel = {};             // level -> {asc, heard}
    let trials = 0;
    this.skip = false;

    // familiarization: one clearly audible beep
    await this.present(job, Math.min(50, maxLevel), false);
    if (this.aborted) return null;

    while (trials < 40 && !this.aborted && !this.skip) {
      // ~1 in 7 trials is a silent catch
      const isCatch = Math.random() < 0.14 && trials > 1;
      const r = await this.present(job, level, isCatch);
      if (this.aborted) return null;
      if (isCatch) { continue; }
      trials++;

      if (r.heard) {
        if (lastWasUp) {
          const k = level; perLevel[k] = perLevel[k] || { asc: 0, heard: 0 };
          perLevel[k].asc++; perLevel[k].heard++;
          if (perLevel[k].heard >= 2) return level; // threshold!
        }
        level = Math.max(-10, level - 10);
        lastWasUp = false;
      } else {
        if (lastWasUp) { const k = level; perLevel[k] = perLevel[k] || { asc: 0, heard: 0 }; perLevel[k].asc++; }
        if (level >= maxLevel) {
          // can't go louder — count a few no-responses then mark NR
          if ((perLevel['nr'] = (perLevel['nr'] || 0) + 1) >= 2) return 'NR';
        }
        level = Math.min(maxLevel, level + 5);
        lastWasUp = true;
      }
    }
    if (this.skip) return null;
    // best estimate if we ran out of trials: lowest level ever heard on ascent
    const heardLevels = Object.keys(perLevel).filter(k => perLevel[k].heard > 0).map(Number);
    return heardLevels.length ? Math.min(...heardLevels) : 'NR';
  };

  AutoRunner.prototype.loop = async function () {
    for (this.i = 0; this.i < this.jobs.length; this.i++) {
      if (this.aborted) break;
      const job = this.jobs[this.i];
      this.statusEar.textContent = (DATA.EAR[job.ear].label + ' ear').toUpperCase();
      this.statusEar.style.color = DATA.EAR[job.ear].color;
      this.statusFreq.textContent = DATA.freqLabel(job.freq);
      this.renderProgress();
      const th = await this.findThreshold(job);
      if (this.aborted) break;
      if (th !== null) { this.results[job.ear][job.freq] = th; this.renderMini(); }
    }
    if (!this.aborted) this.finish(false);
  };

  AutoRunner.prototype.renderProgress = function () {
    U.clear(this.progress);
    const done = this.i, total = this.jobs.length;
    this.progress.appendChild(el('div.prog-track', {}, [el('div.prog-fill', { style: `width:${(done / total) * 100}%` })]));
    this.progress.appendChild(el('div.prog-label', { text: `Frequency ${done + 1} of ${total}` }));
  };

  AutoRunner.prototype.finish = function (stopped) {
    if (this._key) window.removeEventListener('keydown', this._key);
    Audio.stopAll();
    this.aborted = true; ACTIVE = null;
    const haveData = Object.keys(this.results.right).length || Object.keys(this.results.left).length;
    if (!haveData) { U.toast('No thresholds recorded'); app.go('home'); return; }
    const session = U.Store.save({
      type: 'puretone',
      thresholds: this.results,
      meta: { falsePositives: this.falsePositives, catchTrials: this.catchTrials, calibration: Audio.calibration.method, stopped }
    });
    if (this.falsePositives >= 2 && this.falsePositives / Math.max(1, this.catchTrials) > 0.3) {
      U.toast('Several catch trials were pressed — results may be optimistic. Consider retesting.', 'warn');
    }
    app.go('results', { sessionId: session.id });
  };

  /* ====================================================================== *
   *  CUSTOM FREQUENCY TEST — manual exploration
   * ====================================================================== */
  app.register('custom', function () {
    const state = { ear: 'left', freq: 1000, level: 40, steady: false };
    const thresholds = { right: {}, left: {} };
    let playing = null;

    const freqAll = DATA.FREQS_FULL.concat(DATA.FREQS_EHF);
    const freqSelect = el('select.sel', {}, freqAll.map(f => el('option', { value: f, text: DATA.freqLabel(f) })));
    freqSelect.value = state.freq;
    freqSelect.addEventListener('change', () => { state.freq = Number(freqSelect.value); updateMax(); refresh(); });

    const earSeg = segmented(['left', 'right', 'both'], state.ear, v => { state.ear = v; refresh(); }, { left: 'Left', right: 'Right', both: 'Both' });

    const levelVal = el('div.level-val');
    const levelSlider = el('input.slider', { type: 'range', min: -10, max: 95, step: 5, value: state.level });
    levelSlider.addEventListener('input', () => { state.level = Number(levelSlider.value); refresh(); });

    const maxNote = el('div.tiny.muted');
    function updateMax() {
      const max = Audio.maxLevelFor(state.freq);
      levelSlider.max = max;
      if (state.level > max) { state.level = max; levelSlider.value = max; }
      maxNote.textContent = `Usable up to ${max} dB HL at this frequency on your setup.`;
    }

    const recorded = el('div.recorded-list');
    function renderRecorded() {
      U.clear(recorded);
      ['left', 'right'].forEach(earKey => {
        const map = thresholds[earKey];
        const fs = Object.keys(map).map(Number).sort((a, b) => a - b);
        if (!fs.length) return;
        recorded.appendChild(el('div.rec-ear', {}, [
          el('span.rec-ear-label', { text: DATA.EAR[earKey].label + ':', style: `color:${DATA.EAR[earKey].color}` }),
          ...fs.map(f => el('span.rec-chip', { text: `${DATA.freqLabel(f)} · ${map[f]} dB` }))
        ]));
      });
    }

    function refresh() {
      levelVal.textContent = state.level + ' dB HL';
      freqSelect.value = state.freq;
      const max = Audio.maxLevelFor(state.freq);
      levelVal.classList.toggle('over', state.level >= max);
    }

    function play(toggleSteady) {
      if (playing) { playing.stop(); playing = null; playBtn.classList.remove('on'); playBtn.querySelector('.pb-label').textContent = state.steady ? '▶︎ Play steady' : '▶︎ Play beeps'; if (toggleSteady === 'steady') {} else return; }
      const r = Audio.playTone({ freq: state.freq, dbHL: state.level, ear: state.ear, steady: state.steady, pulses: 3 });
      if (r.clipped) U.toast(`Capped at ${r.actualDb} dB HL — raise system volume for louder.`, 'warn');
      if (state.steady) {
        playing = r; playBtn.classList.add('on'); playBtn.querySelector('.pb-label').textContent = '⏹ Stop';
      }
    }

    const playBtn = el('button.play-big', { onclick: async () => { await Audio.resume(); play(); } }, [
      el('span.pb-ic', { text: '🔊' }), el('span.pb-label', { text: '▶︎ Play beeps' })
    ]);

    const steadyToggle = el('label.switch', {}, [
      el('input', { type: 'checkbox', onchange: (e) => { state.steady = e.target.checked; if (playing) { playing.stop(); playing = null; playBtn.classList.remove('on'); } playBtn.querySelector('.pb-label').textContent = state.steady ? '▶︎ Play steady' : '▶︎ Play beeps'; } }),
      el('span.switch-track', {}, [el('span.switch-thumb')]),
      el('span', { text: 'Continuous tone' })
    ]);

    function recordHeard(heard) {
      const earKey = state.ear === 'both' ? 'left' : state.ear;
      if (state.ear === 'both') U.toast('Pick a single ear to log a threshold');
      if (heard) {
        thresholds[earKey][state.freq] = state.level;
        U.toast(`Logged ${DATA.freqLabel(state.freq)} = ${state.level} dB HL (${DATA.EAR[earKey].label})`, 'ok');
      } else {
        // not heard at this level → threshold is above; nudge up
        state.level = Math.min(Audio.maxLevelFor(state.freq), state.level + 5);
        levelSlider.value = state.level; refresh();
      }
      renderRecorded();
    }

    updateMax(); refresh();

    const body = [
      app.calibrationNotice(),
      el('div.custom-grid', {}, [
        app.card('', [
          el('div.field', {}, [el('label', { text: 'Ear' }), earSeg]),
          el('div.field', {}, [el('label', { text: 'Frequency' }), freqSelect]),
          el('div.field', {}, [
            el('label', {}, [el('span', { text: 'Level' }), levelVal]),
            levelSlider,
            el('div.level-marks', {}, [el('span', { text: '−10' }), el('span', { text: 'soft' }), el('span', { text: 'loud' }), el('span', { text: '95' })]),
            maxNote
          ]),
          steadyToggle,
          el('div.fine-step', {}, [
            app.btn('− 5 dB', () => { state.level = Math.max(-10, state.level - 5); levelSlider.value = state.level; refresh(); }, 'ghost'),
            app.btn('+ 5 dB', () => { state.level = Math.min(Number(levelSlider.max), state.level + 5); levelSlider.value = state.level; refresh(); }, 'ghost')
          ]),
          playBtn,
          el('div.heard-row', {}, [
            app.btn('✓ I heard it — log threshold', () => recordHeard(true), 'primary'),
            app.btn('✗ Didn’t hear — louder', () => recordHeard(false), 'ghost')
          ])
        ]),
        app.card('', [
          el('h4', { text: 'Logged thresholds' }),
          el('p.tiny.muted', { text: 'Find the softest level you can just barely hear at each frequency, then log it. Saved thresholds feed your audiogram.' }),
          recorded,
          el('div.row.gap', {}, [
            app.btn('Save to my audiogram', () => {
              if (!Object.keys(thresholds.left).length && !Object.keys(thresholds.right).length) { U.toast('Log at least one threshold first'); return; }
              const s = U.Store.save({ type: 'puretone', thresholds: JSON.parse(JSON.stringify(thresholds)), meta: { mode: 'custom', calibration: Audio.calibration.method } });
              app.go('results', { sessionId: s.id });
            }, 'primary'),
            app.btn('Clear', () => { thresholds.left = {}; thresholds.right = {}; renderRecorded(); }, 'ghost')
          ])
        ])
      ])
    ];

    return {
      title: 'Custom frequency test',
      node: app.page('Custom frequency test', 'Pick any frequency and ear, sweep the level yourself, and log your thresholds.', body),
      onLeave: () => { if (playing) playing.stop(); Audio.stopAll(); }
    };
  });

  /* ====================================================================== *
   *  MASKING TEST
   * ====================================================================== */
  app.register('masking', function () {
    const state = { testEar: 'left', freq: 1000, toneLevel: 30, maskLevel: 40 };
    let masker = null, tone = null;

    const earSeg = segmented(['left', 'right'], state.testEar, v => { state.testEar = v; updateLabels(); }, { left: 'Left (tone here)', right: 'Right (tone here)' });
    const freqSel = el('select.sel', {}, DATA.FREQS_OCTAVE.map(f => el('option', { value: f, text: DATA.freqLabel(f) })));
    freqSel.value = state.freq;
    freqSel.addEventListener('change', () => { state.freq = Number(freqSel.value); if (masker) restartMask(); });

    const toneVal = el('span.lv'); const maskVal = el('span.lv');
    const toneSld = el('input.slider', { type: 'range', min: -10, max: 90, step: 5, value: state.toneLevel });
    const maskSld = el('input.slider', { type: 'range', min: 0, max: 90, step: 5, value: state.maskLevel });
    toneSld.addEventListener('input', () => { state.toneLevel = Number(toneSld.value); toneVal.textContent = state.toneLevel + ' dB'; });
    maskSld.addEventListener('input', () => { state.maskLevel = Number(maskSld.value); maskVal.textContent = state.maskLevel + ' dB'; if (masker) masker.setLevel(state.maskLevel); });

    const maskEarLabel = el('b'); const toneEarLabel = el('b');
    function updateLabels() {
      const t = DATA.EAR[state.testEar].label;
      const m = DATA.EAR[state.testEar === 'left' ? 'right' : 'left'].label;
      toneEarLabel.textContent = t; maskEarLabel.textContent = m;
    }
    updateLabels();
    toneVal.textContent = state.toneLevel + ' dB'; maskVal.textContent = state.maskLevel + ' dB';

    function maskEar() { return state.testEar === 'left' ? 'right' : 'left'; }
    function restartMask() { if (masker) masker.stop(); masker = Audio.startMasking({ freq: state.freq, dbHL: state.maskLevel, ear: maskEar() }); }

    const maskBtn = app.audioButton('▶︎ Start masking noise', () => {
      if (masker) { masker.stop(); masker = null; maskBtn.textContent = '▶︎ Start masking noise'; maskBtn.classList.remove('on'); return; }
      restartMask(); maskBtn.textContent = '⏹ Stop noise'; maskBtn.classList.add('on');
    }, 'ghost');

    const toneBtn = app.audioButton('🔊 Present tone', () => {
      Audio.playTone({ freq: state.freq, dbHL: state.toneLevel, ear: state.testEar, pulses: 3 });
    }, 'primary');

    const body = [
      app.calibrationNotice(),
      el('div.notice', {}, [app.icons.info(), el('span', { html: 'This recreates the clinical masking setup: steady narrow-band noise sits in your <b>non-test</b> ear so it can’t “help”, while you listen for a faint tone in the <b>test</b> ear.' })]),
      el('div.mask-grid', {}, [
        app.card('', [
          el('h4', { html: 'Masking noise → <span class="mask-ear"></span>' }),
          el('div.field', {}, [el('label', { text: 'Test ear (where the tone plays)' }), earSeg]),
          el('div.field', {}, [el('label', { text: 'Frequency' }), freqSel]),
          el('div.field', {}, [el('label', {}, [el('span', { text: 'Noise level → ' }), maskEarLabel, el('span', { text: ' ear  ' }), maskVal]), maskSld]),
          maskBtn
        ]),
        app.card('', [
          el('h4', {}, [el('span', { text: 'Test tone → ' }), toneEarLabel, el('span', { text: ' ear' })]),
          el('div.field', {}, [el('label', {}, [el('span', { text: 'Tone level  ' }), toneVal]), toneSld]),
          toneBtn,
          el('p.tiny.muted', { text: 'With the noise running, drop the tone until you can no longer pick it out, then nudge it up to the softest level you can still detect through the noise. That’s a masked threshold.' })
        ])
      ]),
      el('div.about-cal', {}, [
        el('h4', { text: 'The plateau method' }),
        el('p', { html: 'Audiologists raise the masking noise in steps. If the tone’s apparent threshold rises in lock-step with the noise, the tone was being heard in the <i>wrong</i> ear (cross-hearing). Once it stops shifting — a “plateau” — you’ve found the true threshold of the test ear. Try it: raise the noise 10 dB and see whether you need to raise the tone to keep hearing it.' })
      ])
    ];

    const node = app.page('Masking test', 'Noise in one ear, tone in the other — how clinics isolate a single ear.', body);
    node.querySelector('.mask-ear').textContent = DATA.EAR[maskEar()].label + ' ear';

    return { title: 'Masking test', node, onLeave: () => { if (masker) masker.stop(); Audio.stopAll(); } };
  });

  /* ---- shared: segmented control ---------------------------------------- */
  function segmented(values, current, onChange, labels) {
    const seg = el('div.seg');
    values.forEach(v => {
      const b = el('button.seg-btn' + (v === current ? '.active' : ''), {
        onclick: () => { seg.querySelectorAll('.seg-btn').forEach(x => x.classList.remove('active')); b.classList.add('active'); onChange(v); }
      }, (labels && labels[v]) || v);
      seg.appendChild(b);
    });
    return seg;
  }
  AAH.segmented = segmented;

})(window.AAH);
