'use strict';
// node --test tests/chart-modes.test.cjs
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
function section(start,end){
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a);
  return source.slice(a,b);
}
const code=section('  const GRID_ROWS','  // 判定幅')+section('  function mulberry32','  // ===== サウンドエンジン');
const {PATTERN_POOL,MODE_POOLS,generateChart,popcount4,calcLeftRightDelta}=new Function(code+'\nreturn {PATTERN_POOL,MODE_POOLS,generateChart,popcount4,calcLeftRightDelta};')();
test('master pool keeps all 575 unique patterns without a density filter',()=>{
  assert.equal(PATTERN_POOL.length,575);
  assert.equal(new Set(PATTERN_POOL.map(p=>p.steps.join(','))).size,575);
  assert.equal(PATTERN_POOL.filter(p=>p.kind==='16th').length,454);
  assert.equal(PATTERN_POOL.filter(p=>p.kind==='8th').length,121);
  assert.equal(Math.max(...PATTERN_POOL.map(p=>p.density)),2);
});
test('each mode selects exactly the requested pool',()=>{
  const specs=[['practice-8-beat',p=>p.kind==='8th',121],['super-light',p=>p.density>=1&&p.density<=1.125,144],['light',p=>p.density>=1.125&&p.density<=1.25,228]];
  for(const [mode,predicate,count] of specs){
    assert.equal(MODE_POOLS[mode].length,count);
    assert.deepEqual(MODE_POOLS[mode],PATTERN_POOL.filter(predicate));
  }
  assert.equal(Math.max(...MODE_POOLS['practice-8-beat'].map(p=>p.density)),2);
});
test('all pools are mirror symmetric and every ending mask has a legal continuation',()=>{
  const mirror=m=>((m&1)<<3)|((m&2)<<1)|((m&4)>>1)|((m&8)>>3);
  for(const pool of Object.values(MODE_POOLS)){
    const keys=new Set(pool.map(p=>p.steps.join(',')));
    for(const p of pool){
      assert.ok(keys.has(p.steps.map(mirror).join(',')));
      for(let sum=-8;sum<=8;sum++){
        assert.ok(pool.some(q=>(p.steps[3]&q.steps[0])===0&&Math.abs(sum+q.delta)<=8));
      }
    }
  }
});
test('generated charts obey selected mode, adjacent-note and rolling balance rules',()=>{
  for(const mode of Object.keys(MODE_POOLS)){
    const keys=new Set(MODE_POOLS[mode].map(p=>p.steps.join(',')));
    for(const bpm of [60,160,180,240]) for(let seed=0;seed<40;seed++){
      const c=generateChart(bpm,seed,mode);
      assert.equal(c.mode,mode);
      let previous=0,total=0;
      const deltas=[];
      for(let beat=0;beat<c.totalBeats;beat++){
        const p=Array.from({length:4},(_,i)=>c.steps[beat*16+i*4]);
        assert.ok(keys.has(p.join(',')));
        for(const m of p){
          assert.equal(m&previous,0);
          previous=m;
          total+=popcount4(m);
        }
        deltas.push(calcLeftRightDelta(p));
        assert.ok(Math.abs(deltas.slice(-8).reduce((a,b)=>a+b,0))<=8);
      }
      assert.equal(total,c.totalNoteCount);
      assert.equal(total,c.laneNotes.reduce((n,l)=>n+l.length,0));
      if(mode==='super-light') assert.equal(total,c.totalBeats*4);
      if(mode==='light') assert.equal(total,c.totalBeats*5);
    }
  }
});
test('same mode BPM and seed reproduce the same chart; invalid mode falls back',()=>{
  for(const mode of Object.keys(MODE_POOLS)){
    const a=generateChart(173,42,mode), b=generateChart(173,42,mode);
    assert.deepEqual(a.steps,b.steps);
    assert.deepEqual(a.laneNotes,b.laneNotes);
  }
  const c=generateChart(173,42);
  assert.equal(c.mode,'light');
  assert.deepEqual(c.steps,generateChart(173,42,'__proto__').steps);
});
test('old settings migrate to Light and mode selection persists',()=>{
  const settingsCode=section('  const GRID_ROWS','  function formatKeyCode');
  for(const [mode,expected] of [[undefined,'light'],['practice-8-beat','practice-8-beat'],['super-light','super-light'],['light','light'],['invalid','light']]){
    const store={getItem:()=>JSON.stringify({mode,bpm:160,scrollRows:3})};
    const s=new Function('localStorage',settingsCode+'\nreturn settings;')(store);
    assert.equal(s.mode,expected);
    assert.equal(s.bpm,160);
    assert.equal(s.scrollRows,3);
  }
  const modeCode=section('  function syncModeUI(','  function syncBpmUI(');
  const settings={mode:'light'},els={chartMode:{}};
  let saved;
  const sync=new Function('settings','els','enumOr','MODE_IDS','DEFAULT_MODE','saveSettings',modeCode+'\nreturn syncModeUI;')(settings,els,(v,a,f)=>a.includes(v)?v:f,Object.keys(MODE_POOLS),'light',()=>{saved=settings.mode});
  sync('practice-8-beat');
  assert.equal(saved,'practice-8-beat');
  assert.equal(els.chartMode.value,'practice-8-beat');
  sync('invalid');
  assert.equal(saved,'light');
});
