/* ============================================================================
 * Audiology at Home — app.js
 * Application shell: routing, header, home, onboarding, setup & calibration,
 * quiet-room (microphone) check, and the Learn section.
 * Individual test modules register their screens onto AAH.app.screens.
 * ==========================================================================*/
window.AAH = window.AAH || {};

(function (AAH) {
  'use strict';

  const U = AAH.U, el = U.el, Audio = AAH.Audio, DATA = AAH.DATA;
  const ONBOARD_KEY = 'aah.onboarded.v1';
  const VERSION = '0.1.0';
  AAH.VERSION = VERSION;

  const app = {
    screens: {},        // name -> function(params) -> {title, node, onLeave?}
    current: null,
    root: null,
    headerEl: null,
    _leave: null
  };

  /* ---- registration API for other modules -------------------------------- */
  app.register = function (name, factory) { this.screens[name] = factory; };

  /* ---- routing ----------------------------------------------------------- */
  app.go = function (name, params) {
    if (this._leave) { try { this._leave(); } catch (e) {} this._leave = null; }
    Audio.stopAll(); U.TTS.cancel();
    const factory = this.screens[name];
    if (!factory) { console.warn('No screen', name); return; }
    this.current = name;
    const view = factory(params || {});
    this._leave = view.onLeave || null;
    U.clear(this.main);
    this.main.appendChild(view.node);
    this.main.scrollTop = 0;
    window.scrollTo(0, 0);
    this.renderHeader(view.title);
    location.hash = name === 'home' ? '' : '#' + name;
  };

  app.back = function () { this.go('home'); };

  /* ---- header ------------------------------------------------------------ */
  app.renderHeader = function (title) {
    U.clear(this.headerEl);
    const left = el('div.hd-left', {}, [
      el('button.icon-btn', { title: 'Home', 'aria-label': 'Home', onclick: () => app.go('home') }, [iconHome()]),
      el('div.hd-title', {}, [
        el('span.hd-app', { text: 'Audiology at Home' }),
        title && title !== 'Home' ? el('span.hd-sub', { text: title }) : null
      ])
    ]);
    const cal = Audio.calibration || Audio.loadCalibration();
    const calLabel = cal.method === 'slm' ? 'Meter-calibrated' : cal.method === 'volume' ? 'Volume-set' : 'Uncalibrated';
    const right = el('div.hd-right', {}, [
      el('button.chip' + (cal.method === 'default' ? '.chip-warn' : '.chip-ok'), {
        title: 'Calibration status', onclick: () => app.go('setup')
      }, [iconWave(), el('span', { text: calLabel })]),
      el('button.icon-btn', { title: 'Setup & calibration', 'aria-label': 'Setup', onclick: () => app.go('setup') }, [iconGear()]),
      el('button.icon-btn', { title: 'Learn', 'aria-label': 'Learn', onclick: () => app.go('learn') }, [iconBook()])
    ]);
    this.headerEl.appendChild(left);
    this.headerEl.appendChild(right);
  };

  /* ---- shared layout helpers (used by all test modules) ------------------ */
  app.page = function (titleHtml, subtitle, bodyNodes) {
    return el('div.page', {}, [
      el('div.page-head', {}, [
        el('h1.page-title', { html: titleHtml }),
        subtitle ? el('p.page-sub', { html: subtitle }) : null
      ]),
      el('div.page-body', {}, bodyNodes)
    ]);
  };

  app.card = function (cls, nodes) { return el('div.card' + (cls ? '.' + cls : ''), {}, nodes); };

  app.btn = function (label, onclick, cls) {
    return el('button.btn' + (cls ? '.' + cls : ''), { onclick }, label);
  };

  // A guarded "start" that resumes audio from the user gesture.
  app.audioButton = function (label, fn, cls) {
    return el('button.btn' + (cls ? '.' + cls : ''), {
      onclick: async (e) => { await Audio.resume(); fn(e); }
    }, label);
  };

  app.calibrationNotice = function () {
    const cal = Audio.calibration;
    if (cal && cal.method === 'slm') return null;
    const msg = cal && cal.method === 'volume'
      ? 'Levels are set relative to your volume reference — treat dB numbers as approximate.'
      : 'Not yet calibrated — dB values are relative, not clinical. Run Setup for a closer match.';
    return el('div.notice', {}, [
      iconInfo(),
      el('span', { html: msg + ' ' }),
      el('a', { href: '#setup', onclick: (e) => { e.preventDefault(); app.go('setup'); }, text: 'Calibrate →' })
    ]);
  };

  /* ====================================================================== *
   *  HOME
   * ====================================================================== */
  const MODES = [
    { name: 'fulltest', icon: '🎧', title: 'Full Hearing Test', tag: 'Pure-tone audiometry',
      desc: 'A guided pure-tone test across all standard frequencies in both ears — the core exam, with an automatic threshold-finding mode.' },
    { name: 'custom', icon: '🎚️', title: 'Custom Frequency Test', tag: 'Pick & probe',
      desc: 'Choose exactly which frequencies and which ear to test, and control the level yourself. Great for exploring a specific region.' },
    { name: 'speech', icon: '🗣️', title: 'Speech Tests', tag: 'SRT · Words · In-noise',
      desc: 'Speech reception threshold, word recognition, digits-in-noise and a sentence-in-noise task to gauge real-world understanding.' },
    { name: 'masking', icon: '🔀', title: 'Masking Test', tag: 'Noise in one ear',
      desc: 'The dichotic test audiologists use: masking noise in one ear while you listen for a tone in the other, to isolate each ear.' },
    { name: 'results', icon: '📈', title: 'My Audiogram & Results', tag: 'See & understand',
      desc: 'View your results plotted as a clinical audiogram, with a plain-language explanation, a hearing rating, and history to compare.' },
    { name: 'tinnitus', icon: '🔔', title: 'Tinnitus Matching', tag: 'Pitch & loudness',
      desc: 'Match the pitch and loudness of ringing or buzzing you hear, and try residual inhibition — the same workup used in clinic.' },
    { name: 'explore', icon: '🧪', title: 'Explore & Extras', tag: 'Range · timing · pitch',
      desc: 'Hearing-range ("hearing age") sweep, gap-detection timing, pitch discrimination, loudness comfort, equal-loudness and a stereo check.' },
    { name: 'learn', icon: '📚', title: 'Learn', tag: 'How it all works',
      desc: 'What audiologists measure, how to read an audiogram, the speech banana, calibration, and the limits of an at-home test.' }
  ];

  app.register('home', function () {
    const grid = el('div.mode-grid', {}, MODES.map(m =>
      el('button.mode-card', { onclick: () => app.go(m.name) }, [
        el('div.mode-icon', { text: m.icon }),
        el('div.mode-body', {}, [
          el('div.mode-tag', { text: m.tag }),
          el('div.mode-title', { text: m.title }),
          el('div.mode-desc', { text: m.desc })
        ]),
        el('div.mode-arrow', { html: '→' })
      ])
    ));

    const hero = el('div.hero', {}, [
      el('div.hero-text', {}, [
        el('h1', { html: 'Test your hearing, <span class="accent">at home</span>.' }),
        el('p', { text: 'A hands-on, educational replica of the tests an audiologist runs — pure-tone audiometry, masking, speech-in-noise and more — so you can explore how your hearing works and learn to read your own audiogram.' }),
        el('div.hero-actions', {}, [
          app.btn('Start full test', () => app.go('fulltest'), 'primary big'),
          app.btn('Quick setup & calibration', () => app.go('setup'), 'ghost big')
        ]),
        el('div.hero-status', {}, [ headphoneStatusChip(), quietStatusChip() ])
      ]),
      el('div.hero-art', {}, [ heroAudiogramArt() ])
    ]);

    const disclaimer = el('div.disclaimer-banner', {}, [
      el('strong', { text: 'For learning, not diagnosis. ' }),
      el('span', { text: 'A web browser and consumer headphones cannot match a calibrated clinical audiometer in a sound booth. Use this to understand and explore your hearing — but see a licensed audiologist for any real concern.' })
    ]);

    const footer = el('div.app-footer', {}, [
      el('span', { html: 'Audiology at Home · v' + VERSION + ' · built for curiosity, not diagnosis' }),
      el('span.foot-links', {}, [
        el('a', { href: '#learn', onclick: (e) => { e.preventDefault(); app.go('learn'); }, text: 'Learn' }),
        el('a', { href: '#setup', onclick: (e) => { e.preventDefault(); app.go('setup'); }, text: 'Calibrate' }),
        el('a', { href: '#quiet', onclick: (e) => { e.preventDefault(); app.go('quiet'); }, text: 'Quiet-room check' })
      ])
    ]);

    return { title: 'Home', node: app.page('', null, [hero, grid, disclaimer, footer]) };
  });

  function headphoneStatusChip() {
    return el('div.status-chip', {}, [el('span', { text: '🎧 Use stereo headphones' })]);
  }
  function quietStatusChip() {
    return el('button.status-chip.clickable', { onclick: () => app.go('quiet') }, [el('span', { text: '🔇 Check your room is quiet →' })]);
  }

  /* ====================================================================== *
   *  ONBOARDING (first run) — headphone L/R check + disclaimer
   * ====================================================================== */
  app.maybeOnboard = function () {
    if (localStorage.getItem(ONBOARD_KEY)) return false;
    app.go('onboard');
    return true;
  };

  app.register('onboard', function () {
    let step = 0;
    const host = el('div.onboard');
    const cardWrap = el('div.onboard-card');
    host.appendChild(cardWrap);

    function setStep(n) { step = n; render(); }

    function render() {
      U.clear(cardWrap);
      if (step === 0) {
        cardWrap.appendChild(el('div.onboard-inner', {}, [
          el('div.ob-emoji', { text: '🎧' }),
          el('h2', { text: 'Welcome to Audiology at Home' }),
          el('p.ob-lead', { text: 'A detailed, educational hearing-test suite that mirrors what audiologists do — so you can explore your own hearing and learn to read the results.' }),
          el('ul.ob-list', {}, [
            el('li', { html: '<b>Use wired stereo headphones</b> in a quiet room. Bluetooth adds processing that skews results.' }),
            el('li', { html: 'Set your system volume to a comfortable mid-level before you begin.' }),
            el('li', { html: 'This is for <b>learning and self-exploration</b>, not medical diagnosis.' })
          ]),
          el('div.ob-actions', {}, [ app.btn('I understand — continue', () => setStep(1), 'primary big') ])
        ]));
      } else if (step === 1) {
        cardWrap.appendChild(el('div.onboard-inner', {}, [
          el('div.ob-emoji', { text: '👂' }),
          el('h2', { text: 'Channel check: left & right' }),
          el('p.ob-lead', { text: 'Let’s confirm your headphones are on the correct ears and both channels work. Tap each button and confirm you hear the beep only on that side.' }),
          el('div.ob-lr', {}, [
            app.audioButton('◀︎ Play LEFT ear', () => Audio.playTone({ freq: 1000, dbHL: 55, ear: 'left' }), 'big ghost'),
            app.audioButton('Play RIGHT ear ▶︎', () => Audio.playTone({ freq: 1000, dbHL: 55, ear: 'right' }), 'big ghost')
          ]),
          el('p.ob-hint', { text: 'Heard left on the left and right on the right? If they’re swapped, switch your earpieces around.' }),
          el('div.ob-actions', {}, [
            app.btn('Back', () => setStep(0), 'ghost'),
            app.btn('Both sides correct →', () => setStep(2), 'primary')
          ])
        ]));
      } else {
        cardWrap.appendChild(el('div.onboard-inner', {}, [
          el('div.ob-emoji', { text: '🎚️' }),
          el('h2', { text: 'One more thing: calibration' }),
          el('p.ob-lead', { html: 'Browsers can’t know the true loudness reaching your ears, so dB numbers start out <b>relative</b>. You can improve this in Setup — either set a comfortable volume reference, or use a free phone sound-level-meter app for a closer match.' }),
          el('div.ob-actions', {}, [
            app.btn('Calibrate now', () => { finish(); app.go('setup'); }, 'primary'),
            app.btn('Skip — I’ll explore first', () => { finish(); app.go('home'); }, 'ghost')
          ])
        ]));
      }
    }
    function finish() { try { localStorage.setItem(ONBOARD_KEY, '1'); } catch (e) {} }

    render();
    return { title: 'Welcome', node: host };
  });

  /* ====================================================================== *
   *  SETUP & CALIBRATION
   * ====================================================================== */
  app.register('setup', function () {
    const cal = Object.assign(Audio.defaultCalibration(), Audio.calibration || {});
    let lrTone = null;

    const status = el('div.cal-status');
    function refreshStatus() {
      U.clear(status);
      const c = Audio.calibration;
      const label = c.method === 'slm' ? ['Meter-calibrated', 'ok'] : c.method === 'volume' ? ['Volume reference set', 'warn'] : ['Uncalibrated (relative dB)', 'warn'];
      status.appendChild(el('div.cal-pill.' + label[1], {}, [iconWave(), el('span', { text: label[0] })]));
      if (c.savedAt) status.appendChild(el('span.cal-saved', { text: 'Saved ' + U.fmtDate(c.savedAt) }));
    }
    refreshStatus();

    /* --- 1. headphone / channel check --- */
    const sec1 = app.card('cal-sec', [
      el('h3', { html: '1 · Headphones &amp; channels' }),
      el('p.muted', { text: 'Confirm stereo separation and correct sides before testing.' }),
      el('div.row.gap', {}, [
        app.audioButton('◀︎ Left', () => Audio.playTone({ freq: 1000, dbHL: 55, ear: 'left' }), 'ghost'),
        app.audioButton('Both', () => Audio.playTone({ freq: 1000, dbHL: 55, ear: 'both' }), 'ghost'),
        app.audioButton('Right ▶︎', () => Audio.playTone({ freq: 1000, dbHL: 55, ear: 'right' }), 'ghost')
      ])
    ]);

    /* --- 2. comfortable volume reference --- */
    let volTone = null;
    const volBtn = app.audioButton('▶︎ Play 1 kHz reference', () => {
      if (volTone) { volTone.stop(); volTone = null; volBtn.textContent = '▶︎ Play 1 kHz reference'; return; }
      volTone = Audio.playTone({ freq: 1000, dbHL: cal.slmRefHL || 70, ear: 'both', steady: true });
      volBtn.textContent = '⏹ Stop';
    }, 'ghost');
    const sec2 = app.card('cal-sec', [
      el('h3', { html: '2 · Comfortable volume reference' }),
      el('p.muted', { html: 'Play the steady reference tone and adjust your <b>system volume</b> until it’s clearly audible but comfortable — like a normal conversation. Then lock it in. After this, don’t change system volume.' }),
      el('div.row.gap.center', {}, [
        volBtn,
        app.btn('Lock in as my reference', () => {
          if (volTone) { volTone.stop(); volTone = null; volBtn.textContent = '▶︎ Play 1 kHz reference'; }
          Audio.saveCalibration(Object.assign({}, Audio.calibration, { method: 'volume', base1k: Audio.defaultCalibration().base1k }));
          refreshStatus(); app.renderHeader('Setup & calibration');
          U.toast('Volume reference locked in', 'ok');
        }, 'primary')
      ])
    ]);

    /* --- 3. sound-level-meter calibration (best) --- */
    let slmTone = null;
    const refHLInput = el('input.num', { type: 'number', value: cal.slmRefHL || 70, min: 40, max: 90, step: 5 });
    const measuredInput = el('input.num', { type: 'number', value: cal.slmDb || '', min: 30, max: 110, step: 1, placeholder: 'dB SPL' });
    const slmBtn = app.audioButton('▶︎ Play calibration tone', () => {
      if (slmTone) { slmTone.stop(); slmTone = null; slmBtn.textContent = '▶︎ Play calibration tone'; return; }
      slmTone = Audio.playTone({ freq: 1000, dbHL: Number(refHLInput.value) || 70, ear: 'both', steady: true });
      slmBtn.textContent = '⏹ Stop';
    }, 'ghost');
    const sec3 = app.card('cal-sec', [
      el('h3', { html: '3 · Sound-level-meter calibration <span class="best">best</span>' }),
      el('p.muted', { html: 'For the closest match to clinical dB: install a free <b>sound level meter</b> app on your phone (e.g. “Sound Meter”, NIOSH SLM). Hold the phone mic right against one earcup, play the tone, and type the dB it reads.' }),
      el('div.cal-grid', {}, [
        el('label', {}, [el('span', { text: 'Play at (dB HL)' }), refHLInput]),
        el('div.cal-play', {}, [slmBtn]),
        el('label', {}, [el('span', { text: 'Meter reads (dB SPL)' }), measuredInput])
      ]),
      el('div.row.gap', {}, [
        app.btn('Apply meter calibration', () => {
          const measured = Number(measuredInput.value), refHL = Number(refHLInput.value) || 70;
          if (!measured || measured < 20) { U.toast('Enter the dB SPL your meter showed', 'warn'); return; }
          if (slmTone) { slmTone.stop(); slmTone = null; slmBtn.textContent = '▶︎ Play calibration tone'; }
          const base1k = Audio.base1kFromSLM(measured, refHL);
          Audio.saveCalibration({ method: 'slm', base1k, slmDb: measured, slmRefHL: refHL });
          refreshStatus(); app.renderHeader('Setup & calibration');
          U.toast('Meter calibration applied 🎯', 'ok');
        }, 'primary')
      ]),
      el('p.tiny.muted', { html: 'How it works: 0 dB HL at 1 kHz ≈ ' + DATA.RETSPL_1K_ABS + ' dB SPL on a standard earphone. We compare what your meter reads to what we expected and shift the whole scale to match.' })
    ]);

    /* --- 4. range preview + reset --- */
    const rangeInfo = el('div.range-info');
    function refreshRange() {
      U.clear(rangeInfo);
      const rows = [1000, 500, 4000, 8000].map(f => {
        const max = Audio.maxLevelFor(f);
        return el('div.range-row', {}, [el('span', { text: DATA.freqLabel(f) }), el('b', { text: '0 to ' + max + ' dB HL' })]);
      });
      rangeInfo.appendChild(el('div', {}, rows));
    }
    refreshRange();
    const sec4 = app.card('cal-sec', [
      el('h3', { html: '4 · Usable range &amp; reset' }),
      el('p.muted', { text: 'With your current calibration these are the levels we can produce cleanly. If you need louder levels for a severe-loss region, raise system volume and re-run the meter calibration.' }),
      rangeInfo,
      el('div.row.gap', {}, [
        app.btn('Reset to default', () => { Audio.resetCalibration(); refreshStatus(); refreshRange(); app.renderHeader('Setup'); U.toast('Calibration reset'); }, 'ghost danger'),
        app.btn('Done →', () => app.go('home'), 'primary')
      ])
    ]);

    const body = [
      app.calibrationNotice(),
      status,
      el('div.cal-cols', {}, [el('div', {}, [sec1, sec2]), el('div', {}, [sec3, sec4])]),
      el('div.about-cal', {}, [
        el('h4', { text: 'Why calibration is hard at home' }),
        el('p', { text: 'A clinical audiometer is calibrated so that "0 dB HL" is the average threshold of normal-hearing young adults, at every frequency, through a specific earphone. Your browser only controls a digital signal; the real loudness depends on your headphones, sound card, and volume knob — none of which it can measure. We apply per-frequency corrections so equal dB-HL values sit near the normal threshold curve, and the meter step anchors the absolute level. It gets you usefully close, but treat the numbers as a careful estimate.' })
      ])
    ];

    return {
      title: 'Setup & calibration',
      node: app.page('Setup &amp; calibration', 'Get your headphones and levels ready for the most meaningful results.', body),
      onLeave: () => { if (volTone) volTone.stop(); if (slmTone) slmTone.stop(); if (lrTone) lrTone.stop(); }
    };
  });

  /* ====================================================================== *
   *  QUIET-ROOM CHECK (microphone ambient noise)
   * ====================================================================== */
  app.register('quiet', function () {
    let stream = null, ctx = null, raf = null, analyser = null, data = null;
    const meterFill = el('div.meter-fill');
    const meterVal = el('div.meter-val', { text: '—' });
    const verdict = el('div.quiet-verdict', { text: 'Tap “Start” to measure the background noise in your room.' });
    let peak = 0, samples = [];

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      } catch (e) { verdict.textContent = 'Microphone access was blocked. Allow it to measure room noise.'; return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      const src = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
      data = new Float32Array(analyser.fftSize);
      src.connect(analyser);
      samples = []; peak = 0;
      loop();
    }
    function loop() {
      analyser.getFloatTimeDomainData(data);
      let sum = 0; for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length);
      // Map RMS to an approximate dB-ish display (uncalibrated mic → rough).
      const db = Math.max(0, Math.min(100, 20 * Math.log10(rms + 1e-7) + 94));
      samples.push(db); if (samples.length > 30) samples.shift();
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      peak = Math.max(peak, db);
      meterFill.style.width = Math.min(100, avg) + '%';
      meterFill.className = 'meter-fill ' + (avg < 40 ? 'good' : avg < 55 ? 'ok' : 'bad');
      meterVal.textContent = Math.round(avg) + ' (rough dB)';
      if (avg < 38) verdict.textContent = '✅ Nice and quiet — good for testing soft sounds.';
      else if (avg < 52) verdict.textContent = '⚠️ A bit of background noise — fine for most tests, but very soft tones may be masked.';
      else verdict.textContent = '🔊 Quite noisy — find a quieter spot, or your thresholds will look worse than they are.';
      raf = requestAnimationFrame(loop);
    }
    function stop() {
      if (raf) cancelAnimationFrame(raf);
      if (stream) stream.getTracks().forEach(t => t.stop());
      if (ctx) ctx.close();
      raf = stream = ctx = null;
    }

    const body = [
      el('p.lead', { text: 'Clinical hearing tests happen in a sound booth. At home, background noise hides the softest tones and makes your hearing look worse than it is. This uses your microphone to estimate how quiet your room is (the mic isn’t calibrated, so treat it as a rough guide).' }),
      app.card('', [
        el('div.meter-wrap', {}, [el('div.meter-track', {}, [meterFill]), meterVal]),
        verdict,
        el('div.row.gap', {}, [
          app.btn('Start measuring', start, 'primary'),
          app.btn('Stop', stop, 'ghost')
        ])
      ]),
      el('div.notice', {}, [iconInfo(), el('span', { text: 'A quiet bedroom at night is ideal. Turn off fans, AC, TVs and notifications. Microphone audio never leaves your device.' })])
    ];
    return { title: 'Quiet-room check', node: app.page('Quiet-room check', 'How quiet is your testing environment?', body), onLeave: stop };
  });

  /* ====================================================================== *
   *  LEARN
   * ====================================================================== */
  app.register('learn', function () {
    const topics = [
      { q: 'What is an audiogram?', a: 'A graph of the softest sounds you can hear. Frequency (pitch) runs left-to-right from low to high; loudness (dB HL) runs top-to-bottom. Crucially it’s upside-down: the top is very soft (0 dB HL) and the bottom is very loud. So <b>higher on the chart = better hearing</b>. Right-ear thresholds are drawn as red circles (O), left-ear as blue crosses (X).' },
      { q: 'What do the dB HL numbers mean?', a: '"dB HL" (Hearing Level) is referenced to normal hearing: 0 dB HL is the average softest level a healthy young adult can just detect at that pitch. Normal hearing is roughly −10 to 25 dB HL. Bigger numbers mean a sound has to be louder before you hear it — i.e. more hearing loss.' },
      { q: 'How do audiologists find a threshold?', a: 'With the Hughson–Westlake "down 10, up 5" method: present a tone, and each time you respond drop it 10 dB; each time you miss, raise it 5 dB. The threshold is the softest level you detect on at least half of the ascending presentations. The automatic mode here uses the same logic.' },
      { q: 'Why play noise in the other ear (masking)?', a: 'A loud tone meant for your weaker ear can cross the head and be heard by the better ear instead. To prevent that, audiologists put masking noise in the non-test ear so it’s "busy", ensuring the response really comes from the ear being tested.' },
      { q: 'What is the speech banana?', a: 'When you plot the pitch and loudness of speech sounds on an audiogram, they cluster in a banana-shaped region. Vowels are low-pitched and louder (lower-left); consonants like s, f, th are high-pitched and soft (upper-right). If your thresholds fall below the banana, those sounds are inaudible — which is why high-frequency loss makes speech sound mumbled even when it’s loud enough.' },
      { q: 'Air vs bone conduction?', a: 'Air conduction (what we test here, through headphones) measures the whole hearing pathway. Bone conduction uses a vibrator on the skull to bypass the outer/middle ear and test the inner ear directly. A gap between them points to a conductive (mechanical) problem. Bone conduction needs special hardware, so it can’t be done at home.' },
      { q: 'What this test can and cannot do', a: 'It can reveal the <i>shape</i> of your hearing, big differences between ears, and likely high-frequency loss — and teach you how the real tests work. It cannot give a calibrated medical diagnosis: consumer headphones and an uncalibrated room make the absolute dB values approximate, and it can’t measure eardrum function (tympanometry), otoacoustic emissions, or bone conduction. Always see an audiologist for real concerns, sudden changes, pain, or one-sided loss.' }
    ];
    const acc = el('div.accordion', {}, topics.map((t, i) =>
      el('details.acc-item' + (i === 0 ? '' : ''), { open: i === 0 ? '' : null }, [
        el('summary', { html: t.q }),
        el('div.acc-body', { html: t.a })
      ])
    ));
    return { title: 'Learn', node: app.page('Learn', 'How hearing tests work, and how to read your results.', [acc]) };
  });

  /* ---- tiny inline icons ------------------------------------------------- */
  function svg(path, vb) { const s = `<svg viewBox="${vb || '0 0 24 24'}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`; const d = el('span.ic', { html: s }); return d; }
  function iconHome() { return svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'); }
  function iconGear() { return svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 0 1-4 0v-.1A1.6 1.6 0 0 0 7 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3 14a2 2 0 0 1 0-4h.1A1.6 1.6 0 0 0 4.6 7a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 10 3.6 2 2 0 0 1 14 3v.1A1.6 1.6 0 0 0 17 4.6a1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.6 1.6 0 0 0 20.4 10H21a2 2 0 0 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>'); }
  function iconBook() { return svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>'); }
  function iconWave() { return svg('<path d="M2 12h2l2-7 4 18 4-14 2 7h6"/>'); }
  function iconInfo() { return svg('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>'); }
  app.icons = { home: iconHome, gear: iconGear, book: iconBook, wave: iconWave, info: iconInfo };

  function heroAudiogramArt() {
    const wrap = el('div.hero-audiogram');
    AAH.Audiogram.render(wrap, {
      right: { 250: 10, 500: 10, 1000: 15, 2000: 20, 4000: 35, 8000: 50 },
      left:  { 250: 5, 500: 10, 1000: 10, 2000: 15, 4000: 30, 8000: 45 }
    }, { width: 420, height: 300, showShade: true, showBanana: true });
    return wrap;
  }

  /* ---- boot -------------------------------------------------------------- */
  app.init = function () {
    this.root = document.getElementById('app');
    this.headerEl = document.getElementById('app-header');
    this.main = document.getElementById('app-main');
    Audio.loadCalibration();

    window.addEventListener('hashchange', () => {
      const name = location.hash.replace('#', '') || 'home';
      if (name !== this.current && this.screens[name]) this.go(name);
    });

    const start = location.hash.replace('#', '');
    if (!this.maybeOnboard()) {
      this.go(start && this.screens[start] ? start : 'home');
    }
  };

  AAH.app = app;
})(window.AAH);
