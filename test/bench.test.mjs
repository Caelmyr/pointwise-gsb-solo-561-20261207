import assert from 'node:assert/strict';
import test from 'node:test';
import {caps,initial,oldCounts,validate} from '../src/stock.mjs';
import {actualPulse} from '../src/pulse.mjs';
import {commitPulse,finished,newBench} from '../src/workbench.mjs';
import {enabledGroups,feeFor} from '../src/options.mjs';
import {markCSV,readArchive} from '../src/archive.mjs';
import {gaugeCSV,readGauge,sites,trial} from '../src/receiver.mjs';

const fresh=()=>newBench('Fresh','PT-TEST');
const first=()=>commitPulse(fresh(),['L']);
const fast=[['L','Q'],['S','W'],['L','P'],['S','U'],['P']];
const slow=[['Q'],['L','V'],['Q','W'],['V','W'],['L','P'],['Q','P'],['V','W'],['P']];
const make=path=>path.reduce(commitPulse,first());
const ready=()=>make(slow);
const wetDry=()=>fast.slice(0,2).reduce(commitPulse,first()).marking;

test('stock / two independent true presets have three physical pieces and one seat',()=>{assert.deepEqual(initial('Fresh'),[3,0,0,0,0,0,1]);assert.deepEqual(initial('Primed'),[2,0,1,0,0,1,1]);});
test('stock / both old counters ignore the loaded and dusty distinction',()=>{assert.deepEqual(oldCounts(first().marking),[3,0,1]);assert.deepEqual(oldCounts(first().marking),oldCounts(initial('Primed')));});
test('stock / initial load returns independent mutable copies',()=>{const one=initial('Fresh');one[0]=0;assert.equal(initial('Fresh')[0],3);});
test('stock / invalid piece count and excess head capacity reject',()=>{assert.throws(()=>validate([1,0,0,0,0,0,1]),/三片/);assert.throws(()=>validate([1,2,0,0,0,0,1]),/容量/);assert.equal(caps[1],1);});
test('stock / unknown label cannot adopt an object prototype',()=>assert.throws(()=>initial('constructor'),/没有/));

test('pulse / full head can load and release in the same pulse',()=>assert.deepEqual(actualPulse(first().marking,['L','Q']).marking,[1,1,1,0,0,1,1]));
test('pulse / newly made dust cannot feed W in the same pulse',()=>assert.throws(()=>actualPulse(first().marking,['Q','W']),/dust/));
test('pulse / two independently legal routes cannot both use the sole seat',()=>{const m=wetDry();assert.equal(actualPulse(m,['P']).marking[4],1);assert.equal(actualPulse(m,['U']).marking[4],1);assert.throws(()=>actualPulse(m,['P','U']),/press/);});
test('pulse / V cannot read a seat that P consumes in the same pulse',()=>assert.throws(()=>actualPulse(wetDry(),['V','P']),/没留/));
test('pulse / inhibitor samples zero dust from real start and preserves new dust',()=>{const m=slow.slice(0,5).reduce(commitPulse,first()).marking;assert.deepEqual(actualPulse(m,['Q','P']).marking,[0,0,1,0,2,1,1]);});
test('pulse / wiping current dust does not turn P on during that pulse',()=>assert.throws(()=>actualPulse([0,0,0,1,2,1,1],['P','W']),/拍首 dust/));
test('pulse / a single pulse consumes true stock and validates final capacity',()=>assert.throws(()=>actualPulse(first().marking,['L']),/拍末 head/));
test('pulse / duplicate hardware and unknown or empty route rejected',()=>{for(const x of [['S','S'],['Z'],[]])assert.throws(()=>actualPulse(first().marking,x),/实体路/);});

