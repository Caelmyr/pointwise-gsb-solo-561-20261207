import assert from 'node:assert/strict';
import test from 'node:test';
import {commitPulse, finished, newBench} from '../src/workbench.mjs';
import {readArchive, detailCSV} from '../src/archive.mjs';
import {claimOrder, planOrders, recheckOrder, readClaim} from '../src/orders.mjs';
import {continueVoucher, firstHead, readVoucher, recordTrial, runLocalTrial, ticketCSV, verifyTicket, voucherFormat} from '../src/voucher.mjs';
import {sites} from '../src/receiver.mjs';

const freshWithL=()=>commitPulse(newBench('Fresh','PT-FLOW'),['L']);
const fast=[['L','Q'],['S','W'],['L','P'],['S','U'],['P']];
const slow=[['Q'],['L','V'],['Q','W'],['V','W'],['L','P'],['Q','P'],['V','W'],['P']];
const make=(bench,path)=>path.reduce(commitPulse,bench);

test('orders / default limits yield fifteen groups and 7294 distinct ordered routes',()=>{
  const plan=planOrders(freshWithL());
  assert.equal(plan.groups.length,15);
  assert.equal(plan.totalRoutes,7294);
  const count=(b,f)=>plan.groups.find(g=>g.beats===b&&g.fee===f)?.count??0;
  assert.deepEqual([count(5,5),count(6,3),count(7,1),count(8,0)],[3,6,3,36]);
  assert.equal(count(6,2),0);
});

test('orders / only four groups are non-dominated, and first steps are reachable',()=>{
  const plan=planOrders(freshWithL());
  const frontier=plan.groups.filter(g=>!g.dominated).map(g=>[g.beats,g.fee]);
  assert.deepEqual(frontier,[[5,5],[6,3],[7,1],[8,0]]);
  for(const group of plan.groups){
    const sum=group.firstSteps.reduce((s,step)=>s+step.count,0);
    assert.equal(sum,group.count);
    assert.ok(group.firstSteps.length>=1);
  }
});

test('orders / tighter limits recompute only future real pulses and fees',()=>{
  const plan=planOrders(freshWithL(),6,3);
  assert.deepEqual(plan.groups.map(g=>[g.beats,g.fee,g.count]),[[6,3,6]]);
  assert.equal(planOrders(freshWithL(),6,2).groups.length,0);
});

test('orders / claim writes no pulse and survives a JSON round trip',()=>{
  const bench=freshWithL();
  const claim=claimOrder(bench);
  assert.equal(claim.groupCount,15);
  assert.equal(claim.totalRoutes,7294);
  assert.deepEqual(readClaim(JSON.parse(JSON.stringify(claim))),claim);
  assert.equal(bench.rows.length,1);
  assert.equal(bench.fee,0);
});

test('orders / recheck follows real pulses; impossible reservation keeps the true prefix and stops',()=>{
  const bench=make(freshWithL(),fast.slice(0,1));
  const claim=claimOrder(freshWithL(),{maxBeats:8,maxFee:5});
  const result=recheckOrder(bench,claim);
  assert.equal(result.elapsedBeats,1);
  assert.equal(result.elapsedFee,0);
  assert.ok(result.plan.totalRoutes>0);
  const tight=claimOrder(freshWithL(),{maxBeats:8,maxFee:0});
  const afterTwo=make(freshWithL(),fast.slice(0,2));
  assert.throws(()=>recheckOrder(afterTwo,tight),/超工单限制|不能交/);
  assert.equal(afterTwo.rows.length,3);
  const finishedBench=make(freshWithL(),fast);
  assert.ok(finished(finishedBench));
  assert.throws(()=>claimOrder(finishedBench,{maxBeats:8,maxFee:5}),/没有可交/);
});

test('orders / different lot cannot drive a claimed order',()=>{
  const claim=claimOrder(freshWithL());
  const other=commitPulse(newBench('Fresh','PT-OTHER'),['L']);
  assert.throws(()=>recheckOrder(other,claim),/同一件/);
});

test('flow / fast representative is a real five-beat five-fee completion',()=>{
  const done=make(freshWithL(),fast);
  assert.equal(done.rows.length-1,5);
  assert.equal(done.fee,5);
  assert.ok(finished(done));
  assert.deepEqual(done.marking,[0,0,0,0,3,0,1]);
});

test('flow / fixed zero-fee route takes eight more beats and finishes with three packs',()=>{
  const done=make(freshWithL(),slow);
  assert.equal(done.rows.length-1,8);
  assert.equal(done.fee,0);
  assert.ok(finished(done));
  assert.deepEqual(slow.slice(-2),[['V','W'],['P']]);
});

