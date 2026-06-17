/* ============================================================================
 * Audiology at Home — extras.js
 * Tinnitus matching, and the "Explore" extras: hearing-range / hearing-age
 * sweep, gap detection (temporal resolution), pitch discrimination, loudness
 * discomfort, and a stereo / binaural check.
 * ==========================================================================*/
window.AAH = window.AAH || {};

(function (AAH) {
  'use strict';

  const U = AAH.U, el = U.el, Audio = AAH.Audio, DATA = AAH.DATA, app = AAH.app;

  /* ====================================================================== *
   *  TINNITUS MATCHING
   * ====================================================================== */
  app.register('tinnitus', function () {
    const state = { freq: 4000, level: 30, ear: 'both' };
    let tone = null;

    const freqVal = el('div.level-val');
    const freqSld = el('input.slider', { type: 'range', min: Math.log(250), max: Math.log(12000), step: 0.001, value: Math.log(state.freq) });
    function freqFromSlider() { state.freq = Math.round(Math.exp(Number(freqSld.value)) / 10) * 10; }
    freqSld.addEventListener('input', () => { freqFromSlider(); freqVal.textContent = DATA.freqLabel(state.freq); if (tone) retone(); });

    const lvlVal = el('div.level-val', { text: state.level + ' dB HL' });
    const lvlSld = el('input.slider', { type: 'range', min: -5, max: 70, step: 2, value: state.level });
    lvlSld.addEventListener('input', () => { state.level = Number(lvlSld.value); lvlVal.textContent = state.level + ' dB HL'; if (tone) retone(); });

    const earSeg = AAH.segmented(['both', 'left', 'right'], state.ear, v => { state.ear = v; if (tone) retone(); }, { both: 'Both', left: 'Left', right: 'Right' });

    function retone() { if (tone) tone.stop(); tone = Audio.playTone({ freq: state.freq, dbHL: state.level, ear: state.ear, steady: true }); }
    const playBtn = app.audioButton('▶︎ Play matching tone', () => {
      if (tone) { tone.stop(); tone = null; playBtn.textContent = '▶︎ Play matching tone'; playBtn.classList.remove('on'); return; }
      retone(); playBtn.textContent = '⏹ Stop'; playBtn.classList.add('on');
    }, 'primary');

    const result = el('div.tinnitus-result');
    function saveMatch() {
      U.Store.save({ type: 'tinnitus', result: { freq: state.freq, level: state.level, ear: state.ear } });
      U.clear(result);
      result.appendChild(el('div.notice.ok', {}, [app.icons.info(), el('span', { html: `Saved: your tinnitus most resembles a <b>${DATA.freqLabel(state.freq)}</b> tone at about <b>${state.level} dB HL</b>${state.ear !== 'both' ? ' (' + DATA.EAR[state.ear].label + ')' : ''}.` })]));
    }

    /* residual inhibition */
    let riNoise = null, riTimer = null;
    const riStatus = el('div.ri-status', { text: 'Plays 60 seconds of matched-band noise, then check whether your tinnitus is briefly quieter.' });
    const riBtn = app.audioButton('▶︎ Start 60-second masker', () => {
      if (riNoise) { stopRI(); return; }
      riNoise = Audio.startMasking({ freq: state.freq, dbHL: Math.min(60, state.level + 15), ear: state.ear });
      riBtn.textContent = '⏹ Stop early'; let left = 60;
      riStatus.textContent = 'Masking… ' + left + 's — relax and listen.';
      riTimer = setInterval(() => { left--; riStatus.textContent = left > 0 ? ('Masking… ' + left + 's') : ''; if (left <= 0) { stopRI(); riStatus.textContent = 'Done — is your tinnitus softer or gone for a few seconds? That’s “residual inhibition”.'; } }, 1000);
    }, 'ghost');
    function stopRI() { if (riNoise) riNoise.stop(); riNoise = null; if (riTimer) clearInterval(riTimer); riBtn.textContent = '▶︎ Start 60-second masker'; }

    freqVal.textContent = DATA.freqLabel(state.freq);

    const body = [
      app.calibrationNotice(),
      el('div.notice', {}, [app.icons.info(), el('span', { html: 'Many people have mild tinnitus. This mirrors the clinical workup: <b>match the pitch</b>, then <b>match the loudness</b>, then try a masker. It’s for self-understanding — persistent or one-sided tinnitus should be checked.' })]),
      el('div.tin-grid', {}, [
        app.card('', [
          el('h4', { text: '1 · Match the pitch' }),
          el('div.field', {}, [el('label', {}, [el('span', { text: 'Frequency' }), freqVal]), freqSld]),
          el('p.tiny.muted', { text: 'Slide until the tone sits at the same pitch as your ringing/buzzing. Tinnitus often matches the region of greatest hearing loss.' }),
          el('h4', { text: '2 · Match the loudness' }),
          el('div.field', {}, [el('label', {}, [el('span', { text: 'Level' }), lvlVal]), lvlSld]),
          el('div.field', {}, [el('label', { text: 'Ear' }), earSeg]),
          playBtn,
          el('div.row.gap', {}, [app.btn('Save my match', saveMatch, 'primary')]),
          result
        ]),
        app.card('', [
          el('h4', { text: '3 · Residual inhibition' }),
          riStatus,
          riBtn,
          el('p.tiny.muted', { text: 'Brief quieting after masking is common and harmless. It’s sometimes used to guide sound-therapy approaches.' })
        ])
      ])
    ];
    return { title: 'Tinnitus matching', node: app.page('Tinnitus matching', 'Pin down the pitch and loudness of what you hear.', body), onLeave: () => { if (tone) tone.stop(); stopRI(); Audio.stopAll(); } };
  });

  /* ====================================================================== *
   *  EXPLORE HUB
   * ====================================================================== */
  app.register('explore', function () {
    const tests = [
      { key: 'range', icon: '📡', title: 'Hearing range & “hearing age”', desc: 'Sweep up into the high frequencies to find the highest pitch you can hear — and the rough age it corresponds to.' },
      { key: 'gap', icon: '⏱️', title: 'Gap detection', desc: 'Find the shortest silent gap you can detect in noise — a measure of how well your ears resolve sounds in time.' },
      { key: 'pitch', icon: '🎵', title: 'Pitch discrimination', desc: 'How small a difference in pitch can you tell apart? Adapts to find your just-noticeable difference.' },
      { key: 'ucl', icon: '🔊', title: 'Loudness comfort & discomfort', desc: 'Map your comfortable and uncomfortable loudness levels — your usable dynamic range. Stop the moment it’s too loud.' },
      { key: 'stereo', icon: '🎧', title: 'Stereo & binaural check', desc: 'Confirm left/right channels, balance, and hear a binaural beat that only exists inside your head.' }
    ];
    const grid = el('div.subtest-grid', {}, tests.map(t =>
      el('button.subtest-card', { onclick: () => startExplore(t.key) }, [
        el('div.st-icon', { text: t.icon }), el('div.st-title', { text: t.title }), el('div.st-desc', { text: t.desc })
      ])
    ));
    return { title: 'Explore & extras', node: app.page('Explore & extras', 'Psychoacoustic experiments beyond the standard exam.', [grid]) };
  });

  function startExplore(key) {
    const host = el('div');
    const view = ({ range: rangeFlow, gap: gapFlow, pitch: pitchFlow, ucl: uclFlow, stereo: stereoFlow })[key](host);
    app._leave = view.onLeave || null;
    U.clear(app.main); app.main.appendChild(host); window.scrollTo(0, 0);
    app.renderHeader(view.title);
  }

  /* ---- hearing range / hearing age -------------------------------------- */
  function rangeFlow(host) {
    let freq = 8000; let highest = null; let tone = null; const ear = 'both';
    const freqDisp = el('div.range-freq', { text: DATA.freqLabel(freq) });
    function play() { if (tone) tone.stop(); tone = Audio.playSteady(freq, 55, ear, 1600); }
    const playBtn = app.audioButton('🔊 Play this frequency', play, 'primary');

    function heard() { highest = freq; bump(true); }
    function notHeard() { bump(false); }
    function bump(up) {
      if (up) freq = Math.min(20000, Math.round(freq * 1.08));
      else { finish(); return; }
      freqDisp.textContent = DATA.freqLabel(freq);
      if (freq >= 20000) { highest = 20000; finish(); return; }
      play();
    }
    function finish() {
      if (tone) tone.stop();
      const h = highest || freq;
      const age = DATA.HEARING_AGE.find(a => h >= a.f) || DATA.HEARING_AGE[DATA.HEARING_AGE.length - 1];
      U.Store.save({ type: 'range', result: { highest: h } });
      U.clear(host); host.appendChild(app.page('Hearing range', null, [
        app.card('result-card', [
          el('div.big-result', {}, [el('div.br-num', { text: DATA.freqLabel(h) }), el('div.br-cap', { text: 'highest frequency you heard' })]),
          el('div.score-band', {}, [el('b', { text: 'Hearing age: ' + age.label }), el('span', { text: 'Our ability to hear very high frequencies fades with age — this is a fun proxy, not a medical age.' })]),
          el('p.tiny.muted', { text: 'Many speakers, laptops and Bluetooth devices roll off above ~15 kHz, so a low result can be your hardware, not your ears. Wired headphones give the truest picture.' }),
          el('div.row.gap', {}, [app.btn('Try again', () => startExplore('range'), 'ghost'), app.btn('Back', () => app.go('explore'), 'primary')])
        ])
      ]));
    }
    host.appendChild(app.page('Hearing range & hearing age', 'We climb in small steps. Play each tone and say whether you can still hear it.', [
      app.calibrationNotice(),
      app.card('center-card', [freqDisp, playBtn, el('div.heard-row', {}, [app.btn('✓ I can hear it', heard, 'primary'), app.btn('✗ Silence — stop', notHeard, 'ghost')])]),
      el('p.tiny.muted.center', { text: 'Start around 8 kHz and keep going until it falls silent.' })
    ]));
    return { title: 'Hearing range', onLeave: () => { if (tone) tone.stop(); } };
  }

  /* ---- gap detection ----------------------------------------------------- */
  function gapFlow(host) {
    let gapMs = 20; let reversals = [], last = null, trials = 0; const MAXT = 24;
    const status = el('div.gap-status', { text: 'You’ll hear noise that may or may not contain a tiny silent gap. Did you hear a gap?' });
    const gapDisp = el('div.range-freq', { text: gapMs + ' ms' });
    let hasGap = true;

    async function present() {
      hasGap = Math.random() < 0.7; // mostly gap trials
      const ctx = Audio.ctx; await Audio.resume();
      const dur = 0.5; const t0 = Audio.ctx.currentTime + 0.05;
      const noise = makeBurst(Audio.ctx);
      const g = Audio.ctx.createGain(); g.gain.value = 0.12;
      noise.connect(g); g.connect(Audio.masterGain);
      noise.start(t0); noise.stop(t0 + dur);
      if (hasGap) {
        const gapStart = t0 + dur / 2 - (gapMs / 1000) / 2;
        g.gain.setValueAtTime(0.12, gapStart);
        g.gain.setValueAtTime(0, gapStart + 0.001);
        g.gain.setValueAtTime(0, gapStart + gapMs / 1000 - 0.001);
        g.gain.setValueAtTime(0.12, gapStart + gapMs / 1000);
      }
    }
    const playBtn = app.audioButton('🔊 Play sound', present, 'primary');
    function answer(saidGap) {
      const correct = saidGap === hasGap; trials++;
      if (last !== null && correct !== last) reversals.push(gapMs);
      last = correct;
      gapMs = correct ? Math.max(2, Math.round(gapMs * 0.8)) : Math.min(60, Math.round(gapMs * 1.3));
      gapDisp.textContent = gapMs + ' ms';
      if (trials >= MAXT || reversals.length >= 8) { finish(); return; }
    }
    function finish() {
      const used = reversals.slice(-6); const thr = used.length ? Math.round(used.reduce((a, b) => a + b, 0) / used.length) : gapMs;
      const band = thr <= 6 ? 'Excellent temporal resolution.' : thr <= 12 ? 'Normal temporal resolution.' : thr <= 25 ? 'Slightly reduced — can relate to processing in noise.' : 'Reduced — gaps need to be fairly long to notice.';
      U.Store.save({ type: 'gap', result: { thresholdMs: thr } });
      U.clear(host); host.appendChild(app.page('Gap detection', null, [
        app.card('result-card', [
          el('div.big-result', {}, [el('div.br-num', { text: thr + ' ms' }), el('div.br-cap', { text: 'shortest gap you reliably detected' })]),
          el('div.score-band', {}, [el('b', { text: band }), el('span', { text: 'Temporal resolution underlies following rapid speech and telling sounds apart in time.' })]),
          el('div.row.gap', {}, [app.btn('Try again', () => startExplore('gap'), 'ghost'), app.btn('Back', () => app.go('explore'), 'primary')])
        ])
      ]));
    }
    host.appendChild(app.page('Gap detection', 'Listen for a momentary silent gap inside a burst of noise.', [
      app.card('center-card', [gapDisp, status, playBtn, el('div.heard-row', {}, [app.btn('I heard a gap', () => answer(true), 'primary'), app.btn('No gap', () => answer(false), 'ghost')])])
    ]));
    return { title: 'Gap detection', onLeave: () => Audio.stopAll() };
  }
  function makeBurst(ctx) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buffer; return src;
  }

  /* ---- pitch discrimination --------------------------------------------- */
  function pitchFlow(host) {
    const base = 1000; let diff = 50; let reversals = [], last = null, trials = 0; const MAXT = 24;
    let higherSecond = true;
    const status = el('div.gap-status', { text: 'You’ll hear two tones. Was the SECOND higher or lower than the first?' });
    const diffDisp = el('div.range-freq', { text: diff + ' Hz apart' });

    async function present() {
      await Audio.resume(); higherSecond = Math.random() < 0.5;
      const f2 = higherSecond ? base + diff : base - diff;
      Audio.playSteady(base, 45, 'both', 500);
      setTimeout(() => Audio.playSteady(f2, 45, 'both', 500), 650);
    }
    const playBtn = app.audioButton('🔊 Play the pair', present, 'primary');
    function answer(saidHigher) {
      const correct = saidHigher === higherSecond; trials++;
      if (last !== null && correct !== last) reversals.push(diff);
      last = correct;
      diff = correct ? Math.max(1, Math.round(diff * 0.8)) : Math.min(300, Math.round(diff * 1.3));
      diffDisp.textContent = diff + ' Hz apart';
      if (trials >= MAXT || reversals.length >= 8) { finish(); return; }
    }
    function finish() {
      const used = reversals.slice(-6); const thr = used.length ? Math.round(used.reduce((a, b) => a + b, 0) / used.length) : diff;
      const pct = (thr / base * 100).toFixed(1);
      const band = thr <= 5 ? 'Excellent pitch sensitivity.' : thr <= 15 ? 'Normal pitch discrimination.' : thr <= 40 ? 'Slightly coarse pitch resolution.' : 'Reduced pitch discrimination.';
      U.Store.save({ type: 'pitch', result: { thresholdHz: thr } });
      U.clear(host); host.appendChild(app.page('Pitch discrimination', null, [
        app.card('result-card', [
          el('div.big-result', {}, [el('div.br-num', { text: thr + ' Hz' }), el('div.br-cap', { text: 'smallest pitch difference at 1 kHz (≈' + pct + '%)' })]),
          el('div.score-band', {}, [el('b', { text: band }), el('span', { text: 'Fine pitch resolution helps with music and telling similar voices apart.' })]),
          el('div.row.gap', {}, [app.btn('Try again', () => startExplore('pitch'), 'ghost'), app.btn('Back', () => app.go('explore'), 'primary')])
        ])
      ]));
    }
    host.appendChild(app.page('Pitch discrimination', 'Two tones, back to back. Which way did the second move?', [
      app.card('center-card', [diffDisp, status, playBtn, el('div.heard-row', {}, [app.btn('⬆︎ Second higher', () => answer(true), 'primary'), app.btn('⬇︎ Second lower', () => answer(false), 'ghost')])])
    ]));
    return { title: 'Pitch discrimination', onLeave: () => Audio.stopAll() };
  }

  /* ---- loudness comfort / discomfort (UCL) ------------------------------ */
  function uclFlow(host) {
    const state = { freq: 1000, level: 30, ear: 'both' };
    let tone = null; let mcl = null, ucl = null;
    const lvlVal = el('div.level-val', { text: state.level + ' dB HL' });
    const sld = el('input.slider', { type: 'range', min: 0, max: 100, step: 2, value: state.level });
    sld.addEventListener('input', () => { state.level = Number(sld.value); lvlVal.textContent = state.level + ' dB HL'; if (tone) { tone.stop(); tone = Audio.playTone({ freq: state.freq, dbHL: state.level, ear: state.ear, steady: true }); } });
    const freqSel = el('select.sel', {}, DATA.FREQS_OCTAVE.map(f => el('option', { value: f, text: DATA.freqLabel(f) })));
    freqSel.value = state.freq; freqSel.addEventListener('change', () => state.freq = Number(freqSel.value));
    const playBtn = app.audioButton('▶︎ Play / update tone', () => { if (tone) tone.stop(); tone = Audio.playTone({ freq: state.freq, dbHL: state.level, ear: state.ear, steady: true }); }, 'primary');
    const out = el('div.ucl-out');
    function markMCL() { mcl = state.level; render(); }
    function markUCL() { ucl = state.level; if (tone) { tone.stop(); tone = null; } render(); }
    function render() {
      U.clear(out);
      if (mcl != null) out.appendChild(el('div.ucl-row', {}, [el('b', { text: 'Most comfortable: ' }), el('span', { text: mcl + ' dB HL' })]));
      if (ucl != null) out.appendChild(el('div.ucl-row', {}, [el('b', { text: 'Uncomfortable: ' }), el('span', { text: ucl + ' dB HL' })]));
      if (mcl != null && ucl != null) {
        const dr = ucl - mcl;
        out.appendChild(el('div.notice' + (ucl < 85 ? '.warn' : ''), {}, [app.icons.info(), el('span', { html: ucl < 85 ? 'A low discomfort level can signal loudness recruitment, often seen with cochlear hearing loss — worth mentioning to a professional.' : `Your comfortable-to-uncomfortable range here is about <b>${dr} dB</b>.` })]));
        U.Store.save({ type: 'ucl', result: { freq: state.freq, mcl, ucl } });
      }
    }
    host.appendChild(app.page('Loudness comfort & discomfort', 'Raise the level slowly. Mark where it’s most comfortable, then where it first becomes uncomfortable.', [
      app.calibrationNotice(),
      el('div.notice.warn', {}, [app.icons.info(), el('span', { html: '<b>Go gently.</b> Stop the instant a sound is unpleasant — never push into pain. Skip this if you have hyperacusis or ear pain.' })]),
      app.card('center-card', [
        el('div.field', {}, [el('label', { text: 'Frequency' }), freqSel]),
        el('div.field', {}, [el('label', {}, [el('span', { text: 'Level' }), lvlVal]), sld]),
        playBtn,
        el('div.heard-row', {}, [app.btn('🙂 Most comfortable here', markMCL, 'ghost'), app.btn('🛑 Uncomfortable here', markUCL, 'ghost danger')]),
        out
      ])
    ]));
    return { title: 'Loudness comfort', onLeave: () => { if (tone) tone.stop(); } };
  }

  /* ---- stereo / binaural check ------------------------------------------ */
  function stereoFlow(host) {
    let beat = null;
    const playBeat = app.audioButton('▶︎ Play binaural beat (10 Hz)', () => {
      if (beat) { beat.l.stop(); beat.r.stop(); beat = null; playBeat.textContent = '▶︎ Play binaural beat (10 Hz)'; return; }
      const l = Audio.playTone({ freq: 300, dbHL: 45, ear: 'left', steady: true });
      const r = Audio.playTone({ freq: 310, dbHL: 45, ear: 'right', steady: true });
      beat = { l, r }; playBeat.textContent = '⏹ Stop';
    }, 'ghost');
    host.appendChild(app.page('Stereo & binaural check', 'Confirm your channels — then a little perceptual magic.', [
      app.card('', [
        el('h4', { text: 'Channel & balance check' }),
        el('div.row.gap.center', {}, [
          app.audioButton('◀︎ Left', () => Audio.playTone({ freq: 1000, dbHL: 50, ear: 'left' }), 'ghost'),
          app.audioButton('Both', () => Audio.playTone({ freq: 1000, dbHL: 50, ear: 'both' }), 'ghost'),
          app.audioButton('Right ▶︎', () => Audio.playTone({ freq: 1000, dbHL: 50, ear: 'right' }), 'ghost')
        ]),
        el('p.tiny.muted', { text: 'You should hear left on the left, right on the right, and “both” centred in your head. If both feels off to one side, your ears may differ in sensitivity — check the full test.' })
      ]),
      app.card('', [
        el('h4', { text: 'Binaural beat' }),
        el('p', { html: 'We play <b>300 Hz</b> in one ear and <b>310 Hz</b> in the other. Each ear hears a steady tone, but your brain combines them and you perceive a <b>10 Hz pulsing</b> that isn’t physically there. It only works with headphones — proof your brain processes the two ears together.' }),
        playBeat
      ])
    ]));
    return { title: 'Stereo & binaural check', onLeave: () => { if (beat) { beat.l.stop(); beat.r.stop(); } Audio.stopAll(); } };
  }

})(window.AAH);
