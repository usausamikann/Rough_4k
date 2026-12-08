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
  const settings={bpm:240,scrollRows:4,suddenRows:0,hiddenRows:0};
  const children=Array.from({length:6},(_,i)=>({dataset:{speed:String(i+1)},classList:{toggle(k,v){this[k]=v}},setAttribute(k,v){this[k]=v}}));
  const els={bpmInput:{},bpmRange:{style:{setProperty(){}}},bpmMeta:{},lookaheadValue:{},speedLevels:{children},speedDown:{},speedUp:{}};
  let saved;
  const api=new Function('settings','els','clampInt','calcTotalBeats','saveSettings','GRID_ROWS','MIN_SCROLL_ROWS','MAX_SCROLL_ROWS','DEFAULT_SCROLL_ROWS',code+'\nreturn {syncSpeedUI,syncBpmUI};')(settings,els,(v,min,max,f)=>Number.isNaN(parseInt(v,10))?f:Math.max(min,Math.min(max,parseInt(v,10))),bpm=>2*bpm,()=>{saved={...settings}},24,1,6,4);
  api.syncSpeedUI(2);
  assert.equal(saved.scrollRows,2);
  assert.equal(children[1]['aria-pressed'],'true');
  assert.equal(els.lookaheadValue.textContent, '719ms');
  api.syncBpmUI(120);
  assert.equal(els.lookaheadValue.textContent, '1438ms');
  api.syncSpeedUI(1); assert.equal(els.speedDown.disabled,true);
  api.syncSpeedUI(6); assert.equal(els.speedUp.disabled,true);
  assert.equal(els.speedDown.disabled,false);
});

test('sudden settings migrate, persist, and clamp to 0–18 rows',()=>{
  const code=section('  const GRID_ROWS','  function formatKeyCode');
  for(const [value,expected] of [[undefined,0],[0,0],[6,6],[18,18],[-1,0],[23,18],['invalid',0]]){
    const store={getItem:()=>JSON.stringify({bpm:220,scrollRows:2,suddenRows:value})};
    const s=new Function('localStorage',code+'\nreturn settings;')(store);
    assert.equal(s.suddenRows,expected);
    assert.equal(s.scrollRows,2);
  }
});
test('single lookahead value updates for BPM, speed, and sudden cover',()=>{
  const code=section('  function syncBpmUI(','  function syncOffsetUI(');
  const settings={bpm:240,scrollRows:4,suddenRows:0,hiddenRows:0};
  const children=Array.from({length:6},(_,i)=>({dataset:{speed:String(i+1)},classList:{toggle(){}},setAttribute(){}}));
  const range=()=>({style:{setProperty(k,v){this[k]=v}},setAttribute(k,v){this[k]=v}});
  const els={bpmInput:{},bpmRange:range(),bpmMeta:{},lookaheadValue:{},speedLevels:{children},speedDown:{},speedUp:{},suddenRange:range(),suddenValue:{},hiddenRange:range(),hiddenValue:{}};
  let saved;
  const clampInt=(v,min,max,f)=>Number.isNaN(parseInt(v,10))?f:Math.max(min,Math.min(max,parseInt(v,10)));
  const api=new Function('settings','els','clampInt','calcTotalBeats','saveSettings','GRID_ROWS','MIN_SCROLL_ROWS','MAX_SCROLL_ROWS','DEFAULT_SCROLL_ROWS','MAX_COVER_ROWS','DEFAULT_SUDDEN_ROWS','DEFAULT_HIDDEN_ROWS',code+'\nreturn {syncBpmUI,syncSpeedUI,syncSuddenUI,syncHiddenUI};')(settings,els,clampInt,bpm=>2*bpm,()=>{saved={...settings}},24,1,6,4,18,0,0);
  api.syncBpmUI(240);
  assert.equal(els.lookaheadValue.textContent,'359ms');
  assert.equal(els.bpmMeta.textContent,'480拍（約 2:00）');
  assert.equal(els.bpmRange.style['--range-progress'],'1');
  api.syncSpeedUI(2);
  assert.equal(els.lookaheadValue.textContent,'719ms');
  api.syncSuddenUI(6);
  assert.equal(els.lookaheadValue.textContent,'531ms');
  assert.equal(els.suddenValue.textContent,'6行');
  assert.equal(els.suddenRange['aria-valuetext'],'6行');
  assert.equal(els.suddenRange.style['--range-progress'],String(6/18));
  assert.equal(els.hiddenRange.style['--range-progress'],'0');
  assert.equal(saved.suddenRows,6);
  api.syncBpmUI(120);
  assert.equal(els.lookaheadValue.textContent,'1063ms');
  assert.equal(els.bpmRange.style['--range-progress'],String(1/3));
  api.syncSuddenUI(999);
  assert.equal(saved.suddenRows,18);
  assert.equal(els.lookaheadValue.textContent,'313ms');
  assert.equal(els.suddenRange.style['--range-progress'],'1');
  assert.equal(els.hiddenRange.max,0);
  assert.equal(els.hiddenRange.style['--range-progress'],'0');
  api.syncSuddenUI(-1);
  assert.equal(saved.suddenRows,0);
  assert.equal(els.lookaheadValue.textContent,'1438ms');
  api.syncHiddenUI(6);
  assert.equal(els.lookaheadValue.textContent,'1063ms');
  assert.equal(saved.hiddenRows,6);
  assert.equal(els.hiddenValue.textContent,'6行');
  assert.equal(els.suddenRange.max,12);
  api.syncSuddenUI(999);
  assert.equal(saved.suddenRows,12);
  assert.equal(els.lookaheadValue.textContent,'313ms');
  assert.equal(els.hiddenRange.max,6);
  assert.equal(els.hiddenRange.style['--range-progress'],'1');
  assert.equal(els.suddenRange.style['--range-progress'],'1');
  api.syncHiddenUI(999);
  assert.equal(saved.hiddenRows,6);
  api.syncHiddenUI(0);
  assert.equal(els.suddenRange.max,18);
  assert.equal(els.suddenRange.style['--range-progress'],String(12/18));
  assert.equal(els.hiddenRange.style['--range-progress'],'0');
  assert.equal(els.lookaheadValue.textContent,'688ms');
});
test('covered cells receive no frame updates; visible grid and judge row stay identical',()=>{
  const code=section('  function clearGridVisual(','  function setHudCount(');
  function make(h){
    const session={suddenRows:h,hiddenRows:0,judgeRow:23,renderTimeline:{steps:Uint8Array.from({length:64},(_,i)=>i%4===0?1<<((i/4)%4):0)}};
    const gridCells=Array.from({length:24},()=>Array.from({length:4},()=>({className:''})));
    const renderedMasks=new Uint8Array(24);
    const api=new Function('session','gridCells','renderedMasks','GRID_ROWS','LANE_COUNT',code+'\nreturn {clearGridVisual,renderGridAtStep};')(session,gridCells,renderedMasks,24,4);
    api.clearGridVisual();
    return {api,gridCells,renderedMasks};
  }
  for(const h of [0,1,6,18]){
    const full=make(0), covered=make(h);
    for(const step of [-23,-17,-5,0,1,4,8,62,64]){
      full.api.renderGridAtStep(step);
      covered.api.renderGridAtStep(step);
      for(let row=0;row<24;row++){
        if(row<h){
          assert.equal(covered.renderedMasks[row],0);
          for(const cell of covered.gridCells[row]) assert.equal(cell.className,'cell');
        }else{
          assert.equal(covered.renderedMasks[row],full.renderedMasks[row]);
          assert.deepEqual(covered.gridCells[row],full.gridCells[row]);
        }
      }
    }
  }
});

