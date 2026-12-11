'use strict';
// Run with: node --test tests/render-performance.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');

const start = source.indexOf('  function setHudCount(');
const end = source.indexOf('  // 担当区間と自動MISS', start);
assert.ok(start >= 0 && end > start);
const instantiate = new Function('els', 'session', 'settings',
  source.slice(start, end) + '\nreturn {setHudCount,updateHudJudgment,updateProgressBar};');

function tracked(initial = {}) {
  const values = {...initial};
  const writes = [];
  const element = new Proxy(values, {
    set(target, key, value) {
      writes.push([key, value]);
      target[key] = value;
      return true;
    },
  });
  return {element, writes};
}

function make() {
  const combo = tracked(), judge = tracked(), timing = tracked(), progress = tracked({width: '0%'});
  const els = {hudCombo: combo.element, hudJudge: judge.element, hudTiming: timing.element,
    progressFill: {style: progress.element}};
  const session = {combo: 0, hasJudged: false, lastProgressUpdateMs: 0};
  const settings = {goodDisplay: 'full', badDisplay: 'full'};
  return {combo, judge, timing, progress, els, session, settings,
    ...instantiate(els, session, settings)};
}

test('countdown skips repeated writes and clears old judgment on reset', () => {
  const h = make();
  h.setHudCount('READY');
  for (const t of [h.combo, h.judge, h.timing]) assert.equal(t.writes.length, 2);
  for (let i = 0; i < 60; i++) h.setHudCount('READY');
  for (const t of [h.combo, h.judge, h.timing]) assert.equal(t.writes.length, 2);
  h.setHudCount('4');
  assert.equal(h.combo.writes.length, 3);
  h.session.combo = 1;
  h.updateHudJudgment('GOOD', -3);
  h.setHudCount('READY');
  assert.equal(h.els.hudCombo.className, 'hud-combo count');
  assert.equal(h.els.hudJudge.textContent, '\u00a0');
  assert.equal(h.els.hudTiming.textContent, '\u00a0');
});

test('same judgment updates combo but not unchanged text, class or timing', () => {
  const h = make();
  h.session.combo = 1;
  h.updateHudJudgment('GOOD', -2);
  h.session.combo = 2;
  h.updateHudJudgment('GOOD', -3);
  assert.equal(h.session.hasJudged, true);
  assert.equal(h.combo.writes.length, 3);
  assert.equal(h.judge.writes.length, 2);
  assert.equal(h.timing.writes.length, 2);
  h.updateHudJudgment('GOOD', 2);
  assert.equal(h.els.hudTiming.textContent, '▼');
  assert.equal(h.els.hudTiming.className, 'hud-timing late');
  h.updateHudJudgment('GOOD', 0.5);
  assert.equal(h.els.hudTiming.textContent, '\u00a0');
  assert.equal(h.els.hudTiming.className, 'hud-timing');
});

test('hidden and judge-only modes clear stale arrows and preserve combo', () => {
  const h = make();
  h.updateHudJudgment('GOOD', -2);
  h.settings.badDisplay = 'off';
  h.session.combo = 2;
  h.updateHudJudgment('BAD', 80);
  assert.equal(h.els.hudJudge.textContent, '\u00a0');
  assert.equal(h.els.hudJudge.className, 'hud-judge');
  assert.equal(h.els.hudTiming.textContent, '\u00a0');
  assert.equal(h.els.hudCombo.textContent, '2');
  h.settings.goodDisplay = 'judge';
  h.updateHudJudgment('GOOD', -2);
  assert.equal(h.els.hudJudge.textContent, 'GOOD');
  assert.equal(h.els.hudTiming.textContent, '\u00a0');
  h.session.combo = 0;
  h.updateHudJudgment('MISS', 120);
  const count = h.combo.writes.length + h.judge.writes.length + h.timing.writes.length;
  h.updateHudJudgment('MISS', 120);
  assert.equal(h.combo.writes.length + h.judge.writes.length + h.timing.writes.length, count);
});

test('progress skips preparation, throttles updates and reaches 100% exactly once', () => {
  const h = make();
  for (const t of [-500, 0, 99, 100, 101, 199, 200, 250]) h.updateProgressBar(t, 250);
  assert.deepEqual(h.progress.writes, [['width', '40.00%'], ['width', '80.00%'], ['width', '100.00%']]);
  h.updateProgressBar(400, 250);
  assert.equal(h.progress.writes.length, 3);
  const retry = make();
  retry.updateProgressBar(100, 1000);
  assert.equal(retry.els.progressFill.style.width, '10.00%');
});

test('lit notes retain inset shadows only, without an external glow', () => {
  const rule = css.match(/\.cell\.lit-upper,\s*\.cell\.lit-judge\s*\{([^}]+)\}/);
  assert.ok(rule);
  const shadows = rule[1].match(/box-shadow:\s*([^;]+);/);
  assert.ok(shadows);
  assert.equal((shadows[1].match(/\binset\b/g) || []).length, 2);
  assert.doesNotMatch(shadows[1], /0 4px 14px/);
});
