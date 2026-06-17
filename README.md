# 👂 Audiology at Home

A detailed, **educational** hearing-test suite that runs entirely in your browser and mirrors the tests an audiologist performs — so you can explore how your own hearing works and learn to read an audiogram.

> ⚠️ **For learning and self-exploration, not diagnosis.** A web browser with consumer headphones cannot match a calibrated clinical audiometer in a sound booth. See a licensed audiologist for any real concern.

## What's inside

| Mode | What it does |
|------|--------------|
| **Full Hearing Test** | Guided pure-tone audiometry across standard frequencies in both ears, using an automatic *modified Hughson–Westlake* threshold search (down-10 / up-5) with silent catch trials. |
| **Custom Frequency Test** | Pick any frequency (125 Hz – 20 kHz) and ear, sweep the level yourself, and log thresholds manually. |
| **Speech Tests** | Speech Reception Threshold (spondees), Word Recognition Score (monosyllables), adaptive **Digits-in-Noise**, and a **Sentence-in-Noise** task. |
| **Masking Test** | The clinical dichotic setup: narrow-band noise in the non-test ear while you listen for a tone in the test ear, with the plateau method explained. |
| **My Audiogram & Results** | A proper clinical-style audiogram (red ◯ right, blue ✕ left) with degree bands, the speech banana, familiar-sound landmarks, a plain-language interpretation, a hearing rating, history, and export to PDF/PNG/JSON. |
| **Tinnitus Matching** | Pitch and loudness matching plus a residual-inhibition masker. |
| **Explore & Extras** | Hearing-range / "hearing age" sweep, gap-detection (temporal resolution), pitch discrimination, loudness comfort & discomfort, and a stereo / binaural-beat check. |
| **Quiet-room check** | Uses your microphone to estimate background noise so you know your environment is quiet enough. |
| **Learn** | How the tests work, how to read an audiogram, the speech banana, and the limits of an at-home test. |

## Calibration

Browsers only control a digital signal, not the true loudness reaching your ears, so levels start out **relative**. Three calibration tiers are offered in **Setup**:

1. **Default** — per-frequency RETSPL-style corrections (referenced to a supra-aural earphone) so equal dB-HL values sit near the normal threshold curve. Levels are relative.
2. **Volume reference** — play a 1 kHz tone and set a comfortable system volume as your anchor.
3. **Sound-level-meter** *(best)* — measure the reference tone with a free phone SPL-meter app and enter the dB; the whole scale is then anchored to true dB SPL → dB HL.

## Running it

It's a static site — no build step.

```bash
cd audiology-at-home
python3 -m http.server 8123
# then open http://localhost:8123
```

Or just open `index.html` in a modern browser. **Use wired stereo headphones in a quiet room** for meaningful results.

## Tech

Vanilla JavaScript + the Web Audio API (calibrated tone generation, per-ear channel routing, narrow-band and speech-shaped noise) and the Web Speech API (speech material). No dependencies, no tracking — everything stays on your device in `localStorage`.

```
index.html
css/styles.css
js/
  data.js        reference tables, word lists, classifications
  util.js        DOM, text-to-speech, storage, toasts
  audio.js       Web Audio engine + the dB-HL level / calibration model
  audiogram.js   audiogram rendering + interpretation
  app.js         shell: routing, home, onboarding, setup, quiet-room, learn
  tests.js       pure-tone (auto + custom) and masking
  speech.js      SRT, WRS, digits-in-noise, sentence-in-noise
  results.js     audiogram viewer, ratings, history, export
  extras.js      tinnitus matching + explore experiments
```

## License

MIT — see the educational disclaimer above; do not represent results as medical advice.
