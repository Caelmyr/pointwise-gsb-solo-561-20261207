import {enabledGroups} from './options.mjs';
import {readArchive} from './archive.mjs';
import {finished} from './workbench.mjs';

export const orderFormat='press-tokens-order-v1';
const uuid=()=>globalThis.crypto?.randomUUID?globalThis.crypto.randomUUID():`order-${Date.now()}-${Math.random().toString(16).slice(2)}`;

function checkLimits(maxBeats,maxFee){
  if(!Number.isInteger(maxBeats)||maxBeats<0)throw new Error('余拍上限无效');
  if(!Number.isInteger(maxFee)||maxFee<0)throw new Error('费用上限无效');
}

// 从当前实档出发，只枚举以后的真实拍；次序不同即不同路线，同拍两路已由 options 去重
export function planOrders(bench,maxBeats=8,maxFee=5){
  const actual=readArchive(bench);
  checkLimits(maxBeats,maxFee);
  const groups=new Map();
  const legalCache=new Map();
  const legal=marking=>{
    const key=marking.join(',');
    let options=legalCache.get(key);
    if(!options){options=enabledGroups(marking);legalCache.set(key,options);}
    return options;
  };
  const route=[];
  const walk=(marking,beats,fee)=>{
    if(finished({marking})){
      if(beats===0)return; // 已在实首成件，没有“以后的真实拍”可领
      const key=`${beats}|${fee}`;
      let group=groups.get(key);
      if(!group){group={beats,fee,count:0,firstSteps:new Map(),samples:[]};groups.set(key,group);}
      group.count++;
      const first=route[0].join('+');
      group.firstSteps.set(first,(group.firstSteps.get(first)??0)+1);
      if(group.samples.length<8)group.samples.push(route.map(keys=>[...keys]));
      return;
    }
    if(beats>=maxBeats)return;
    for(const option of legal(marking)){
      const nextFee=fee+option.fee;
      if(nextFee>maxFee)continue;
      route.push(option.group);
      walk(option.marking,beats+1,nextFee);
      route.pop();
    }
  };
  walk(actual.marking,0,0);
  const list=[...groups.values()]
    .map(group=>({beats:group.beats,fee:group.fee,count:group.count,
      firstSteps:[...group.firstSteps.entries()].map(([groupName,count])=>({group:groupName,count}))
        .sort((a,b)=>b.count-a.count),
      samples:group.samples}))
    .sort((a,b)=>a.beats-b.beats||a.fee-b.fee);
  for(const group of list)
    group.dominated=list.some(other=>other!==group&&other.beats<=group.beats&&other.fee<=group.fee);
  return {lot:actual.lot,maxBeats,maxFee,baseRows:actual.rows.length,baseFee:actual.fee,
    groups:list,totalRoutes:list.reduce((sum,group)=>sum+group.count,0)};
}

// 领单只登记限制，绝不写真拍
export function claimOrder(bench,{maxBeats=8,maxFee=5,id}={}){
  const plan=planOrders(bench,maxBeats,maxFee);
  if(plan.groups.length===0)throw new Error('当前预约没有可交的余方案，保实首并停下');
  return {format:orderFormat,id:id??uuid(),lot:plan.lot,
    baseRows:plan.baseRows,baseFee:plan.baseFee,maxBeats,maxFee,
    totalRoutes:plan.totalRoutes,groupCount:plan.groups.length,
    groups:plan.groups.map(group=>({beats:group.beats,fee:group.fee,count:group.count,dominated:group.dominated})),
    claimedAt:new Date().toISOString()};
}

export function readClaim(raw){
  if(raw?.format!==orderFormat||typeof raw.lot!=='string'||typeof raw.id!=='string')throw new Error('工单格式无效');
  checkLimits(raw.maxBeats,raw.maxFee);
  if(!Number.isInteger(raw.baseRows)||raw.baseRows<0||!Number.isInteger(raw.baseFee)||raw.baseFee<0)throw new Error('工单实首无效');
  if(!Array.isArray(raw.groups))throw new Error('工单组别无效');
  return raw;
}

// 限从已经实际做的拍和实费重算；不能交就抛错，调用方保留实首
export function recheckOrder(bench,claim){
  readClaim(claim);
  const actual=readArchive(bench);
  if(actual.lot!==claim.lot)throw new Error('工单与当前原档不是同一件，保实首并停下');
  const elapsedBeats=actual.rows.length-claim.baseRows;
  const elapsedFee=actual.fee-claim.baseFee;
  if(elapsedBeats<0||elapsedFee<0)throw new Error('实档退回了领单前的拍，保实首并停下');
  const remainBeats=claim.maxBeats-elapsedBeats;
  const remainFee=claim.maxFee-elapsedFee;
  if(remainBeats<0||remainFee<0)throw new Error('实做已超工单限制，保实首并停下');
  const plan=planOrders(actual,remainBeats,remainFee);
  if(plan.groups.length===0)throw new Error('当前预约或余方案已不能交，保实首并停下');
  return {plan,elapsedBeats,elapsedFee};
}
