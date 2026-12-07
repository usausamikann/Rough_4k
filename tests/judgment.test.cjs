'use strict';

// Run with: node --test tests/judgment.test.cjs
// Execute the actual functions in app.js with a synthetic audio clock and HUD.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function section(start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a);
  return source.slice(a, b);
}
const code = section('  function prepareJudgmentBoundaries(', '  // ===== サウンドエンジン')
  + section('  function processMissedNotes(', '  function finishSession(');
const instantiate = new Function('session', 'sound', 'settings', 'getAudioElapsedMs',
  'updateHudJudgment', 'LANE_COUNT', 'GOOD_WINDOW_MS', 'BAD_WINDOW_MS',
  code + '\nreturn {prepareJudgmentBoundaries,processMissedNotes,handleLanePress};');
function make(lanes) {
  const laneNotes = Array.from({length: 4}, (_, i) => (lanes[i] || []).map(timeMs => ({timeMs, judged: false})));
  const session = {chart: {laneNotes}, laneOwnerCursors: [0,0,0,0],
    counts: {good: 0, bad: 0, miss: 0}, combo: 0, maxCombo: 0,
    hitCount: 0, diffSumMs: 0, fastCount: 0, lateCount: 0, finished: false};
  let now = -1000;
  const log = [], settings = {offsetB: 0};
  const api = instantiate(session, {playKeySound() {}}, settings,
    () => now, (type, diff) => log.push({type, diff}), 4, 65, 120);
  api.prepareJudgmentBoundaries(laneNotes);
  return {session, notes: laneNotes, log, settings,
    press(t, lane = 0) { now = t; api.handleLanePress(lane); },
    advance(t) { now = t; api.processMissedNotes(now - settings.offsetB); }};
}
const eq = (a,b,msg) => assert.deepEqual(a,b,msg);
test('before midpoint belongs to earlier note', () => {
  const h = make([[1000,1100]]);
  h.press(1049);
  eq(h.log,[{type:'GOOD',diff:49}]);
});
test('exact midpoint belongs to later note; earlier miss precedes hit', () => {
  const h = make([[1000,1100]]);
  h.press(1050);
  eq(h.log,[{type:'MISS',diff:120},{type:'GOOD',diff:-50}]);
  eq(h.session.combo,1);
});
test('recover after missed note', () => {
  const h = make([[1000,1100]]);
  h.press(1090);
  eq(h.log,[{type:'MISS',diff:120},{type:'GOOD',diff:-10}]);
});
test('no fallback after a hit', () => {
  const h = make([[1000,1100]]);
  h.press(1000); h.press(1040);
  eq(h.session.counts,{good:1,bad:0,miss:0});
  eq(h.notes[0][1].judged,false);
  h.press(1090);
  eq(h.session.combo,2);
});
test('automatic miss at midpoint, exactly once', () => {
  const h = make([[1000,1100]]);
  h.advance(1049.999); eq(h.session.counts.miss,0);
  h.advance(1050); h.advance(1050);
  eq(h.session.counts.miss,1);
});
test('fractional midpoint', () => {
  const h = make([[1000,1100.5]]);
  h.advance(1050.249); eq(h.session.counts.miss,0);
  h.press(1050.25);
  eq(h.session.counts.miss,1);
  eq(h.log.at(-1).diff,-50.25);
});
test('midpoint equal to outer edge belongs to later note', () => {
  const h = make([[1000,1240]]);
  h.press(1120);
  eq(h.session.counts,{good:0,bad:1,miss:1});
  eq(h.log.at(-1).diff,-120);
});
test('isolated GOOD and BAD edges remain inclusive', () => {
  for (const [d,rank] of [[-121,null],[-120,'BAD'],[-65,'GOOD'],[0,'GOOD'],[65,'GOOD'],[65.001,'BAD'],[120,'BAD'],[120.001,'MISS']]) {
    const h = make([[1000]]);
    h.press(1000+d);
    eq(h.log[0]?.type ?? null,rank,'offset '+d);
  }
});
test('sparse gap and expiry do not transfer ownership prematurely', () => {
  const h = make([[1000,1500]]);
  h.advance(1120); eq(h.session.counts.miss,0);
  h.press(1120.01); eq(h.session.counts.miss,1);
  h.press(1250); eq(h.session.hitCount,0);
  h.press(1380); eq(h.session.counts.bad,1);
});
test('nonuniform spacing', () => {
  const h = make([[1000,1100,1500]]);
  h.press(1050); h.press(1220); h.press(1300);
  eq(h.session.hitCount,1);
  eq(h.notes[0][2].judged,false);
  h.press(1380); eq(h.session.hitCount,2);
});
test('multiple misses and final note resolved once', () => {
  const h = make([[1000,1100,1200,1300]]);
  h.press(1295);
  eq(h.session.counts,{good:1,bad:0,miss:3});
  eq(h.session.combo,1);
  h.advance(2000); eq(h.session.counts.miss,3);
});
test('independent lanes and chords', () => {
  const h = make([[1000,1100],[1000,1100]]);
  h.press(1000,0); h.press(1000,1); h.press(1090,0); h.press(1090,1);
  eq(h.session.combo,4);
  eq(h.session.counts.miss,0);
});
test('other lane miss before current hit', () => {
  const h = make([[1000,1100],[1000,1100]]);
  h.press(1000,0); h.press(1090,0);
  eq(h.session.counts,{good:2,bad:0,miss:1});
  eq(h.session.combo,1);
});
test('empty lanes and last note', () => {
  const h = make([[],[1000]]);
  h.press(1000,0); h.advance(1120);
  eq(h.session.counts.miss,0);
  h.advance(1120.01); h.advance(3000);
  eq(h.session.counts.miss,1);
});
test('offset applies to both ownership and expiry', () => {
  const h = make([[1000,1100]]);
  h.settings.offsetB=20; h.press(1070);
  eq(h.session.counts,{good:1,bad:0,miss:1});
  eq(h.log.at(-1).diff,-50);
});
test('fresh chart resets judgment', () => {
  const a=make([[1000,1100]]); a.press(1100);
  const b=make([[1000,1100]]); b.press(1000);
  eq(b.session.counts,{good:1,bad:0,miss:0});
});
test('timing statistics and combo unchanged', () => {
  const h=make([[1000,1400,1800]]);
  h.press(990); h.press(1470); h.press(1800.5);
  eq(h.session.counts,{good:2,bad:1,miss:0});
  eq([h.session.fastCount,h.session.lateCount,h.session.diffSumMs,h.session.maxCombo],[1,1,60.5,3]);
});
test('generated timelines have fixed boundaries across beats', () => {
  const genCode=section('  const GRID_ROWS','  // 判定幅')
    +section('  function mulberry32','  // ===== サウンドエンジン');
  const gen=new Function(genCode+'\nreturn generateChart;')();
  for(const bpm of [60,170,180,231,240]) for(const seed of [0,1,123456]){
    const c=gen(bpm,seed);
    let n=0;
    for(const lane of c.laneNotes) for(let i=0;i<lane.length;i++){
      n++;
      if(i+1<lane.length) assert.ok(lane[i].timeMs<lane[i].rightBoundaryMs && lane[i].rightBoundaryMs<lane[i+1].timeMs);
      else eq(lane[i].rightBoundaryMs,Infinity);
    }
    eq(n,c.totalNoteCount);
  }
});
