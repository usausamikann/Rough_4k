'use strict';
// node --test tests/scroll-speed.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
function section(start,end) {
  const a=source.indexOf(start), b=source.indexOf(end,a);
  assert.ok(a>=0 && b>a);
  return source.slice(a,b);
}
const chartCode=section('  const GRID_ROWS','  // 判定幅')
  +section('  function mulberry32','  // ===== サウンドエンジン');
const {generateChart,buildRenderTimeline}=new Function(chartCode+'\nreturn {generateChart,buildRenderTimeline};')();
test('every level preserves notes and exact integer spacing',()=>{
  for(const bpm of [60,120,180,200,231,240]) for(const seed of [0,1,123456]) {
    const chart=generateChart(bpm,seed);
    const before=JSON.stringify(chart.laneNotes);
    for(let k=1;k<=6;k++){
      const r=buildRenderTimeline(chart,k);
      assert.equal(r.steps.length,chart.totalBeats*4*k);
      for(let i=0;i<r.steps.length;i++){
        assert.equal(r.steps[i],i%k===0?chart.steps[i/k*4]:0);
      }
      for(let i=0;i<chart.totalSteps;i+=4){
        const t=i*chart.stepMs;
        assert.ok(Math.abs(t-i/4*k*r.stepMs)<1e-8);
      }
    }
    assert.equal(JSON.stringify(chart.laneNotes),before);
  }
});
test('default 4 rows uses original mask array and timing',()=>{
  const c=generateChart(173,42), r=buildRenderTimeline(c,4);
  assert.equal(r.steps,c.steps);
  assert.equal(r.stepMs,c.stepMs);
});
test('adjacent 16ths stay distinct even at level 1; chords remain chords',()=>{
  const chart={stepMs:15.625,totalBeats:1,totalSteps:16,steps:Uint8Array.from([1,0,0,0,2,0,0,0,12,0,0,0,8,0,0,0])};
  for(let k=1;k<=6;k++){
    const r=buildRenderTimeline(chart,k);
    assert.deepEqual([r.steps[0],r.steps[k],r.steps[2*k],r.steps[3*k]],[1,2,12,8]);
  }
});
test('lookahead at BPM240 is 719ms at level 2, 359ms at level 4',()=>{
  const c=generateChart(240,42);
  assert.equal(Math.round(23*buildRenderTimeline(c,2).stepMs),719);
  assert.equal(Math.round(23*buildRenderTimeline(c,4).stepMs),359);
});
test('old saved settings default to level 4; new values and bounds load',()=>{
  const code=section('  const GRID_ROWS','  function formatKeyCode');
  for(const [value,expected] of [[undefined,4],[1,1],[6,6],[0,1],[7,6],['invalid',4]]){
    const store={getItem:()=>JSON.stringify({bpm:220,colorHex:'#ffffff',scrollRows:value})};
    const s=new Function('localStorage',code+'\nreturn settings;')(store);
    assert.equal(s.scrollRows,expected);
    assert.equal(s.bpm,220);
    assert.equal(s.colorHex,'#ffffff');
  }
});
test('speed UI updates selection, arrows, saved setting, and BPM-dependent lookahead',()=>{
  const code=section('  function syncBpmUI(','  function syncOffsetUI(');
  const settings={bpm:240,scrollRows:4};
  const children=Array.from({length:6},(_,i)=>({dataset:{speed:String(i+1)},classList:{toggle(k,v){this[k]=v}},setAttribute(k,v){this[k]=v}}));
  const els={bpmInput:{},bpmRange:{},bpmMeta:{},speedMeta:{},speedLevels:{children},speedDown:{},speedUp:{}};
  let saved;
  const api=new Function('settings','els','clampInt','calcTotalBeats','saveSettings','GRID_ROWS','MIN_SCROLL_ROWS','MAX_SCROLL_ROWS','DEFAULT_SCROLL_ROWS',code+'\nreturn {syncSpeedUI,syncBpmUI};')(settings,els,(v,min,max,f)=>Number.isNaN(parseInt(v,10))?f:Math.max(min,Math.min(max,parseInt(v,10))),bpm=>2*bpm,()=>{saved={...settings}},24,1,6,4);
  api.syncSpeedUI(2);
  assert.equal(saved.scrollRows,2);
  assert.equal(children[1]['aria-pressed'],'true');
  assert.ok(els.speedMeta.textContent.includes('719ms'));
  api.syncBpmUI(120);
  assert.ok(els.speedMeta.textContent.includes('1438ms'));
  api.syncSpeedUI(1); assert.equal(els.speedDown.disabled,true);
  api.syncSpeedUI(6); assert.equal(els.speedUp.disabled,true);
  assert.equal(els.speedDown.disabled,false);
});