test('hidden setting migrates and combined covers keep six rows visible',()=>{
  const code=section('  const GRID_ROWS','  function formatKeyCode');
  for(const [sudden,hidden,s,h] of [[undefined,undefined,0,0],[6,undefined,6,0],[6,4,6,4],[6,18,6,12],[18,9,18,0],[0,99,0,18],[5,-1,5,0],[3,'bad',3,0]]){
    const store={getItem:()=>JSON.stringify({suddenRows:sudden,hiddenRows:hidden})};
    const settings=new Function('localStorage',code+'\nreturn settings;')(store);
    assert.equal(settings.suddenRows,s);
    assert.equal(settings.hiddenRows,h);
    assert.ok(24-s-h>=6);
  }
});
test('raised judge row preserves exact current step, spacing, and masked rows',()=>{
  const code=section('  function clearGridVisual(','  function setHudCount(');
  const steps=Uint8Array.from({length:72},(_,i)=>i%4===0?1<<((i/4)%4):0);
  for(let sudden=0;sudden<=18;sudden++) for(let hidden=0;hidden<=18-sudden;hidden++){
    const judgeRow=23-hidden;
    const session={suddenRows:sudden,hiddenRows:hidden,judgeRow,renderTimeline:{steps}};
    const gridCells=Array.from({length:24},()=>Array.from({length:4},()=>({className:''})));
    const renderedMasks=new Uint8Array(24);
    const api=new Function('session','gridCells','renderedMasks','GRID_ROWS','LANE_COUNT',code+'\nreturn {clearGridVisual,renderGridAtStep};')(session,gridCells,renderedMasks,24,4);
    api.clearGridVisual();
    for(const currentStep of [-23,-1,0,1,4,8,68,71,72]){
      api.renderGridAtStep(currentStep);
      for(let row=0;row<24;row++){
        const i=currentStep+judgeRow-row;
        const mask=row>=sudden&&row<=judgeRow&&i>=0&&i<steps.length?steps[i]:0;
        assert.equal(renderedMasks[row],mask);
        for(let lane=0;lane<4;lane++){
          const lit=!!(mask&(1<<lane));
          const expected=row===judgeRow?(lit?'cell judge-row lit-judge':'cell judge-row'):(lit?'cell lit-upper':'cell');
          assert.equal(gridCells[row][lane].className,expected);
        }
      }
    }
    // Restart with no cover and confirm the old judge line is reset.
    session.suddenRows=0; session.hiddenRows=0; session.judgeRow=23;
    api.clearGridVisual();
    for(let row=0;row<24;row++) for(const cell of gridCells[row]){
      assert.equal(cell.className,row===23?'cell judge-row':'cell');
    }
  }
});

test('range fill clamps endpoints and handles a zero-width range',()=>{
  const code=section('  function syncRangeFill(','  // 最上可視行');
  const sync=new Function(code+'\nreturn syncRangeFill;')();
  const range={style:{setProperty(k,v){this[k]=v}}};
  for(const [v,min,max,expected] of [[60,60,240,0],[160,60,240,100/180],[240,60,240,1],[-1,0,18,0],[99,0,18,1],[0,0,0,0]]){
    sync(range,v,min,max);
    assert.equal(range.style['--range-progress'],String(expected));
  }
});
