'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a);
  return source.slice(a, b);
}

test('background defaults to light for old and invalid settings', () => {
  const code = section('  const GRID_ROWS', '  function formatKeyCode');
  for (const [stored, expected] of [
    [null, 'light'],
    [{ bpm: 220, colorHex: '#ffffff' }, 'light'],
    [{ backgroundMode: 'black' }, 'black'],
    [{ backgroundMode: 'light' }, 'light'],
    [{ backgroundMode: 'invalid' }, 'light'],
  ]) {
    const localStorage = { getItem: () => stored === null ? null : JSON.stringify(stored) };
    const settings = new Function('localStorage', code + '\nreturn settings;')(localStorage);
    assert.equal(settings.backgroundMode, expected);
    if (stored?.bpm) {
      assert.equal(settings.bpm, 220);
      assert.equal(settings.colorHex, '#ffffff');
    }
  }
});

test('background selection updates preview, play theme and persistent settings', () => {
  const code = section('  function syncBackgroundUI(', '  function renderSwatches(');
  const settings = { colorHex: '#ffffff', bpm: 200 };
  const els = { backgroundMode: {} };
  const document = { documentElement: { dataset: {} } };
  let saved;
  const sync = new Function('settings', 'els', 'document', 'enumOr', 'saveSettings',
    code + '\nreturn syncBackgroundUI;')(settings, els, document,
    (v, allowed, fallback) => allowed.includes(v) ? v : fallback,
    () => { saved = { ...settings }; });
  for (const [value, expected] of [['black', 'black'], ['light', 'light'], ['invalid', 'light']]) {
    sync(value);
    assert.equal(els.backgroundMode.value, expected);
    assert.equal(document.documentElement.dataset.background, expected);
    assert.equal(saved.backgroundMode, expected);
    assert.equal(saved.colorHex, '#ffffff');
    assert.equal(saved.bpm, 200);
  }
});

test('switching views updates the root view without changing the background selection', () => {
  const code = section("  let activeView = 'setup';", '  // ===== 設定画面の初期化');
  const document = { documentElement: { dataset: { background: 'black' } } };
  const views = Object.fromEntries(['setup', 'play', 'result'].map(key =>
    [key, { classList: { toggle(name, value) { this[name] = value; } } }]));
  const show = new Function('views', 'document', code + '\nreturn showView;')(views, document);
  for (const name of ['play', 'result', 'setup']) {
    show(name);
    assert.equal(document.documentElement.dataset.view, name);
    assert.equal(document.documentElement.dataset.background, 'black');
    for (const key of Object.keys(views)) assert.equal(views[key].classList.active, key === name);
  }
});
