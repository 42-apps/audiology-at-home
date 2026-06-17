/* ============================================================================
 * Audiology at Home — util.js
 * Small shared helpers: DOM building, text-to-speech, localStorage sessions,
 * toasts, and formatting.
 * ==========================================================================*/
window.AAH = window.AAH || {};

(function (AAH) {
  'use strict';

  const U = {};

  /* ---- DOM building ------------------------------------------------------ */
  // el('div.card#id', {attr}, [children|string])
  // Extra whitespace-separated tokens after the first are treated as additional
  // class names, so el('button.btn.primary big') works (the 'big' is a class).
  U.el = function (sel, attrs, children) {
    const tokens = String(sel).trim().split(/\s+/);
    const main = tokens[0] || 'div';
    const extraClasses = tokens.slice(1);
    const m = main.match(/^([a-z0-9]+)?(#[\w-]+)?((?:\.[\w-]+)*)$/i);
    const tag = (m && m[1]) || 'div';
    const node = document.createElement(tag);
    if (m && m[2]) node.id = m[2].slice(1);
    const classes = (m && m[3] ? m[3].split('.').filter(Boolean) : []).concat(extraClasses);
    if (classes.length) node.className = classes.join(' ');
    if (attrs) {
      for (const k in attrs) {
        if (k === 'class') node.className += (node.className ? ' ' : '') + attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.startsWith('on') && typeof attrs[k] === 'function') node.addEventListener(k.slice(2), attrs[k]);
        else if (k === 'dataset') Object.assign(node.dataset, attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) node.setAttribute(k, attrs[k]);
      }
    }
    if (children != null) {
      const arr = Array.isArray(children) ? children : [children];
      arr.forEach(c => { if (c == null) return; node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    }
    return node;
  };

  U.clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); };

  /* ---- text-to-speech ---------------------------------------------------- */
  U.TTS = {
    available: 'speechSynthesis' in window,
    voice: null,
    pickVoice() {
      if (!this.available) return null;
      const voices = speechSynthesis.getVoices();
      if (!voices.length) return null;
      // Prefer a clear English voice.
      this.voice = voices.find(v => /en[-_]US/i.test(v.lang) && /Samantha|Google US|Microsoft|Zira|Aria/i.test(v.name))
        || voices.find(v => /^en/i.test(v.lang)) || voices[0];
      return this.voice;
    },
    speak(text, opts) {
      opts = opts || {};
      return new Promise((resolve) => {
        if (!this.available) { resolve(false); return; }
        try { speechSynthesis.cancel(); } catch (e) {}
        const u = new SpeechSynthesisUtterance(text);
        if (!this.voice) this.pickVoice();
        if (this.voice) u.voice = this.voice;
        u.rate = opts.rate ?? 0.95;
        u.pitch = opts.pitch ?? 1.0;
        u.volume = opts.volume ?? 1.0;
        u.onend = () => resolve(true);
        u.onerror = () => resolve(false);
        speechSynthesis.speak(u);
      });
    },
    cancel() { if (this.available) { try { speechSynthesis.cancel(); } catch (e) {} } }
  };
  if (U.TTS.available) {
    speechSynthesis.onvoiceschanged = () => U.TTS.pickVoice();
    U.TTS.pickVoice();
  }

  /* ---- session storage --------------------------------------------------- */
  const SES_KEY = 'aah.sessions.v1';
  U.Store = {
    all() {
      try { return JSON.parse(localStorage.getItem(SES_KEY) || '[]'); } catch (e) { return []; }
    },
    save(session) {
      const list = this.all();
      session.id = session.id || ('s' + Date.now());
      session.date = session.date || new Date().toISOString();
      const i = list.findIndex(s => s.id === session.id);
      if (i >= 0) list[i] = session; else list.unshift(session);
      try { localStorage.setItem(SES_KEY, JSON.stringify(list.slice(0, 50))); } catch (e) {}
      return session;
    },
    remove(id) {
      const list = this.all().filter(s => s.id !== id);
      try { localStorage.setItem(SES_KEY, JSON.stringify(list)); } catch (e) {}
    },
    latest() { return this.all()[0] || null; }
  };

  /* ---- formatting -------------------------------------------------------- */
  U.fmtDate = (iso) => {
    try { return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
    catch (e) { return iso; }
  };

  U.sleep = (ms) => new Promise(r => setTimeout(r, ms));
  U.rand = (n) => Math.floor(Math.random() * n);
  U.shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = U.rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /* ---- toast ------------------------------------------------------------- */
  U.toast = function (msg, kind) {
    let host = document.getElementById('toast-host');
    if (!host) { host = U.el('div#toast-host'); document.body.appendChild(host); }
    const t = U.el('div.toast' + (kind ? '.' + kind : ''), { text: msg });
    host.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3200);
  };

  AAH.U = U;
})(window.AAH);