test('options / availability lists real whole simultaneous groups',()=>{const codes=enabledGroups(first().marking).map(item=>item.group.join('+'));assert.ok(codes.includes('L+Q'));assert.ok(!codes.includes('Q+W'));});
test('options / returned fee uses selected real routes',()=>assert.equal(feeFor(['S','U']),3));
test('options / no alternate press allocation with one physical seat',()=>assert.ok(!enabledGroups(wetDry()).some(item=>item.group.join('+')==='P+U')));
test('options / preserves current physical marking on evaluation',()=>{const m=first().marking;enabledGroups(m);assert.deepEqual(m,[2,1,0,0,0,0,1]);});
test('options / minimal true remaining six-beat candidates need three units',()=>{
  let active=[{marking:first().marking,fee:0}];const completed=[];
  for(let i=0;i<6;i++){
    const next=[];
    for(const state of active)for(const option of enabledGroups(state.marking)){
      const fee=state.fee+option.fee;if(fee>3)continue;
      if(option.marking[4]===3&&option.marking[5]===0)completed.push(fee);
      else next.push({marking:option.marking,fee});
    }
    active=next;
  }
  assert.deepEqual(completed,[3,3,3,3,3,3]);
});

test('workbench / true first raw load is stored with one elapsed pulse',()=>{const b=first();assert.deepEqual(b.rows[0].keys,['L']);assert.equal(b.fee,0);});
test('workbench / same physical first goes to faster five-fee final',()=>{const t=make(fast);assert.equal(t.fee,5);assert.equal(t.rows.length,6);assert.ok(finished(t));});
test('workbench / same physical first goes through slow eight extra pulses',()=>{const t=ready();assert.equal(t.fee,0);assert.equal(t.rows.length,9);assert.ok(finished(t));});
test('workbench / rejected pulse preserves actual prefix',()=>{const before=first();assert.throws(()=>commitPulse(before,['L']),/超容量/);assert.equal(before.rows.length,1);});
test('workbench / genuine completed marking stops further pulse',()=>assert.throws(()=>commitPulse(ready(),['L']),/全部封好/));

test('receiver / native first head independently carries wet and physical seat',()=>assert.deepEqual(readGauge(ready(),'Level',0),{index:0,site:'Level',serial:'PT-LEVEL',lot:'PT-TEST',reading:{wet:1,press:1}}));
test('receiver / Level dust one allows true V+W then P',()=>assert.deepEqual(trial([0,1].map(i=>readGauge(ready(),'Level',i))),{status:'allowed',rows:[[0,0,0,1,2,0,1],[0,0,0,0,3,0,1]]}));
test('receiver / Drift real dust two leaves one and actually blocks P',()=>assert.deepEqual(trial([0,1].map(i=>readGauge(ready(),'Drift',i))),{status:'blocked',rows:[[0,0,0,1,2,1,1]],reason:'拍首 dust 仍有实标'}));
test('receiver / covered dust still leaves genuine first evidence',()=>{const rows=[0,1].map(i=>readGauge(ready(),'Blind',i));assert.equal(rows[0].reading.press,1);assert.equal(rows[1].reading.dust,null);assert.match(gaugeCSV(rows),/PT-TEST,Blind,PT-BLIND,1,,,\n/);assert.equal(trial(rows).status,'pending');});
test('receiver / same first values from mixed sites and unfinished source refuse',()=>{assert.deepEqual(sites,['Level','Drift','Blind']);assert.throws(()=>trial([readGauge(ready(),'Level',0),readGauge(ready(),'Blind',1)]),/混用/);assert.throws(()=>readGauge(first(),'Level',0),/先完成/);});

test('archive / exported genuine midway file can be reopened and completed',()=>{const mid=fast.slice(0,1).reduce(commitPulse,first());const reloaded=readArchive(JSON.parse(JSON.stringify(mid)));assert.deepEqual(fast.slice(1).reduce(commitPulse,reloaded),make(fast));});
test('archive / fabricated intermediate dust cannot become true by editing final marking',()=>{const raw=structuredClone(make(fast));raw.rows[1].after[5]=0;assert.throws(()=>readArchive(raw),/不符/);});
test('archive / recorded wrong fee fails replay',()=>assert.throws(()=>readArchive({...ready(),fee:1}),/不符/));
test('archive / wrong stock or absent work lot refuses true resume',()=>{assert.throws(()=>readArchive({...ready(),preset:'Primed'}),/不符|实标/);assert.throws(()=>readArchive({...ready(),lot:null}),/缺失/);});
test('archive / native output records exact joint group, marking, paid total',()=>assert.match(markCSV(make(fast)),/PT-TEST,2,L\+Q,1,1,1,0,0,1,1,0/));
