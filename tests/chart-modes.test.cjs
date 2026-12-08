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
const {PATTERN_POOL,PRACTICE_POOL,DENSITY_POOLS,DENSITY_INDEX,MODE_DENSITY_WEIGHTS,MODE_IDS,densityTargets,chooseDensityPattern,generateChart,popcount4,calcLeftRightDelta}=new Function(code+'\nreturn {PATTERN_POOL,PRACTICE_POOL,DENSITY_POOLS,DENSITY_INDEX,MODE_DENSITY_WEIGHTS,MODE_IDS,densityTargets,chooseDensityPattern,generateChart,popcount4,calcLeftRightDelta};')();
test('master pool keeps all 575 unique patterns without a density filter',()=>{
  assert.equal(PATTERN_POOL.length,575);
  assert.equal(new Set(PATTERN_POOL.map(p=>p.steps.join(','))).size,575);
  assert.equal(PATTERN_POOL.filter(p=>p.kind==='16th').length,454);
  assert.equal(PATTERN_POOL.filter(p=>p.kind==='8th').length,121);
  assert.equal(Math.max(...PATTERN_POOL.map(p=>p.density)),2);
});
test('density groups cover all patterns and practice remains eighth-only',()=>{
  assert.deepEqual(DENSITY_POOLS.map(p=>p.length),[144,228,148,44,11]);
  assert.deepEqual(PRACTICE_POOL,PATTERN_POOL.filter(p=>p.kind==='8th'));
  assert.equal(PRACTICE_POOL.length,121);
  for(let i=0;i<5;i++) assert.deepEqual(DENSITY_POOLS[i],PATTERN_POOL.filter(p=>p.density===1+i/4));
  assert.deepEqual(MODE_DENSITY_WEIGHTS['super-light'],[83,12,3,1,1]);
  assert.deepEqual(MODE_DENSITY_WEIGHTS.light,[55,25,12,6,2]);
});
test('index is exact and mirror symmetric; legal continuation always exists',()=>{
  const mirror=m=>((m&1)<<3)|((m&2)<<1)|((m&4)>>1)|((m&8)>>3);
  for(const pool of [...DENSITY_POOLS,PRACTICE_POOL]){
    const keys=new Set(pool.map(p=>p.steps.join(',')));
    for(const p of pool) assert.ok(keys.has(p.steps.map(mirror).join(',')));
  }
  for(let prev=0;prev<16;prev++) for(let i=0;i<5;i++){
    assert.deepEqual(DENSITY_INDEX[prev][i],DENSITY_POOLS[i].filter(p=>(prev&p.steps[0])===0));
  }
  for(const prev of new Set(PATTERN_POOL.map(p=>p.steps[3]))) for(let sum=-8;sum<=8;sum++){
    assert.ok(DENSITY_INDEX[prev].some(pool=>pool.some(p=>Math.abs(sum+p.delta)<=8)));
  }
});
test('largest remainder quotas match the beat count and requested mean for all BPMs',()=>{
  assert.deepEqual(densityTargets(360,MODE_DENSITY_WEIGHTS['super-light']),[299,43,11,4,3]);
  assert.deepEqual(densityTargets(360,MODE_DENSITY_WEIGHTS.light),[198,90,43,22,7]);
  for(let bpm=60;bpm<=240;bpm++){
    const beats=Math.round(bpm*2/4)*4;
    for(const [mode,w] of Object.entries(MODE_DENSITY_WEIGHTS)){
      const targets=densityTargets(beats,w);
      assert.equal(targets.reduce((a,b)=>a+b,0),beats);
      const mean=targets.reduce((s,n,i)=>s+n*(1+i/4),0)/beats;
      assert.ok(mode==='super-light'?mean>=1&&mean<=1.125:mean>=1.125&&mean<=1.25);
    }
  }
});
test('weighted draw skips exhausted and illegal tiers and fallback preserves both hard constraints',()=>{
  const remaining=[0,0,0,2,0];
  const p=chooseDensityPattern(12,8,remaining,()=>0);
  assert.ok((p.steps[0]&12)===0&&Math.abs(8+p.delta)<=8);
  assert.ok(p.density===1.5||p.density===2);
  assert.equal(remaining[3],2);
  assert.equal(remaining.reduce((a,b)=>a+b,0),1);
  const next=chooseDensityPattern(0,0,remaining,()=>0);
  assert.equal(next.density,1.75);
  assert.equal(remaining[3],1);
  const quota=[1,0,0,0,0];
  assert.equal(chooseDensityPattern(0,0,quota,()=>0.999999).density,1);
  assert.equal(quota[0],0);
});
test('generated charts obey mode, adjacent-note and rolling balance rules and density quotas',()=>{
  for(const mode of MODE_IDS){
    const pool=mode==='practice-8-beat'?PRACTICE_POOL:PATTERN_POOL;
    const keys=new Set(pool.map(p=>p.steps.join(',')));
    for(const bpm of [60,160,180,240]) for(let seed=0;seed<100;seed++){
      const c=generateChart(bpm,seed,mode);
      assert.equal(c.mode,mode);
      let previous=0,total=0;
      const deltas=[],actual=[0,0,0,0,0];
      for(let beat=0;beat<c.totalBeats;beat++){
        const p=Array.from({length:4},(_,i)=>c.steps[beat*16+i*4]);
        assert.ok(keys.has(p.join(',')));
        let n=0;
        for(const m of p){
          assert.equal(m&previous,0);
          previous=m;
          n+=popcount4(m);
        }
        actual[n-4]++;
        total+=n;
        deltas.push(calcLeftRightDelta(p));
        assert.ok(Math.abs(deltas.slice(-8).reduce((a,b)=>a+b,0))<=8);
      }
      assert.equal(total,c.totalNoteCount);
      assert.equal(total,c.laneNotes.reduce((n,l)=>n+l.length,0));
      if(mode!=='practice-8-beat'){
        const density=total/(4*c.totalBeats);
        assert.ok(mode==='super-light'?density>=1&&density<=1.125:density>=1.125&&density<=1.25);
        // この固定シード集合ではフォールバックなし、全5階級の目標数と一致。
        assert.deepEqual(actual,densityTargets(c.totalBeats,MODE_DENSITY_WEIGHTS[mode]));
      }
    }
  }
});
test('same mode BPM and seed reproduce the same chart; invalid mode falls back',()=>{
  for(const mode of MODE_IDS){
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
  const sync=new Function('settings','els','enumOr','MODE_IDS','DEFAULT_MODE','saveSettings',modeCode+'\nreturn syncModeUI;')(settings,els,(v,a,f)=>a.includes(v)?v:f,MODE_IDS,'light',()=>{saved=settings.mode});
  sync('practice-8-beat');
  assert.equal(saved,'practice-8-beat');
  assert.equal(els.chartMode.value,'practice-8-beat');
  sync('invalid');
  assert.equal(saved,'light');
});
