/* ============================================================================
 * Audiology at Home — audiogram.js
 * Renders a clinical-style audiogram (SVG) and produces a plain-language
 * interpretation: degree, configuration, symmetry, speech-understanding
 * estimate, and an overall rating.
 * ==========================================================================*/
window.AAH = window.AAH || {};

(function (AAH) {
  'use strict';

  const DATA = AAH.DATA;
  const Audiogram = {};

  // dB HL range shown on the chart.
  const DB_MIN = -10, DB_MAX = 120;

  /* ---- geometry helpers -------------------------------------------------- */
  function makeScales(W, H, pad) {
    const fMin = Math.log(125), fMax = Math.log(8000);
    const x = (f) => pad.l + (Math.log(f) - fMin) / (fMax - fMin) * (W - pad.l - pad.r);
    const y = (db) => pad.t + (db - DB_MIN) / (DB_MAX - DB_MIN) * (H - pad.t - pad.b);
    return { x, y };
  }

  /* ---- main render ------------------------------------------------------- */
  /*
   * thresholds: { right: {freq:db,...}, left: {freq:db,...} }
   * opts: { showBanana, showFamiliar, showShade, width, height }
   */
  Audiogram.render = function (container, thresholds, opts) {
    opts = opts || {};
    const W = opts.width || 720, H = opts.height || 480;
    const pad = { l: 56, r: 24, t: 44, b: 52 };
    const s = makeScales(W, H, pad);
    const NS = 'http://www.w3.org/2000/svg';
    const freqs = DATA.AUDIOGRAM_FREQS_FINE;

    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'audiogram-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Audiogram chart');

    const add = (tag, attrs, parent) => {
      const el = document.createElementNS(NS, tag);
      for (const k in attrs) el.setAttribute(k, attrs[k]);
      (parent || svg).appendChild(el);
      return el;
    };

    // Degree-of-loss shaded bands (subtle).
    if (opts.showShade !== false) {
      const bands = [
        [-10, 15, 'rgba(54,211,153,0.08)'],
        [15, 25, 'rgba(163,230,53,0.07)'],
        [25, 40, 'rgba(251,191,36,0.07)'],
        [40, 55, 'rgba(251,146,60,0.07)'],
        [55, 70, 'rgba(248,113,113,0.07)'],
        [70, 90, 'rgba(239,68,68,0.08)'],
        [90, 120, 'rgba(185,28,28,0.10)']
      ];
      bands.forEach(([a, b, c]) => {
        add('rect', { x: pad.l, y: s.y(a), width: W - pad.l - pad.r, height: s.y(b) - s.y(a), fill: c });
      });
    }

    // Speech banana overlay.
    if (opts.showBanana) {
      const pts = DATA.SPEECH_BANANA_HULL.map(([f, db]) => `${s.x(f)},${s.y(db)}`).join(' ');
      add('polygon', { points: pts, fill: 'rgba(250,204,21,0.13)', stroke: 'rgba(250,204,21,0.5)', 'stroke-width': 1, 'stroke-dasharray': '4 3' });
      DATA.SPEECH_PHONEMES.forEach(ph => {
        if (ph.f > 8000) return;
        const t = add('text', { x: s.x(ph.f), y: s.y(ph.db), fill: 'rgba(250,204,21,0.85)', 'font-size': 11, 'text-anchor': 'middle', 'dominant-baseline': 'middle' });
        t.textContent = ph.p;
      });
    }

    // Familiar sounds overlay.
    if (opts.showFamiliar) {
      DATA.FAMILIAR_SOUNDS.forEach(fs => {
        if (fs.f < 125 || fs.f > 8000 || fs.db > DB_MAX) return;
        const t = add('text', { x: s.x(fs.f), y: s.y(fs.db), fill: 'rgba(148,163,184,0.9)', 'font-size': 13, 'text-anchor': 'middle', 'dominant-baseline': 'middle' });
        t.textContent = fs.label.split(' ')[0];
        const tip = document.createElementNS(NS, 'title'); tip.textContent = fs.label; t.appendChild(tip);
      });
    }

    // Grid: horizontal dB lines.
    for (let db = DB_MIN; db <= DB_MAX; db += 10) {
      const major = db % 20 === 0;
      add('line', { x1: pad.l, y1: s.y(db), x2: W - pad.r, y2: s.y(db), stroke: db === 0 ? 'rgba(148,163,184,0.55)' : 'rgba(148,163,184,0.16)', 'stroke-width': db === 0 ? 1.5 : 1 });
      if (major) {
        const t = add('text', { x: pad.l - 10, y: s.y(db) + 4, fill: 'var(--muted)', 'font-size': 11, 'text-anchor': 'end' });
        t.textContent = db;
      }
    }
    // Grid: vertical frequency lines.
    freqs.forEach(f => {
      add('line', { x1: s.x(f), y1: pad.t, x2: s.x(f), y2: H - pad.b, stroke: 'rgba(148,163,184,0.16)', 'stroke-width': 1 });
      const t = add('text', { x: s.x(f), y: pad.t - 12, fill: 'var(--muted)', 'font-size': 11, 'text-anchor': 'middle' });
      t.textContent = f >= 1000 ? (f / 1000) + 'k' : f;
    });

    // Axis titles.
    const ax = add('text', { x: (pad.l + (W - pad.r)) / 2, y: 16, fill: 'var(--text)', 'font-size': 12, 'text-anchor': 'middle', 'font-weight': 600 });
    ax.textContent = 'Frequency (Hz)';
    const ay = add('text', { x: 14, y: (pad.t + (H - pad.b)) / 2, fill: 'var(--text)', 'font-size': 12, 'text-anchor': 'middle', 'font-weight': 600, transform: `rotate(-90 14 ${(pad.t + (H - pad.b)) / 2})` });
    ay.textContent = 'Hearing level (dB HL)';

    // Plot each ear.
    ['right', 'left'].forEach(earKey => {
      const ear = DATA.EAR[earKey];
      const map = thresholds && thresholds[earKey];
      if (!map) return;
      const points = Object.keys(map).map(Number).filter(f => f >= 125 && f <= 8000).sort((a, b) => a - b);
      // Connect line.
      if (points.length > 1) {
        const d = points.map((f, i) => `${i ? 'L' : 'M'}${s.x(f)},${s.y(clampDb(map[f]))}`).join(' ');
        add('path', { d, fill: 'none', stroke: ear.color, 'stroke-width': 2, opacity: 0.9 });
      }
      // Symbols.
      points.forEach(f => {
        const db = map[f];
        const cx = s.x(f), cy = s.y(clampDb(db));
        if (db === 'NR' || db > DB_MAX) return;
        if (earKey === 'right') {
          add('circle', { cx, cy, r: 7, fill: 'none', stroke: ear.color, 'stroke-width': 2.4 });
        } else {
          add('line', { x1: cx - 6, y1: cy - 6, x2: cx + 6, y2: cy + 6, stroke: ear.color, 'stroke-width': 2.4 });
          add('line', { x1: cx - 6, y1: cy + 6, x2: cx + 6, y2: cy - 6, stroke: ear.color, 'stroke-width': 2.4 });
        }
      });
    });

    // Legend.
    const lg = add('g', {});
    const ly = H - 14;
    add('circle', { cx: pad.l + 8, cy: ly - 4, r: 6, fill: 'none', stroke: DATA.EAR.right.color, 'stroke-width': 2.2 }, lg);
    const lr = add('text', { x: pad.l + 20, y: ly, fill: 'var(--muted)', 'font-size': 11 }, lg); lr.textContent = 'Right (O)';
    const lx0 = pad.l + 92;
    add('line', { x1: lx0, y1: ly - 9, x2: lx0 + 11, y2: ly + 2, stroke: DATA.EAR.left.color, 'stroke-width': 2.2 }, lg);
    add('line', { x1: lx0, y1: ly + 2, x2: lx0 + 11, y2: ly - 9, stroke: DATA.EAR.left.color, 'stroke-width': 2.2 }, lg);
    const ll = add('text', { x: lx0 + 18, y: ly, fill: 'var(--muted)', 'font-size': 11 }, lg); ll.textContent = 'Left (X)';

    container.innerHTML = '';
    container.appendChild(svg);
    return svg;
  };

  function clampDb(db) {
    if (db === 'NR') return DB_MAX;
    return Math.max(DB_MIN, Math.min(DB_MAX, db));
  }

  /* ---- interpretation ---------------------------------------------------- */

  function avg(map, freqs) {
    const vals = freqs.map(f => map[f]).filter(v => typeof v === 'number');
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }

  // Word Recognition prediction from PTA (rough Articulation-Index-style guide).
  function speechEstimate(pta) {
    if (pta == null) return null;
    if (pta <= 25) return { score: '90–100%', text: 'Speech should be clear in quiet and most everyday settings.' };
    if (pta <= 40) return { score: '78–88%', text: 'Most speech is understood in quiet; background noise and soft voices are harder.' };
    if (pta <= 55) return { score: '60–80%', text: 'Conversation is effortful without amplification; you likely rely on lip-reading and context.' };
    if (pta <= 70) return { score: '40–65%', text: 'Only loud, clear speech is followed; much of normal conversation is missed.' };
    if (pta <= 90) return { score: '20–45%', text: 'Speech is largely inaccessible by ear alone; amplification is important.' };
    return { score: '0–25%', text: 'Speech understanding by ear is very limited without devices.' };
  }

  function configuration(map) {
    const lo = avg(map, [250, 500]), mid = avg(map, [1000, 2000]), hi = avg(map, [4000, 8000]);
    if (lo == null || hi == null) return 'incomplete';
    const slope = hi - lo;
    const has = (f) => typeof map[f] === 'number';
    // Notch detection (e.g., noise-induced 4 kHz notch).
    if (has(3000) && has(4000) && has(6000) && has(8000)) {
      const notch = Math.min(map[4000], map[6000]) - Math.min(map[2000] ?? 99, map[8000]);
      if ((map[4000] >= (map[2000] ?? 0) + 15 || map[6000] >= (map[2000] ?? 0) + 15) &&
          map[8000] < Math.max(map[4000], map[6000]) - 5) {
        return 'notched';
      }
    }
    // Cookie-bite (mid worse than edges).
    if (mid != null && lo != null && hi != null && mid > lo + 12 && mid > hi + 12) return 'cookie-bite';
    if (slope >= 20) return 'sloping (worse in the highs)';
    if (slope <= -20) return 'rising (worse in the lows)';
    return 'relatively flat';
  }

  Audiogram.interpret = function (thresholds) {
    const out = { ears: {}, summary: '', rating: null, asymmetry: null };
    let bestPTA = Infinity;

    ['right', 'left'].forEach(earKey => {
      const map = thresholds[earKey];
      if (!map || !Object.keys(map).length) { out.ears[earKey] = null; return; }
      const pta = avg(map, DATA.PTA_FREQS);
      const hf = avg(map, DATA.HFPTA_FREQS);
      const degree = pta != null ? DATA.degreeFor(pta) : null;
      const config = configuration(map);
      const speech = speechEstimate(pta);
      out.ears[earKey] = { pta, hf, degree, config, speech, map };
      if (pta != null && pta < bestPTA) bestPTA = pta;
    });

    // Asymmetry between ears.
    const r = out.ears.right, l = out.ears.left;
    if (r && l && r.pta != null && l.pta != null) {
      const diff = Math.abs(r.pta - l.pta);
      out.asymmetry = {
        diff,
        significant: diff >= 15,
        worse: r.pta > l.pta ? 'right' : 'left'
      };
    }

    // Overall rating (0–100, friendly) from the better-ear PTA + HF.
    if (bestPTA !== Infinity) {
      let score = Math.round(Math.max(0, Math.min(100, 100 - (bestPTA + 5) * 1.15)));
      out.rating = {
        score,
        grade: score >= 90 ? 'Excellent' : score >= 75 ? 'Good' : score >= 55 ? 'Fair' : score >= 35 ? 'Reduced' : 'Poor'
      };
    }
    return out;
  };

  AAH.Audiogram = Audiogram;
})(window.AAH);
