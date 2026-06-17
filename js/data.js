/* ============================================================================
 * Audiology at Home — data.js
 * Reference tables, audiometric constants, word lists, and lookup data.
 *
 * Everything is attached to the global window.AAH namespace so the plain
 * (non-module) scripts can share state and work directly from file://.
 * ==========================================================================*/
window.AAH = window.AAH || {};

(function (AAH) {
  'use strict';

  const DATA = {};

  /* --------------------------------------------------------------------------
   * Standard audiometric test frequencies (Hz).
   * The "full" set matches a clinical pure-tone audiogram. The octave set is
   * used for the quick screen.
   * ------------------------------------------------------------------------*/
  DATA.FREQS_FULL = [125, 250, 500, 750, 1000, 1500, 2000, 3000, 4000, 6000, 8000];
  DATA.FREQS_OCTAVE = [500, 1000, 2000, 4000, 8000];
  DATA.FREQS_STANDARD = [250, 500, 1000, 2000, 4000, 8000];

  // Extended high-frequency set, used for the "hearing age" / frequency-range test.
  DATA.FREQS_EHF = [9000, 10000, 11200, 12500, 14000, 16000, 17000, 18000, 19000, 20000];

  // Full audiogram x-axis ticks (log spaced).
  DATA.AUDIOGRAM_FREQS = [125, 250, 500, 1000, 2000, 4000, 8000];
  DATA.AUDIOGRAM_FREQS_FINE = [125, 250, 500, 750, 1000, 1500, 2000, 3000, 4000, 6000, 8000];

  /* --------------------------------------------------------------------------
   * RETSPL-style per-frequency correction (dB), expressed RELATIVE to 1000 Hz.
   *
   * 0 dB HL is NOT the same sound-pressure level at every frequency — it tracks
   * the average normal threshold of hearing, which is the inverse of the ear's
   * sensitivity. To present tones in "dB HL", we add this correction so that an
   * equal dB HL value at each frequency lands near the normal threshold.
   *
   * Values approximate the RETSPL for a supra-aural earphone (TDH-39, IEC 318
   * 6 cc coupler, ANSI S3.6 / ISO 389-1), re-referenced so 1000 Hz = 0.
   * Consumer headphones differ, so this is a best-effort educational default;
   * the optional sound-level-meter calibration anchors the absolute level.
   * ------------------------------------------------------------------------*/
  DATA.RETSPL_REL_1K = {
    125: 38.0, 250: 18.5, 500: 4.5, 750: 0.5, 1000: 0.0, 1500: -0.5,
    2000: 2.0, 3000: 3.0, 4000: 2.5, 6000: 8.5, 8000: 6.0,
    // Extended high frequency (rough, rising steeply — informational only):
    9000: 12, 10000: 16, 11200: 22, 12500: 28, 14000: 36,
    16000: 45, 17000: 52, 18000: 60, 19000: 68, 20000: 78
  };

  // Absolute reference SPL at 1 kHz for 0 dB HL on the modeled earphone (dB SPL).
  // Used only to translate a sound-level-meter reading into the dB-HL scale.
  DATA.RETSPL_1K_ABS = 7.0;

  /* --------------------------------------------------------------------------
   * Degree-of-hearing-loss classification (dB HL), WHO / clinical convention.
   * ------------------------------------------------------------------------*/
  DATA.DEGREES = [
    { max: 15, key: 'normal', label: 'Normal', color: '#36d399',
      blurb: 'Hearing thresholds are within the normal range.' },
    { max: 25, key: 'slight', label: 'Slight', color: '#a3e635',
      blurb: 'A slight reduction — usually only soft speech in quiet is occasionally missed.' },
    { max: 40, key: 'mild', label: 'Mild', color: '#fbbf24',
      blurb: 'Soft speech and conversation in noise become difficult.' },
    { max: 55, key: 'moderate', label: 'Moderate', color: '#fb923c',
      blurb: 'Normal conversational speech is hard to follow without help.' },
    { max: 70, key: 'modsevere', label: 'Moderately severe', color: '#f87171',
      blurb: 'Loud speech is needed; conversation is very difficult unaided.' },
    { max: 90, key: 'severe', label: 'Severe', color: '#ef4444',
      blurb: 'Even loud speech is hard to hear; amplification is important.' },
    { max: Infinity, key: 'profound', label: 'Profound', color: '#b91c1c',
      blurb: 'Most sounds are inaudible without significant amplification or other devices.' }
  ];

  DATA.degreeFor = function (dbhl) {
    for (const d of DATA.DEGREES) { if (dbhl <= d.max) return d; }
    return DATA.DEGREES[DATA.DEGREES.length - 1];
  };

  /* --------------------------------------------------------------------------
   * Spondee words (equal-stress two-syllable words) — used for the Speech
   * Reception Threshold (SRT). Classic CID W-1 style list.
   * ------------------------------------------------------------------------*/
  DATA.SPONDEES = [
    'baseball', 'hotdog', 'cowboy', 'airplane', 'pancake', 'toothbrush',
    'sidewalk', 'railroad', 'playground', 'ice cream', 'mushroom', 'doormat',
    'northwest', 'padlock', 'woodwork', 'grandson', 'drawbridge', 'eardrum',
    'headlight', 'horseshoe', 'inkwell', 'mousetrap', 'oatmeal', 'workshop',
    'armchair', 'birthday', 'daybreak', 'duckpond', 'greyhound', 'hardware',
    'hothouse', 'stairway', 'sunset', 'whitewash', 'doorbell', 'farewell'
  ];

  /* --------------------------------------------------------------------------
   * Monosyllabic phonetically-balanced words for Word Recognition Score (WRS).
   * Drawn from NU-6 / CID W-22 style consonant-vowel-consonant words.
   * ------------------------------------------------------------------------*/
  DATA.MONOSYLLABLES = [
    'bean', 'dish', 'rage', 'jail', 'haze', 'rat', 'shout', 'come', 'tip', 'goose',
    'turf', 'church', 'pick', 'date', 'goal', 'rush', 'gaze', 'chew', 'rain', 'pool',
    'wheat', 'wire', 'numb', 'thumb', 'fall', 'pad', 'food', 'beg', 'witch', 'rib',
    'mode', 'gun', 'shall', 'walk', 'pain', 'tape', 'soap', 'mood', 'mouse', 'lid',
    'judge', 'hash', 'door', 'red', 'loaf', 'jar', 'tan', 'bath', 'when', 'tool',
    'keen', 'puff', 'ditch', 'late', 'cab', 'shirt', 'half', 'gate', 'name', 'phone'
  ];

  /* --------------------------------------------------------------------------
   * Digits for the Digits-in-Noise (DIN) screen — a well-validated, language-
   * robust speech-in-noise self-test. Presented as triplets.
   * ------------------------------------------------------------------------*/
  DATA.DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  DATA.DIGIT_WORDS = {
    '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four',
    '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine'
  };

  /* --------------------------------------------------------------------------
   * Everyday sentences with scored keywords (UPPERCASE) for a QuickSIN-style
   * speech-in-noise task. Not the copyrighted QuickSIN material — original
   * sentences built for this app, 5 keywords each.
   * ------------------------------------------------------------------------*/
  DATA.SIN_SENTENCES = [
    { text: 'The RED TRUCK carried HEAVY BOXES', keywords: ['red', 'truck', 'heavy', 'boxes'] },
    { text: 'A SMALL DOG chased the GREEN BALL', keywords: ['small', 'dog', 'chased', 'green', 'ball'] },
    { text: 'She BAKED FRESH BREAD this MORNING', keywords: ['baked', 'fresh', 'bread', 'morning'] },
    { text: 'The OLD CLOCK struck TWELVE times', keywords: ['old', 'clock', 'struck', 'twelve'] },
    { text: 'My BROTHER found a GOLD COIN', keywords: ['brother', 'found', 'gold', 'coin'] },
    { text: 'The WARM SUN melted the WHITE SNOW', keywords: ['warm', 'sun', 'melted', 'white', 'snow'] },
    { text: 'A BLUE BIRD sang a SWEET SONG', keywords: ['blue', 'bird', 'sang', 'sweet', 'song'] },
    { text: 'He PARKED the FAST CAR near the SHOP', keywords: ['parked', 'fast', 'car', 'shop'] },
    { text: 'The TALL TREE dropped its LAST LEAF', keywords: ['tall', 'tree', 'dropped', 'last', 'leaf'] },
    { text: 'We WALKED along the SANDY BEACH', keywords: ['walked', 'sandy', 'beach'] }
  ];

  /* --------------------------------------------------------------------------
   * Familiar-sound landmarks for the "audiogram of familiar sounds" overlay.
   * Approximate dominant frequency (Hz) and loudness (dB HL) positions.
   * ------------------------------------------------------------------------*/
  DATA.FAMILIAR_SOUNDS = [
    { label: '🍃 Leaves rustling', f: 250, db: 12 },
    { label: '🤫 Whisper', f: 1500, db: 22 },
    { label: '🐦 Bird chirp', f: 5000, db: 22 },
    { label: '💧 Dripping tap', f: 4000, db: 30 },
    { label: '🗣️ Conversation', f: 1000, db: 45 },
    { label: '🐕 Dog bark', f: 600, db: 55 },
    { label: '📞 Phone ring', f: 1200, db: 55 },
    { label: '🎹 Piano', f: 500, db: 60 },
    { label: '🚿 Vacuum', f: 350, db: 70 },
    { label: '🚜 Lawnmower', f: 250, db: 85 },
    { label: '🏍️ Motorcycle', f: 200, db: 95 },
    { label: '✈️ Jet engine', f: 300, db: 110 }
  ];

  /* --------------------------------------------------------------------------
   * "Speech banana" — the region on the audiogram where conversational speech
   * phonemes live. A list of phoneme markers (Hz, dB HL) plus a polygon hull.
   * ------------------------------------------------------------------------*/
  DATA.SPEECH_PHONEMES = [
    { p: 'm', f: 250, db: 30 }, { p: 'd', f: 350, db: 30 }, { p: 'b', f: 400, db: 30 },
    { p: 'n', f: 350, db: 33 }, { p: 'e', f: 500, db: 38 }, { p: 'u', f: 400, db: 40 },
    { p: 'o', f: 500, db: 42 }, { p: 'a', f: 800, db: 40 }, { p: 'i', f: 400, db: 32 },
    { p: 'g', f: 700, db: 28 }, { p: 'r', f: 700, db: 30 }, { p: 'p', f: 1500, db: 28 },
    { p: 'h', f: 1800, db: 30 }, { p: 'ch', f: 2200, db: 32 }, { p: 'sh', f: 2500, db: 30 },
    { p: 'k', f: 3000, db: 32 }, { p: 'f', f: 4500, db: 30 }, { p: 's', f: 5500, db: 28 },
    { p: 'th', f: 6000, db: 30 }
  ];
  // Smooth hull (Hz, dB HL) describing the banana outline.
  DATA.SPEECH_BANANA_HULL = [
    [250, 20], [500, 25], [1000, 25], [2000, 20], [4000, 22], [6000, 25],
    [6000, 45], [4000, 48], [2000, 50], [1000, 52], [500, 50], [250, 45]
  ];

  /* --------------------------------------------------------------------------
   * Hearing-age guide for the extended-high-frequency sweep. Maps the highest
   * comfortably-audible frequency to a rough typical age band (presbycusis).
   * ------------------------------------------------------------------------*/
  DATA.HEARING_AGE = [
    { f: 20000, label: 'younger than 20' },
    { f: 19000, label: 'around 20–24' },
    { f: 18000, label: 'around 25–29' },
    { f: 17000, label: 'around 30–39' },
    { f: 16000, label: 'around 40–49' },
    { f: 15000, label: 'around 50' },
    { f: 14000, label: 'around 50–59' },
    { f: 12000, label: 'around 60' },
    { f: 10000, label: '60 or older' },
    { f: 8000, label: 'typical of significant high-frequency loss' }
  ];

  /* --------------------------------------------------------------------------
   * Audiogram symbol conventions.
   * ------------------------------------------------------------------------*/
  DATA.EAR = {
    right: { key: 'right', label: 'Right', short: 'R', color: '#ef4444', symbol: 'O' },
    left:  { key: 'left',  label: 'Left',  short: 'L', color: '#3b82f6', symbol: 'X' }
  };

  /* --------------------------------------------------------------------------
   * Helpers
   * ------------------------------------------------------------------------*/
  DATA.freqLabel = function (f) {
    return f >= 1000 ? (f % 1000 === 0 ? (f / 1000) + ' kHz' : (f / 1000).toFixed(1) + ' kHz') : f + ' Hz';
  };

  // Pure-tone average over 500/1000/2000 (classic) — falls back gracefully.
  DATA.PTA_FREQS = [500, 1000, 2000];
  // High-frequency PTA (noise / age related) over 4000/6000/8000.
  DATA.HFPTA_FREQS = [4000, 6000, 8000];

  AAH.DATA = DATA;
})(window.AAH);
