(() => {
  'use strict';

  // ===== 基本定数 =====
  const GRID_ROWS = 24;            // 縦24行（判定ライン位置はヒドプラで変更可能）
  const SUBDIV_PER_16TH = 4;       // 16分音符1つ＝64分4ステップ
  const STEPS_PER_BEAT = 4 * SUBDIV_PER_16TH; // 1拍＝16ステップ（64分間隔）
  const DEFAULT_SCROLL_ROWS = 4;  // 16分音符あたりの描画行数（従来と同じ）
  const MIN_SCROLL_ROWS = 1;
  const MAX_SCROLL_ROWS = 6;
  const DEFAULT_SUDDEN_ROWS = 0;
  const DEFAULT_HIDDEN_ROWS = 0;
  const MAX_COVER_ROWS = 18;  // サドプラ＋ヒドプラで最大18行。可視範囲は最低6行
  const LANE_COUNT = 4;            // 固定4鍵
  const PREP_BEATS = 8;            // 準備拍8拍（4拍カウント＋4拍無音）
  const COUNT_BEATS = 4;           // カウント音を鳴らす拍数
  const TARGET_MINUTES = 2;        // 譜面の目標長さ（約2分）
  const DEFAULT_MODE = 'light';
  const MODE_LABELS = {
    'practice-8-beat': 'Practice 8 Beat',
    'super-light': 'Super Light',
    light: 'Light',
    middle: 'Middle',
  };
  const MODE_IDS = Object.keys(MODE_LABELS);
  const BALANCE_WINDOW = 8;        // 左右負荷を見る直近拍数
  const MAX_BALANCE = 8;           // 左右負荷の許容差

  // 判定幅 (ms)
  const GOOD_WINDOW_MS = 65;
  const BAD_WINDOW_MS = 120;

  // ノーツカラー：ペイントの標準パレットに合わせた20色
  const COLOR_PRESETS = [
    { name: 'Black', hex: '#000000' },
    { name: 'Gray', hex: '#7f7f7f' },
    { name: 'Dark Red', hex: '#880015' },
    { name: 'Red', hex: '#ed1c24' },
    { name: 'Orange', hex: '#ff7f27' },
    { name: 'Yellow', hex: '#fff200' },
    { name: 'Green', hex: '#22b14c' },
    { name: 'Cyan', hex: '#00a2e8' },
    { name: 'Blue', hex: '#3f48cc' },
    { name: 'Purple', hex: '#a349a4' },
    { name: 'White', hex: '#ffffff' },
    { name: 'Silver', hex: '#c3c3c3' },
    { name: 'Brown', hex: '#b97a57' },
    { name: 'Pink', hex: '#ffaec9' },
    { name: 'Gold', hex: '#ffc90e' },
    { name: 'Cream', hex: '#efe4b0' },
    { name: 'Lime', hex: '#b5e61d' },
    { name: 'Light Cyan', hex: '#99d9ea' },
    { name: 'Blue Gray', hex: '#7092be' },
    { name: 'Lavender', hex: '#c8bfe7' },
  ];
  const DEFAULT_COLOR = '#3f48cc';

  // 旧版で保存された色を維持するための互換用パレット
  const LEGACY_COLOR_PRESETS = [
    { name: 'Cobalt',  hex: '#2563eb' },
    { name: 'Sky',     hex: '#0ea5e9' },
    { name: 'Teal',    hex: '#14b8a6' },
    { name: 'Emerald', hex: '#10b981' },
    { name: 'Lime',    hex: '#84cc16' },
    { name: 'Amber',   hex: '#f59e0b' },
    { name: 'Coral',   hex: '#f43f5e' },
    { name: 'Magenta', hex: '#d946ef' },
    { name: 'Violet',  hex: '#8b5cf6' },
    { name: 'Slate',   hex: '#334155' },
  ];

  function findColorPreset(hex) {
    return COLOR_PRESETS.find(c => c.hex === hex)
      || LEGACY_COLOR_PRESETS.find(c => c.hex === hex);
  }

  const DEFAULT_KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
  const STORAGE_KEY = '4k_grid_rhythm_settings_v1';

  // ===== 設定管理 =====
  const settings = loadSettings();

  function loadSettings() {
    const fallback = {
      bpm: 180,
      mode: DEFAULT_MODE,
      scrollRows: DEFAULT_SCROLL_ROWS,
      suddenRows: DEFAULT_SUDDEN_ROWS,
      hiddenRows: DEFAULT_HIDDEN_ROWS,
      colorHex: DEFAULT_COLOR,
      backgroundMode: 'light',
      offsetA: 0,
      offsetB: 0,
      keys: [...DEFAULT_KEYS],
      judgeSide: 'right',
      judgePosition: 'middle',
      goodDisplay: 'full',
      badDisplay: 'full',
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      const suddenRows = clampInt(parsed.suddenRows, 0, MAX_COVER_ROWS, DEFAULT_SUDDEN_ROWS);
      return {
        bpm: clampInt(parsed.bpm, 60, 240, fallback.bpm),
        mode: enumOr(parsed.mode, MODE_IDS, DEFAULT_MODE),
        scrollRows: clampInt(parsed.scrollRows, MIN_SCROLL_ROWS, MAX_SCROLL_ROWS, DEFAULT_SCROLL_ROWS),
        suddenRows,
        hiddenRows: clampInt(parsed.hiddenRows, 0, MAX_COVER_ROWS - suddenRows, DEFAULT_HIDDEN_ROWS),
        colorHex: findColorPreset(parsed.colorHex) ? parsed.colorHex : fallback.colorHex,
        backgroundMode: enumOr(parsed.backgroundMode, ['light', 'black'], fallback.backgroundMode),
        offsetA: clampInt(parsed.offsetA, -200, 200, 0),
        offsetB: clampInt(parsed.offsetB, -200, 200, 0),
        keys: Array.isArray(parsed.keys) && parsed.keys.length === 4 ? parsed.keys : [...DEFAULT_KEYS],
        judgeSide: enumOr(parsed.judgeSide, ['left', 'right'], fallback.judgeSide),
        judgePosition: enumOr(parsed.judgePosition, ['top', 'middle', 'bottom'], fallback.judgePosition),
        goodDisplay: enumOr(parsed.goodDisplay, ['off', 'judge', 'full'], fallback.goodDisplay),
        badDisplay: enumOr(parsed.badDisplay, ['off', 'judge', 'full'], fallback.badDisplay),
      };
    } catch {
      return fallback;
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ストレージが使えない環境は無視
    }
  }

  function enumOr(value, allowed, fallback) {
    return allowed.includes(value) ? value : fallback;
  }

  function clampInt(val, min, max, fallback) {
    const n = Number.parseInt(val, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function formatKeyCode(code) {
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code === 'Space') return 'SPC';
    if (code === 'Semicolon') return ';';
    if (code === 'Comma') return ',';
    if (code === 'Period') return '.';
    if (code === 'Slash') return '/';
    return code.slice(0, 4).toUpperCase();
  }

  // ===== 決定論的乱数 =====
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ===== 譜面パターンプール構築 =====
  function popcount4(mask) {
    return ((mask & 1) ? 1 : 0) + ((mask & 2) ? 1 : 0) + ((mask & 4) ? 1 : 0) + ((mask & 8) ? 1 : 0);
  }

  function calcLeftRightDelta(steps) {
    let left = 0;
    let right = 0;
    for (let i = 0; i < steps.length; i++) {
      left += popcount4(steps[i] & 0b0011);
      right += popcount4(steps[i] & 0b1100);
    }
    return left - right;
  }

  function buildPatternPool() {
    const masksByCount = { 1: [], 2: [], 3: [], 4: [] };
    for (let m = 1; m < 16; m++) {
      masksByCount[popcount4(m)].push(m);
    }

    const allPatterns = [];

    // 1. 16分パターン（4k_game の 454 種類）
    const m123 = [...masksByCount[1], ...masksByCount[2], ...masksByCount[3]];
    const m1 = masksByCount[1];
    const m2 = masksByCount[2];

    for (const s0 of m123) {
      for (const s1 of m1) {
        if (s0 & s1) continue;
        for (const s2 of m123) {
          if (s1 & s2) continue;
          for (const s3 of m1) {
            if (s2 & s3) continue;
            const steps = [s0, s1, s2, s3];
            const totalNotes = popcount4(s0) + popcount4(s1) + popcount4(s2) + popcount4(s3);
            allPatterns.push({
              kind: '16th',
              steps,
              density: totalNotes / 4,
              delta: calcLeftRightDelta(steps),
            });
          }
        }
      }
    }

    // 例外 2-2-2-2（6種類）
    for (const s0 of m2) {
      for (const s1 of m2) {
        if (s0 & s1) continue;
        for (const s2 of m2) {
          if (s1 & s2) continue;
          for (const s3 of m2) {
            if (s2 & s3) continue;
            const steps = [s0, s1, s2, s3];
            allPatterns.push({
              kind: '16th',
              steps,
              density: 2.0,
              delta: calcLeftRightDelta(steps),
            });
          }
        }
      }
    }

    // 2. 8分パターン（2〜4個押し全121種類、空きステップは0としてDensity計算）
    const m234 = [...masksByCount[2], ...masksByCount[3], ...masksByCount[4]];
    for (const s0 of m234) {
      for (const s2 of m234) {
        const steps = [s0, 0, s2, 0];
        const totalNotes = popcount4(s0) + popcount4(s2);
        allPatterns.push({
          kind: '8th',
          steps,
          density: totalNotes / 4,
          delta: calcLeftRightDelta(steps),
        });
      }
    }

    // 全候補を保持し、難易度・種類の制限はモードごとに適用する。
    return allPatterns;
  }

  const PATTERN_POOL = buildPatternPool();
  const PRACTICE_POOL = PATTERN_POOL.filter(p => p.kind === '8th');

  // Density 1, 1.25, 1.5, 1.75, 2 の順。譜面全体の相対出現比率。
  // 配列長が密度上限を決める。範囲外の階級はフォールバックでも使用しない。
  const MODE_DENSITY_WEIGHTS = {
    'super-light': [1, 1],
    light: [3, 2, 1],
    middle: [1, 2, 2, 1],
  };
  const DENSITY_POOLS = Array.from({ length: 5 }, (_, i) =>
    PATTERN_POOL.filter(p => p.density === 1 + i / 4)
  );
  // H[直前マスク][密度階級]。パターン実体は複製せず参照のみを保持する。
  const DENSITY_INDEX = Array.from({ length: 16 }, (_, prev) =>
    DENSITY_POOLS.map(pool => pool.filter(p => (prev & p.steps[0]) === 0))
  );

  // 最大剰余法で拍数に合わせた整数の目標出現数を作る。
  function densityTargets(totalBeats, weights) {
    const sum = weights.reduce((a, b) => a + b, 0);
    const exact = weights.map(w => totalBeats * w / sum);
    const targets = exact.map(Math.floor);
    const order = exact.map((v, i) => i).sort((a, b) =>
      (exact[b] - targets[b]) - (exact[a] - targets[a]) || a - b
    );
    const left = totalBeats - targets.reduce((a, b) => a + b, 0);
    for (let i = 0; i < left; i++) targets[order[i]]++;
    return targets;
  }

  function chooseDensityPattern(prevLastMask, windowSum, remaining, rng) {
    const legal = DENSITY_INDEX[prevLastMask].slice(0, remaining.length).map(pool =>
      pool.filter(p => Math.abs(windowSum + p.delta) <= MAX_BALANCE)
    );
    const weights = remaining.map((n, i) => legal[i].length ? Math.max(0, n) : 0);
    let total = weights.reduce((a, b) => a + b, 0);
    if (total === 0) {
      // 残数のある階級がすべて使用不能なら、モード内の最も近い密度の合法階級へ。
      // 結合条件と左右制約は緩めない。達成済み階級も候補になる。
      let distance = Infinity;
      for (let i = 0; i < legal.length; i++) {
        if (!legal[i].length) continue;
        for (let j = 0; j < remaining.length; j++) {
          if (remaining[j] > 0) distance = Math.min(distance, Math.abs(i - j));
        }
      }
      for (let i = 0; i < legal.length; i++) {
        if (legal[i].length && remaining.some((n, j) => n > 0 && Math.abs(i - j) === distance)) {
          weights[i] = 1;
          total++;
        }
      }
    }
    if (total === 0) throw new Error('No legal density pattern');

    let draw = rng() * total;
    let tier = 0;
    while (tier < weights.length - 1 && draw >= weights[tier]) {
      draw -= weights[tier++];
    }
    const candidates = legal[tier];
    remaining[tier]--;
    return candidates[Math.floor(rng() * candidates.length)];
  }

  function calcTotalBeats(bpm) {
    const rawBeats = bpm * TARGET_MINUTES;
    return Math.max(4, Math.round(rawBeats / 4) * 4);
  }

  function generateChart(bpm, seed, mode = DEFAULT_MODE) {
    if (!MODE_IDS.includes(mode)) mode = DEFAULT_MODE;
    const rng = mulberry32(seed);
    const totalBeats = calcTotalBeats(bpm);
    const remaining = mode === 'practice-8-beat'
      ? null : densityTargets(totalBeats, MODE_DENSITY_WEIGHTS[mode]);
    const beatMs = 60000 / bpm;
    const stepMs = beatMs / STEPS_PER_BEAT; // 64分間隔 (ms)
    const totalSteps = totalBeats * STEPS_PER_BEAT;
    const steps = new Uint8Array(totalSteps); // 0 で初期化（空きステップ）
    const laneNotes = Array.from({ length: LANE_COUNT }, () => []);

    let prevLastMask = 0;
    const recentDeltas = [];
    let totalNoteCount = 0;

    for (let beat = 0; beat < totalBeats; beat++) {
      let windowSum = 0;
      const startIdx = Math.max(0, recentDeltas.length - (BALANCE_WINDOW - 1));
      for (let i = startIdx; i < recentDeltas.length; i++) {
        windowSum += recentDeltas[i];
      }

      let chosen;
      if (remaining) {
        chosen = chooseDensityPattern(prevLastMask, windowSum, remaining, rng);
      } else {
        // Practice 8 Beat は従来どおり8分全121種から一様抽選。
        let candidates = PRACTICE_POOL.filter(
          p => (prevLastMask & p.steps[0]) === 0 && Math.abs(windowSum + p.delta) <= MAX_BALANCE
        );
        if (candidates.length === 0) {
          candidates = PRACTICE_POOL.filter(p => (prevLastMask & p.steps[0]) === 0);
        }
        chosen = candidates[Math.floor(rng() * candidates.length)];
      }
      recentDeltas.push(chosen.delta);
      prevLastMask = chosen.steps[3];

      const baseStep = beat * STEPS_PER_BEAT;
      for (let sub = 0; sub < 4; sub++) {
        const mask = chosen.steps[sub];
        if (mask === 0) continue;

        // 16分位置は64分換算で4ステップおき（sub * 4）
        const stepIndex = baseStep + sub * SUBDIV_PER_16TH;
        steps[stepIndex] = mask;

        const timeMs = stepIndex * stepMs;
        for (let lane = 0; lane < LANE_COUNT; lane++) {
          if (mask & (1 << lane)) {
            laneNotes[lane].push({ timeMs, judged: false });
            totalNoteCount++;
          }
        }
      }
    }

    // 全譜面生成後、拍の結合部分も含めた同一レーンの担当区間を固定する。
    prepareJudgmentBoundaries(laneNotes);

    return {
      bpm,
      seed,
      mode,
      totalBeats,
      totalSteps,
      stepMs,
      beatMs,
      steps,
      laneNotes,
      totalNoteCount,
    };
  }

  function prepareJudgmentBoundaries(laneNotes) {
    for (const notes of laneNotes) {
      for (let i = 0; i < notes.length; i++) {
        const note = notes[i];
        note.rightBoundaryMs = i + 1 < notes.length
          ? note.timeMs + (notes[i + 1].timeMs - note.timeMs) / 2
          : Infinity;
      }
    }
  }

  // 譜面は16分位置にのみノーツを持つ。描画用だけを整数倍率で再配置する。
  // 判定用の時刻・中点・元の譜面配列は変更しない。
  function buildRenderTimeline(chart, scrollRows) {
    const stepMs = chart.stepMs * SUBDIV_PER_16TH / scrollRows;
    if (scrollRows === SUBDIV_PER_16TH) {
      return { steps: chart.steps, stepMs: chart.stepMs };
    }
    const steps = new Uint8Array(chart.totalBeats * 4 * scrollRows);
    for (let i = 0; i < chart.totalSteps; i += SUBDIV_PER_16TH) {
      steps[(i / SUBDIV_PER_16TH) * scrollRows] = chart.steps[i];
    }
    return { steps, stepMs };
  }

  // ===== サウンドエンジン（Web Audio API 合成・キー音拡張フック付き） =====
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.keySoundEnabled = false;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    }

    get now() {
      return this.ctx ? this.ctx.currentTime : 0;
    }

    scheduleClick(whenSec, freq, gainPeak, durationSec = 0.045) {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, whenSec);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, whenSec + durationSec);

      gain.gain.setValueAtTime(0.0001, whenSec);
      gain.gain.linearRampToValueAtTime(gainPeak, whenSec + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, whenSec + durationSec);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(whenSec);
      osc.stop(whenSec + durationSec + 0.01);
    }

    playKeySound(_lane) {
      if (!this.keySoundEnabled || !this.ctx) return;
      this.scheduleClick(this.ctx.currentTime, 980, 0.14, 0.03);
    }
  }

  const sound = new SoundEngine();

  // ===== DOM 参照 =====
  const views = {
    setup: document.getElementById('setup-view'),
    play: document.getElementById('play-view'),
    result: document.getElementById('result-view'),
  };

  const els = {
    bpmInput: document.getElementById('bpm-input'),
    bpmRange: document.getElementById('bpm-range'),
    bpmMeta: document.getElementById('bpm-meta'),
    chartMode: document.getElementById('chart-mode'),
    speedDown: document.getElementById('speed-down'),
    speedUp: document.getElementById('speed-up'),
    speedLevels: document.getElementById('speed-levels'),
    suddenRange: document.getElementById('sudden-range'),
    suddenValue: document.getElementById('sudden-value'),
    hiddenRange: document.getElementById('hidden-range'),
    hiddenValue: document.getElementById('hidden-value'),
    lookaheadValue: document.getElementById('lookahead-value'),
    colorName: document.getElementById('color-name'),
    colorSwatches: document.getElementById('color-swatches'),
    backgroundMode: document.getElementById('background-mode'),
    offsetA: document.getElementById('offset-a'),
    offsetB: document.getElementById('offset-b'),
    keybindList: document.getElementById('keybind-list'),
    keybindStatus: document.getElementById('keybind-status'),
    resetKeysBtn: document.getElementById('reset-keys-btn'),
    startBtn: document.getElementById('start-btn'),
    judgeSide: document.getElementById('judge-side'),
    judgePosition: document.getElementById('judge-position'),
    goodDisplay: document.getElementById('good-display'),
    badDisplay: document.getElementById('bad-display'),
    playStage: document.getElementById('play-stage'),

    playBpmLabel: document.getElementById('play-bpm-label'),
    progressFill: document.getElementById('progress-fill'),
    abortBtn: document.getElementById('abort-btn'),
    hudJudge: document.getElementById('hud-judge'),
    hudTiming: document.getElementById('hud-timing'),
    hudCombo: document.getElementById('hud-combo'),
    grid: document.getElementById('grid'),
    laneGuides: document.getElementById('lane-guides'),

    resultMeta: document.getElementById('result-meta'),
    resAccuracy: document.getElementById('res-accuracy'),
    resMaxCombo: document.getElementById('res-max-combo'),
    resGood: document.getElementById('res-good'),
    resBad: document.getElementById('res-bad'),
    resMiss: document.getElementById('res-miss'),
    resFast: document.getElementById('res-fast'),
    resLate: document.getElementById('res-late'),
    resAvgDiff: document.getElementById('res-avg-diff'),
    retryBtn: document.getElementById('retry-btn'),
    backSetupBtn: document.getElementById('back-setup-btn'),
  };

  // グリッドDOM（24行×4列＝96マス）を事前生成＆差分更新用バッファを用意
  const gridCells = [];
  const renderedMasks = new Uint8Array(GRID_ROWS);
  for (let row = 0; row < GRID_ROWS; row++) {
    const rowCells = [];
    for (let lane = 0; lane < LANE_COUNT; lane++) {
      const cell = document.createElement('div');
      cell.className = row === GRID_ROWS - 1 ? 'cell judge-row' : 'cell';
      els.grid.appendChild(cell);
      rowCells.push(cell);
    }
    gridCells.push(rowCells);
  }

  // ===== 画面切り替え =====
  let activeView = 'setup';
  function showView(name) {
    activeView = name;
    for (const [k, el] of Object.entries(views)) {
      el.classList.toggle('active', k === name);
    }
  }

  // ===== 設定画面の初期化 =====
  let listeningLane = -1;

  function applyColor(hex) {
    settings.colorHex = hex;
    document.documentElement.style.setProperty('--base-color', hex);
    const preset = findColorPreset(hex);
    els.colorName.textContent = preset ? preset.name : hex;
    for (const btn of els.colorSwatches.children) {
      const selected = btn.dataset.hex === hex;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
    saveSettings();
  }

  function syncBackgroundUI(mode) {
    settings.backgroundMode = enumOr(mode, ['light', 'black'], 'light');
    els.backgroundMode.value = settings.backgroundMode;
    document.documentElement.dataset.background = settings.backgroundMode;
    saveSettings();
  }

  function renderSwatches() {
    els.colorSwatches.innerHTML = '';
    // 旧版の選択色は選択中の場合だけ末尾に追加し、そのまま使えるようにする。
    const presets = [...COLOR_PRESETS];
    const savedPreset = findColorPreset(settings.colorHex);
    if (savedPreset && !presets.some(c => c.hex === savedPreset.hex)) {
      presets.push(savedPreset);
    }
    for (const preset of presets) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch';
      btn.dataset.hex = preset.hex;
      btn.title = preset.name;
      btn.setAttribute('aria-label', preset.name);
      btn.style.background = preset.hex;
      btn.addEventListener('click', () => applyColor(preset.hex));
      els.colorSwatches.appendChild(btn);
    }
  }

  function syncModeUI(mode) {
    settings.mode = enumOr(mode, MODE_IDS, DEFAULT_MODE);
    els.chartMode.value = settings.mode;
    saveSettings();
  }

  function syncBpmUI(bpm) {
    settings.bpm = clampInt(bpm, 60, 240, 180);
    els.bpmInput.value = settings.bpm;
    els.bpmRange.value = settings.bpm;
    syncRangeFill(els.bpmRange, settings.bpm, 60, 240);
    const totalBeats = calcTotalBeats(settings.bpm);
    const durationSec = Math.round((totalBeats * 60) / settings.bpm);
    const min = Math.floor(durationSec / 60);
    const sec = String(durationSec % 60).padStart(2, '0');
    els.bpmMeta.textContent = `${totalBeats}拍（約 ${min}:${sec}）`;
    syncLookaheadUI();
    saveSettings();
  }

  function syncSpeedUI(rows) {
    settings.scrollRows = clampInt(rows, MIN_SCROLL_ROWS, MAX_SCROLL_ROWS, DEFAULT_SCROLL_ROWS);
    for (const btn of els.speedLevels.children) {
      const selected = Number(btn.dataset.speed) === settings.scrollRows;
      btn.classList.toggle('selected', selected);
      btn.setAttribute('aria-pressed', String(selected));
    }
    els.speedDown.disabled = settings.scrollRows === MIN_SCROLL_ROWS;
    els.speedUp.disabled = settings.scrollRows === MAX_SCROLL_ROWS;
    syncLookaheadUI();
    saveSettings();
  }

  function syncSuddenUI(rows) {
    settings.suddenRows = clampInt(rows, 0, MAX_COVER_ROWS - settings.hiddenRows, DEFAULT_SUDDEN_ROWS);
    syncCoverUI();
  }

  function syncHiddenUI(rows) {
    settings.hiddenRows = clampInt(rows, 0, MAX_COVER_ROWS - settings.suddenRows, DEFAULT_HIDDEN_ROWS);
    syncCoverUI();
  }

  function syncCoverUI() {
    for (const [key, other, range, value] of [
      ['suddenRows', 'hiddenRows', els.suddenRange, els.suddenValue],
      ['hiddenRows', 'suddenRows', els.hiddenRange, els.hiddenValue],
    ]) {
      range.max = MAX_COVER_ROWS - settings[other];
      range.value = settings[key];
      syncRangeFill(range, settings[key], 0, MAX_COVER_ROWS - settings[other]);
      range.setAttribute('aria-valuetext', `${settings[key]}行`);
      value.textContent = `${settings[key]}行`;
    }
    syncLookaheadUI();
    saveSettings();
  }

  // スライダーの塗り分け位置。上下カバーの最大値が0の場合もNaNを避ける。
  function syncRangeFill(range, value, min, max) {
    const progress = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
    range.style.setProperty('--range-progress', String(progress));
  }

  // 最上可視行から判定ラインまでの移動時間（表示オフセットとは独立）。
  function syncLookaheadUI() {
    const visibleDistance = GRID_ROWS - 1 - settings.suddenRows - settings.hiddenRows;
    const stepMs = 60000 / settings.bpm / 4 / settings.scrollRows;
    els.lookaheadValue.textContent = `${Math.round(visibleDistance * stepMs)}ms`;
  }

  function syncOffsetUI() {
    els.offsetA.value = settings.offsetA;
    els.offsetB.value = settings.offsetB;
    saveSettings();
  }

  function syncJudgeUI() {
    for (const key of ['judgeSide', 'judgePosition', 'goodDisplay', 'badDisplay']) {
      els[key].value = settings[key];
    }
    els.playStage.dataset.judgeSide = settings.judgeSide;
    els.playStage.dataset.judgePosition = settings.judgePosition;
    saveSettings();
  }

  function renderKeybinds() {
    els.keybindList.innerHTML = '';
    els.laneGuides.innerHTML = '';

    settings.keys.forEach((code, lane) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'keybind-btn' + (listeningLane === lane ? ' listening' : '');
      btn.innerHTML = `<small>Lane ${lane + 1}</small><span>${listeningLane === lane ? '...' : formatKeyCode(code)}</span>`;
      btn.addEventListener('click', () => {
        listeningLane = lane;
        els.keybindStatus.textContent = `Lane ${lane + 1} に割り当てるキーをおしてください（Escで取り消し）`;
        renderKeybinds();
      });
      els.keybindList.appendChild(btn);

      const guide = document.createElement('div');
      guide.className = 'lane-guide';
      guide.textContent = formatKeyCode(code);
      els.laneGuides.appendChild(guide);
    });
  }

  // 設定イベント接続
  els.backgroundMode.addEventListener('change', () => syncBackgroundUI(els.backgroundMode.value));
  els.chartMode.addEventListener('change', () => syncModeUI(els.chartMode.value));
  for (const key of ['judgeSide', 'judgePosition', 'goodDisplay', 'badDisplay']) {
    els[key].addEventListener('change', () => {
      settings[key] = els[key].value;
      syncJudgeUI();
    });
  }

  els.speedDown.addEventListener('click', () => syncSpeedUI(settings.scrollRows - 1));
  els.speedUp.addEventListener('click', () => syncSpeedUI(settings.scrollRows + 1));
  for (const btn of els.speedLevels.children) {
    btn.addEventListener('click', () => syncSpeedUI(btn.dataset.speed));
  }

  els.suddenRange.addEventListener('input', () => syncSuddenUI(els.suddenRange.value));
  els.hiddenRange.addEventListener('input', () => syncHiddenUI(els.hiddenRange.value));

  els.bpmInput.addEventListener('change', () => syncBpmUI(els.bpmInput.value));
  els.bpmRange.addEventListener('input', () => syncBpmUI(els.bpmRange.value));
  document.querySelectorAll('.chip-btn').forEach(btn => {
    btn.addEventListener('click', () => syncBpmUI(btn.dataset.bpm));
  });

  els.offsetA.addEventListener('change', () => {
    settings.offsetA = clampInt(els.offsetA.value, -200, 200, 0);
    syncOffsetUI();
  });
  els.offsetB.addEventListener('change', () => {
    settings.offsetB = clampInt(els.offsetB.value, -200, 200, 0);
    syncOffsetUI();
  });

  document.querySelectorAll('.step-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const delta = Number.parseInt(btn.dataset.delta, 10);
      if (btn.dataset.target === 'offset-a') {
        settings.offsetA = clampInt(settings.offsetA + delta, -200, 200, 0);
      } else {
        settings.offsetB = clampInt(settings.offsetB + delta, -200, 200, 0);
      }
      syncOffsetUI();
    });
  });

  els.resetKeysBtn.addEventListener('click', () => {
    listeningLane = -1;
    settings.keys = [...DEFAULT_KEYS];
    els.keybindStatus.textContent = 'キー設定を D / F / J / K にもどしました';
    saveSettings();
    renderKeybinds();
  });

  // ===== ゲームセッション管理 =====
  let session = null;
  let lastSeed = null;
  let rafId = null;

  function startSession(seed) {
    sound.ensureContext();
    listeningLane = -1;

    const useSeed = seed ?? ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
    lastSeed = useSeed;
    const chart = generateChart(settings.bpm, useSeed, settings.mode);
    const renderTimeline = buildRenderTimeline(chart, settings.scrollRows);

    const prepStartSec = sound.now + 0.12;
    const songStartSec = prepStartSec + (PREP_BEATS * chart.beatMs) / 1000;

    session = {
      chart,
      renderTimeline,
      suddenRows: settings.suddenRows,
      hiddenRows: settings.hiddenRows,
      judgeRow: GRID_ROWS - 1 - settings.hiddenRows,
      prepStartSec,
      songStartSec,
      nextScheduleBeat: -PREP_BEATS,
      lastRenderedStep: null,
      lastProgressUpdateMs: 0,
      // 各レーンで現在時刻を担当するノーツ。判定済みでも中点までは進めない。
      laneOwnerCursors: [0, 0, 0, 0],
      combo: 0,
      maxCombo: 0,
      counts: { good: 0, bad: 0, miss: 0 },
      fastCount: 0,
      lateCount: 0,
      diffSumMs: 0,
      hitCount: 0,
      hasJudged: false,
      finished: false,
    };

    els.playBpmLabel.textContent = `BPM ${chart.bpm}`;
    els.progressFill.style.width = '0%';
    setHudCount('READY');
    clearGridVisual();
    els.grid.style.setProperty('--sudden-rows', String(session.suddenRows));
    els.grid.style.setProperty('--hidden-rows', String(session.hiddenRows));
    renderKeybinds();
    showView('play');

    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(gameLoop);
  }

  function stopSession() {
    cancelAnimationFrame(rafId);
    rafId = null;
    session = null;
  }

  function getAudioElapsedMs() {
    return (sound.now - session.songStartSec) * 1000;
  }

  function scheduleMetronome() {
    const { chart, songStartSec } = session;
    const beatSec = chart.beatMs / 1000;
    const horizonSec = sound.now + 0.18;

    while (session.nextScheduleBeat < chart.totalBeats) {
      const beat = session.nextScheduleBeat;
      const beatTimeSec = songStartSec + beat * beatSec;
      if (beatTimeSec > horizonSec) break;

      if (beat >= -PREP_BEATS && beat < -PREP_BEATS + COUNT_BEATS) {
        const isFirst = beat === -PREP_BEATS;
        sound.scheduleClick(beatTimeSec, isFirst ? 1120 : 880, isFirst ? 0.24 : 0.18, 0.05);
      } else if (beat >= 0) {
        const isDownbeat = beat % 4 === 0;
        sound.scheduleClick(beatTimeSec, isDownbeat ? 780 : 560, isDownbeat ? 0.16 : 0.11, 0.04);
      }
      session.nextScheduleBeat++;
    }
  }

  function clearGridVisual() {
    renderedMasks.fill(0);
    for (let row = 0; row < GRID_ROWS; row++) {
      const baseCls = row === session.judgeRow ? 'cell judge-row' : 'cell';
      for (let lane = 0; lane < LANE_COUNT; lane++) {
        gridCells[row][lane].className = baseCls;
      }
    }
  }

  // 差分更新：前のステップから点灯が変わったマスだけクラスを書きかえる
  function renderGridAtStep(currentStep) {
    const { steps } = session.renderTimeline;
    // 上下の黒いカバー内は点灯更新しない。判定ラインを描画時刻の原点とする。
    for (let row = session.suddenRows; row <= session.judgeRow; row++) {
      const stepIdx = currentStep + (session.judgeRow - row);
      const nextMask = stepIdx >= 0 && stepIdx < steps.length ? steps[stepIdx] : 0;
      const prevMask = renderedMasks[row];
      if (nextMask === prevMask) continue;

      const changed = nextMask ^ prevMask;
      const isJudgeRow = row === session.judgeRow;
      const baseCls = isJudgeRow ? 'cell judge-row' : 'cell';
      const litCls = isJudgeRow ? 'cell judge-row lit-judge' : 'cell lit-upper';

      for (let lane = 0; lane < LANE_COUNT; lane++) {
        const bit = 1 << lane;
        if (changed & bit) {
          gridCells[row][lane].className = (nextMask & bit) ? litCls : baseCls;
        }
      }
      renderedMasks[row] = nextMask;
    }
  }

  function setHudCount(text) {
    setHudDisplay(els.hudCombo, text, 'hud-combo count');
    setHudDisplay(els.hudJudge, '\u00a0', 'hud-judge');
    setHudDisplay(els.hudTiming, '\u00a0', 'hud-timing');
  }

  // 表示内容が同じ場合はDOMを書き換えない。
  function setHudDisplay(el, text, className) {
    if (el.textContent !== text) el.textContent = text;
    if (el.className !== className) el.className = className;
  }

  function updateHudJudgment(type, diffMs) {
    session.hasJudged = true;
    const mode = type === 'GOOD' ? settings.goodDisplay
      : type === 'BAD' ? settings.badDisplay : 'judge';

    // 非表示でも直前の判定・矢印を残さず、コンボは必ず反映する。
    setHudDisplay(els.hudJudge, mode === 'off' ? '\u00a0' : type,
      mode === 'off' ? 'hud-judge' : `hud-judge ${type.toLowerCase()}`);

    let timingText = '\u00a0';
    let timingClass = 'hud-timing';
    if (mode === 'full') {
      if (diffMs < -0.5) {
        timingText = '▲';
        timingClass = 'hud-timing fast';
      } else if (diffMs > 0.5) {
        timingText = '▼';
        timingClass = 'hud-timing late';
      }
    }
    setHudDisplay(els.hudTiming, timingText, timingClass);
    setHudDisplay(els.hudCombo, String(session.combo), 'hud-combo');
  }

  // 進捗バーだけ100ms間隔で更新し、終了時は必ず100%にする。
  // ノーツ描画・判定・メトロノームの更新頻度は変更しない。
  function updateProgressBar(audioElapsedMs, totalDurationMs) {
    if (audioElapsedMs <= 0 || session.lastProgressUpdateMs >= totalDurationMs) return;
    if (audioElapsedMs < totalDurationMs &&
        audioElapsedMs - session.lastProgressUpdateMs < 100) return;

    const progress = Math.min(1, audioElapsedMs / totalDurationMs);
    els.progressFill.style.width = `${(progress * 100).toFixed(2)}%`;
    session.lastProgressUpdateMs = audioElapsedMs;
  }

  // 担当区間と自動MISSを同時に更新する。音声クロックは通常プレイ中単調増加。
  // 中点ちょうどは後のノーツ、+BAD_WINDOW_MS ちょうどは中点前なら受付可能。
  function processMissedNotes(judgeNowMs) {
    const { laneNotes } = session.chart;
    for (let lane = 0; lane < LANE_COUNT; lane++) {
      const notes = laneNotes[lane];
      let cursor = session.laneOwnerCursors[lane];

      while (cursor < notes.length) {
        const note = notes[cursor];
        const pastBoundary = judgeNowMs >= note.rightBoundaryMs;
        if (!note.judged && (pastBoundary || judgeNowMs - note.timeMs > BAD_WINDOW_MS)) {
          note.judged = true;
          session.counts.miss++;
          session.combo = 0;
          updateHudJudgment('MISS', BAD_WINDOW_MS);
        }

        // 受付期限でMISSになっても、元の担当区間を次のノーツに譲らない。
        // 最後のノーツの右境界は Infinity なので、ここで停止する。
        if (!pastBoundary) break;
        cursor++;
      }

      session.laneOwnerCursors[lane] = cursor;
    }
  }

  function handleLanePress(lane) {
    if (!session || session.finished) return;

    sound.playKeySound(lane);

    const judgeNowMs = getAudioElapsedMs() - settings.offsetB;
    processMissedNotes(judgeNowMs);

    const notes = session.chart.laneNotes[lane];
    const cursor = session.laneOwnerCursors[lane];
    if (cursor >= notes.length) return;

    const target = notes[cursor];
    // 担当ノーツが判定済みなら空押し。他のノーツにはフォールバックしない。
    if (target.judged) return;
    const diffMs = judgeNowMs - target.timeMs;
    const absDiff = Math.abs(diffMs);

    if (absDiff > BAD_WINDOW_MS) return;

    target.judged = true;

    session.hitCount++;
    session.diffSumMs += diffMs;
    if (diffMs < -0.5) session.fastCount++;
    else if (diffMs > 0.5) session.lateCount++;

    if (absDiff <= GOOD_WINDOW_MS) {
      session.counts.good++;
      session.combo++;
      if (session.combo > session.maxCombo) session.maxCombo = session.combo;
      updateHudJudgment('GOOD', diffMs);
    } else {
      session.counts.bad++;
      session.combo++;
      if (session.combo > session.maxCombo) session.maxCombo = session.combo;
      updateHudJudgment('BAD', diffMs);
    }
  }

  function finishSession() {
    session.finished = true;
    const { chart, counts, maxCombo, fastCount, lateCount, diffSumMs, hitCount } = session;
    const total = Math.max(1, chart.totalNoteCount);
    const accuracy = ((counts.good / total) * 100).toFixed(1);
    const avgDiff = hitCount > 0 ? (diffSumMs / hitCount).toFixed(1) : '0.0';
    const avgSign = Number(avgDiff) > 0 ? '+' : '';

    els.resultMeta.textContent = `${MODE_LABELS[chart.mode]} / BPM ${chart.bpm} / ${chart.totalBeats}拍 / ${chart.totalNoteCount}ノーツ`;
    els.resAccuracy.textContent = `${accuracy}%`;
    els.resMaxCombo.textContent = String(maxCombo);
    els.resGood.textContent = String(counts.good);
    els.resBad.textContent = String(counts.bad);
    els.resMiss.textContent = String(counts.miss);
    els.resFast.textContent = String(fastCount);
    els.resLate.textContent = String(lateCount);
    els.resAvgDiff.textContent = `${avgSign}${avgDiff} ms`;

    stopSession();
    showView('result');
  }

  function gameLoop() {
    if (!session) return;

    scheduleMetronome();

    const audioElapsedMs = getAudioElapsedMs();
    const judgeNowMs = audioElapsedMs - settings.offsetB;
    const visualElapsedMs = audioElapsedMs - settings.offsetB + settings.offsetA;

    const { chart } = session;
    const currentStep = Math.floor(visualElapsedMs / session.renderTimeline.stepMs);

    if (currentStep !== session.lastRenderedStep) {
      renderGridAtStep(currentStep);
      session.lastRenderedStep = currentStep;
    }

    if (!session.hasJudged && audioElapsedMs < 0) {
      const prepBeatElapsed = Math.floor((audioElapsedMs + PREP_BEATS * chart.beatMs) / chart.beatMs);
      if (prepBeatElapsed >= 0 && prepBeatElapsed < COUNT_BEATS) {
        setHudCount(String(COUNT_BEATS - prepBeatElapsed));
      } else {
        setHudCount('READY');
      }
    } else if (!session.hasJudged && els.hudCombo.classList.contains('count')) {
      // カウント終了後、最初の判定までコンボ0を表示
      setHudDisplay(els.hudCombo, String(session.combo), 'hud-combo');
    }

    processMissedNotes(judgeNowMs);

    const totalDurationMs = chart.totalSteps * chart.stepMs;
    updateProgressBar(audioElapsedMs, totalDurationMs);

    if (judgeNowMs > totalDurationMs + BAD_WINDOW_MS + 450) {
      finishSession();
      return;
    }

    rafId = requestAnimationFrame(gameLoop);
  }

  // ===== キーボード入力 =====
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;

    if (activeView === 'setup' && listeningLane !== -1) {
      e.preventDefault();
      if (e.code === 'Escape') {
        listeningLane = -1;
        els.keybindStatus.textContent = 'キー変更を取り消しました';
        renderKeybinds();
        return;
      }
      const dupIdx = settings.keys.indexOf(e.code);
      if (dupIdx !== -1 && dupIdx !== listeningLane) {
        settings.keys[dupIdx] = settings.keys[listeningLane];
      }
      settings.keys[listeningLane] = e.code;
      els.keybindStatus.textContent = `Lane ${listeningLane + 1} を ${formatKeyCode(e.code)} に設定しました`;
      listeningLane = -1;
      saveSettings();
      renderKeybinds();
      return;
    }

    if (activeView === 'play' && session) {
      if (e.code === 'Escape') {
        e.preventDefault();
        stopSession();
        showView('setup');
        return;
      }
      const lane = settings.keys.indexOf(e.code);
      if (lane !== -1) {
        e.preventDefault();
        handleLanePress(lane);
      }
    }
  });

  // ボタン操作
  els.startBtn.addEventListener('click', () => startSession(null));
  els.abortBtn.addEventListener('click', () => {
    stopSession();
    showView('setup');
  });
  els.retryBtn.addEventListener('click', () => startSession(lastSeed));
  els.backSetupBtn.addEventListener('click', () => showView('setup'));

  // 初期描画
  syncModeUI(settings.mode);
  renderSwatches();
  applyColor(settings.colorHex);
  syncBackgroundUI(settings.backgroundMode);
  syncBpmUI(settings.bpm);
  syncSpeedUI(settings.scrollRows);
  syncCoverUI();
  syncOffsetUI();
  syncJudgeUI();
  renderKeybinds();
})();
