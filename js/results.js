/* ============================================================================
 * Audiology at Home — results.js
 * The audiogram viewer + plain-language interpretation, hearing rating,
 * session history with comparison, and export (print / JSON / PNG).
 * ==========================================================================*/
window.AAH = window.AAH || {};

(function (AAH) {
  'use strict';

  const U = AAH.U, el = U.el, DATA = AAH.DATA, app = AAH.app, AG = AAH.Audiogram;

  app.register('results', function (params) {
    const sessions = U.Store.all().filter(s => s.type === 'puretone' && s.thresholds);
    let session = params.sessionId ? sessions.find(s => s.id === params.sessionId) : sessions[0];

    if (!session) {
      return { title: 'My results', node: app.page('My audiogram & results', 'See and understand your hearing.', [
        app.card('empty-card', [
          el('div.empty-emoji', { text: '📈' }),
          el('h3', { text: 'No pure-tone results yet' }),
          el('p.muted', { text: 'Run the full hearing test or log thresholds in the custom test, and your audiogram will appear here with a full explanation.' }),
          el('div.row.gap.center', {}, [
            app.btn('Start full test', () => app.go('fulltest'), 'primary'),
            app.btn('Custom frequency test', () => app.go('custom'), 'ghost')
          ])
        ])
      ]) };
    }

    const opts = { showShade: true, showBanana: false, showFamiliar: false };
    const chartWrap = el('div.audiogram-host');
    function draw() { AG.render(chartWrap, session.thresholds, Object.assign({ width: 720, height: 480 }, opts)); }
    draw();

    const interp = AG.interpret(session.thresholds);

    /* ---- toggles ---- */
    const toggles = el('div.ag-toggles', {}, [
      toggleChip('Degree bands', true, v => { opts.showShade = v; draw(); }),
      toggleChip('Speech banana', false, v => { opts.showBanana = v; draw(); }),
      toggleChip('Familiar sounds', false, v => { opts.showFamiliar = v; draw(); })
    ]);

    /* ---- rating gauge ---- */
    const rating = interp.rating;
    const gauge = rating ? el('div.rating', {}, [
      ratingGauge(rating.score),
      el('div.rating-text', {}, [
        el('div.rating-grade', { text: rating.grade }),
        el('div.rating-cap', { text: 'overall hearing rating (better ear)' })
      ])
    ]) : null;

    /* ---- per-ear cards ---- */
    function earCard(earKey) {
      const e = interp.ears[earKey];
      const ear = DATA.EAR[earKey];
      if (!e) return el('div.ear-card.empty', {}, [el('h4', { text: ear.label + ' ear' }), el('p.muted', { text: 'Not tested.' })]);
      return el('div.ear-card', { style: `--ear:${ear.color}` }, [
        el('div.ear-head', {}, [el('span.ear-dot'), el('h4', { text: ear.label + ' ear' })]),
        el('div.ear-degree', { style: `color:${e.degree.color}` }, [el('b', { text: e.degree.label }), el('span', { text: ' hearing' })]),
        el('div.ear-stats', {}, [
          stat('PTA (0.5–2 kHz)', e.pta != null ? Math.round(e.pta) + ' dB HL' : '—'),
          stat('High freq (4–8 kHz)', e.hf != null ? Math.round(e.hf) + ' dB HL' : '—'),
          stat('Shape', e.config)
        ]),
        el('p.ear-blurb', { text: e.degree.blurb }),
        e.speech ? el('div.speech-est', {}, [
          el('div.se-head', { text: 'Likely speech understanding' }),
          el('div.se-score', { text: e.speech.score }),
          el('p', { text: e.speech.text })
        ]) : null
      ]);
    }

    /* ---- narrative summary ---- */
    const summaryBits = [];
    if (interp.asymmetry && interp.asymmetry.significant) {
      summaryBits.push(`Your ears differ by about ${Math.round(interp.asymmetry.diff)} dB, with the ${interp.asymmetry.worse} ear weaker. A real difference between ears always deserves a professional check.`);
    } else if (interp.ears.right && interp.ears.left) {
      summaryBits.push('Your two ears are reasonably symmetric.');
    }
    const worstConfig = (interp.ears.right && interp.ears.right.config) || (interp.ears.left && interp.ears.left.config);
    if (worstConfig && /sloping/.test(worstConfig)) summaryBits.push('The high-frequency slope is the classic pattern of age- or noise-related change, and is what makes consonants like s, f and th hard to catch.');
    if (worstConfig && /notched/.test(worstConfig)) summaryBits.push('A notch around 4 kHz is the signature of noise exposure — concerts, power tools, firearms or loud workplaces.');

    /* ---- history ---- */
    const history = el('div.history', {}, sessions.slice(0, 8).map(s => {
      const it = AG.interpret(s.thresholds);
      return el('button.hist-row' + (s.id === session.id ? '.active' : ''), { onclick: () => app.go('results', { sessionId: s.id }) }, [
        el('span.hist-date', { text: U.fmtDate(s.date) }),
        el('span.hist-score', { text: it.rating ? it.rating.score + '/100' : '—' }),
        el('span.hist-deg', { text: bestDegree(it) })
      ]);
    }));

    /* ---- export ---- */
    const exportRow = el('div.row.gap', {}, [
      app.btn('🖨 Print / PDF', () => window.print(), 'ghost'),
      app.btn('⬇︎ Download data (JSON)', () => downloadJSON(session), 'ghost'),
      app.btn('🖼 Save audiogram (PNG)', () => downloadPNG(chartWrap.querySelector('svg'), session), 'ghost'),
      app.btn('🗑 Delete this result', () => { U.Store.remove(session.id); U.toast('Deleted'); app.go('results'); }, 'ghost danger')
    ]);

    const body = [
      el('div.results-top', {}, [
        el('div.results-meta', {}, [
          el('span.rm-date', { text: U.fmtDate(session.date) }),
          session.meta && session.meta.calibration ? el('span.rm-cal', { text: 'calibration: ' + session.meta.calibration }) : null,
          session.meta && session.meta.mode === 'custom' ? el('span.rm-cal', { text: 'manual entry' }) : null
        ]),
        gauge
      ]),
      app.card('audiogram-card', [chartWrap, toggles]),
      el('div.ear-cards', {}, [earCard('right'), earCard('left')]),
      summaryBits.length ? app.card('summary-card', [el('h4', { text: 'In plain language' }), ...summaryBits.map(t => el('p', { text: t }))]) : null,
      app.card('recs-card', [
        el('h4', { text: 'What next?' }),
        el('ul', {}, [
          el('li', { html: interp.rating && interp.rating.score >= 80 ? 'Your screen looks good. Re-test every year or two, and protect your ears around loud sound.' : 'These at-home results suggest it’s worth booking a proper hearing evaluation to confirm with calibrated equipment.' }),
          el('li', { html: 'See an audiologist promptly for: sudden or one-sided loss, ringing with dizziness, ear pain or drainage, or a big change since last time.' }),
          el('li', { html: 'Re-run this test in the same quiet conditions to track changes over time — consistency matters more than the absolute numbers.' })
        ])
      ]),
      el('div.results-cols', {}, [
        app.card('history-card', [el('h4', { text: 'History' }), history.children.length ? history : el('p.muted', { text: 'Only this session so far.' })]),
        app.card('', [el('h4', { text: 'Export & share' }), el('p.tiny.muted', { text: 'Everything stays on your device. Export to keep a copy or show a professional.' }), exportRow])
      ]),
      el('div.disclaimer-banner', {}, [el('strong', { text: 'Reminder: ' }), el('span', { text: 'this is an educational estimate, not a diagnosis. Calibrated clinical testing in a sound booth is the only way to be sure.' })])
    ];

    return { title: 'My results', node: app.page('My audiogram & results', null, body) };
  });

  /* ---- small components -------------------------------------------------- */
  function stat(label, val) { return el('div.stat', {}, [el('div.stat-val', { text: val }), el('div.stat-label', { text: label })]); }
  function bestDegree(it) {
    const d = [it.ears.right, it.ears.left].filter(Boolean).map(e => e.degree).sort((a, b) => a.max - b.max)[0];
    return d ? d.label : '—';
  }
  function toggleChip(label, on, cb) {
    const c = el('button.toggle-chip' + (on ? '.on' : ''), { onclick: () => { const v = !c.classList.contains('on'); c.classList.toggle('on', v); cb(v); } }, label);
    return c;
  }
  function ratingGauge(score) {
    const NS = 'http://www.w3.org/2000/svg';
    const size = 92, r = 38, cx = size / 2, cy = size / 2, C = 2 * Math.PI * r;
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${size} ${size}`); svg.setAttribute('class', 'gauge');
    const bg = document.createElementNS(NS, 'circle'); [['cx', cx], ['cy', cy], ['r', r], ['fill', 'none'], ['stroke', 'rgba(148,163,184,0.2)'], ['stroke-width', 8]].forEach(([k, v]) => bg.setAttribute(k, v)); svg.appendChild(bg);
    const fg = document.createElementNS(NS, 'circle');
    const col = score >= 75 ? '#36d399' : score >= 55 ? '#fbbf24' : score >= 35 ? '#fb923c' : '#ef4444';
    [['cx', cx], ['cy', cy], ['r', r], ['fill', 'none'], ['stroke', col], ['stroke-width', 8], ['stroke-linecap', 'round'], ['stroke-dasharray', C], ['stroke-dashoffset', C * (1 - score / 100)], ['transform', `rotate(-90 ${cx} ${cy})`]].forEach(([k, v]) => fg.setAttribute(k, v)); svg.appendChild(fg);
    const t = document.createElementNS(NS, 'text'); t.setAttribute('x', cx); t.setAttribute('y', cy + 6); t.setAttribute('text-anchor', 'middle'); t.setAttribute('class', 'gauge-num'); t.textContent = score; svg.appendChild(t);
    return svg;
  }

  /* ---- export helpers ---------------------------------------------------- */
  function downloadJSON(session) {
    const data = JSON.stringify(session, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'audiogram-' + session.id + '.json' });
    document.body.appendChild(a); a.click(); a.remove();
  }
  function downloadPNG(svg, session) {
    if (!svg) return;
    const clone = svg.cloneNode(true);
    // inline a dark background + colors for a self-contained image
    clone.setAttribute('style', 'background:#0b1220');
    const xml = new XMLSerializer().serializeToString(clone);
    const img = new Image();
    const url = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(xml)));
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = 1440; c.height = 960;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#0b1220'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => { const a = el('a', { href: URL.createObjectURL(b), download: 'audiogram-' + session.id + '.png' }); document.body.appendChild(a); a.click(); a.remove(); });
    };
    img.src = url;
  }

})(window.AAH);