test('flow / two routes claimed from one first archive then split into half archives',()=>{
  const first=freshWithL();
  const fastHalf=make(first,fast.slice(0,2));
  const slowHalf=make(first,[slow[0]]);
  assert.notDeepEqual(fastHalf.rows[1].keys,slowHalf.rows[1].keys);
  const fastReload=readArchive(JSON.parse(JSON.stringify(fastHalf)));
  const slowReload=readArchive(JSON.parse(JSON.stringify(slowHalf)));
  assert.ok(finished(make(fastReload,fast.slice(2))));
  assert.ok(finished(make(slowReload,slow.slice(1))));
});

test('archive / detail csv carries before, take, give, after seven marks plus version and fee',()=>{
  const csv=detailCSV(make(freshWithL(),fast.slice(0,1)));
  const lines=csv.trim().split('\n');
  assert.equal(lines.length,3);
  const header=lines[0].split(',');
  assert.deepEqual(header.slice(0,4),['lot','version','beat','routes']);
  assert.deepEqual(header.filter(h=>h.startsWith('before_')),['before_raw','before_head','before_wet','before_dry','before_packed','before_dust','before_press']);
  const row=lines[2].split(',');
  assert.deepEqual(row.slice(0,4),['PT-FLOW','press-tokens-work-v1','2','L+Q']);
  const idx=name=>header.indexOf(name);
  assert.equal(row[idx('before_dust')],'0');
  assert.equal(row[idx('take_head')],'1');
  assert.equal(row[idx('give_wet')],'1');
  assert.equal(row[idx('give_dust')],'1');
  assert.equal(row[idx('after_wet')],'1');
  assert.equal(row[idx('pulse_fee')],'0');
  assert.equal(row[idx('total_fee')],'0');
});

test('voucher / first head is a downloadable half voucher and second head continues it',()=>{
  const done=make(freshWithL(),slow);
  const half=firstHead(done,'Level');
  assert.equal(half.format,voucherFormat);
  assert.deepEqual(half.firstHead,{wet:1,press:1});
  assert.equal(half.disposition,'待补第二头');
  readVoucher(JSON.parse(JSON.stringify(half)));
  const full=continueVoucher(half,done);
  assert.deepEqual(full.secondHead,{dust:1});
  assert.equal(full.disposition,null);
});

test('voucher / level accepts V+W then P; drift blocks P and rolls back; blind stays pending',()=>{
  const done=make(freshWithL(),slow);
  for(const [site,expect] of [['Level','allowed'],['Drift','blocked'],['Blind','pending']]){
    const half=firstHead(done,site);
    const full=continueVoucher(half,done);
    const outcome=runLocalTrial(full);
    assert.equal(outcome.status,expect);
    if(site==='Level')assert.deepEqual(outcome.markings,[[0,0,0,1,2,0,1],[0,0,0,0,3,0,1]]);
    if(site==='Drift'){assert.deepEqual(outcome.markings,[[0,0,0,1,2,1,1]]);assert.match(outcome.reason,/dust/);}
    if(site==='Blind')assert.equal(full.disposition,'待补');
  }
  const drift=continueVoucher(firstHead(done,'Drift'),done);
  const blocked=recordTrial(drift);
  assert.match(blocked.disposition,/P 被拒后退/);
  assert.equal(blocked.secondHead.dust,2);
});

test('voucher / verify rejects reseal, station swap, edited dust and fake-covered zero',()=>{
  const done=make(freshWithL(),slow);
  const full=recordTrial(continueVoucher(firstHead(done,'Level'),done));
  assert.doesNotThrow(()=>verifyTicket(full,done));
  const otherSource=structuredClone(done);otherSource.lot='PT-OTHER';
  assert.throws(()=>verifyTicket(full,otherSource),/换原封/);
  const swapped=structuredClone(full);swapped.site='Drift';
  assert.throws(()=>verifyTicket(swapped,done),/换站移用/);
  const edited=structuredClone(full);edited.secondHead={dust:0};
  assert.throws(()=>verifyTicket(edited,done),/改尘/);
  const blind=continueVoucher(firstHead(done,'Blind'),done);
  const fakeZero=structuredClone(blind);fakeZero.secondHead={dust:0};
  assert.throws(()=>verifyTicket(fakeZero,done),/补/);
  assert.throws(()=>verifyTicket(blind,done),/实罩/);
});

test('voucher / ticket csv keeps the same source seal and both local heads',()=>{
  const done=make(freshWithL(),slow);
  const full=continueVoucher(firstHead(done,'Drift'),done);
  const csv=ticketCSV(full);
  assert.match(csv,/PT-FLOW,Drift,PT-DRIFT,1,1,1,,/);
  assert.match(csv,/PT-FLOW,Drift,PT-DRIFT,2,,,2,/);
  assert.deepEqual(sites,['Level','Drift','Blind']);
});
