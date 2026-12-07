import {readGauge, siteSpecs} from './receiver.mjs';
import {readArchive} from './archive.mjs';
import {actualPulse} from './pulse.mjs';
import {finished} from './workbench.mjs';

export const voucherFormat='press-tokens-voucher-v1';
const uuid=()=>globalThis.crypto?.randomUUID?globalThis.crypto.randomUUID():`voucher-${Date.now()}-${Math.random().toString(16).slice(2)}`;

function checkSite(site){
  if(!Object.hasOwn(siteSpecs,site))throw new Error('找不到这处隔离台');
}

// 第一头：真读当地湿一片、压座一只，并下载半档（独立可打开的 JSON）
export function firstHead(source,site,id){
  const actual=readArchive(source);
  checkSite(site);
  if(!finished(actual))throw new Error('请先完成真实出件');
  const gauge=readGauge(actual,site,0);
  return {format:voucherFormat,id:id??uuid(),lot:actual.lot,site,serial:siteSpecs[site].serial,
    firstHead:gauge.reading,secondHead:null,trials:[],disposition:'待补第二头'};
}

// 到独立页面续第二头：Level/Drift 读到真尘，Blind 实罩返回缺读且保持待补
export function continueVoucher(voucher,source){
  readVoucher(voucher);
  if(voucher.secondHead)throw new Error('第二头已实读');
  const actual=readArchive(source);
  if(actual.lot!==voucher.lot)throw new Error('换源封：这件原档与半档不是同一实际源封');
  const gauge=readGauge(actual,voucher.site,1);
  return {...voucher,secondHead:gauge.reading,
    disposition:gauge.reading.dust===null?'待补':null};
}

// 读证齐后由操作员在地方真实试拍；不改凭证，只返回可核的实际标与最终处置
export function runLocalTrial(voucher){
  readVoucher(voucher);
  if(voucher.secondHead===null||voucher.secondHead.dust===null)
    return {status:'pending',markings:[],disposition:'待补'};
  const local=[0,0,voucher.firstHead.wet,0,2,voucher.secondHead.dust,voucher.firstHead.press];
  const vw=actualPulse(local,['V','W']);
  try{
    const pack=actualPulse(vw.marking,['P']);
    return {status:'allowed',markings:[vw.marking,pack.marking],disposition:'Level 能收/成件三封'};
  }catch(error){
    return {status:'blocked',markings:[vw.marking],disposition:'P 被拒后退，保持待补',reason:error.message};
  }
}

// 试拍结果写回凭证（实拒也如实留痕，不退改真读）
export function recordTrial(voucher){
  const outcome=runLocalTrial(voucher);
  const next={...voucher,trials:[...voucher.trials,{at:new Date().toISOString(),...outcome}]};
  if(outcome.status==='allowed')next.disposition='已实收成件';
  if(outcome.status==='blocked')next.disposition=outcome.disposition;
  return next;
}

export function readVoucher(raw){
  if(raw?.format!==voucherFormat||typeof raw.lot!=='string'||typeof raw.id!=='string')throw new Error('凭证格式无效');
  checkSite(raw.site);
  if(typeof raw.serial!=='string'||raw.serial!==siteSpecs[raw.site].serial)throw new Error('换站移用：台号与现场不符');
  if(!raw.firstHead||raw.firstHead.wet!==1||raw.firstHead.press!==1)throw new Error('第一头真读不完整');
  if(!Array.isArray(raw.trials))throw new Error('凭证试拍记录无效');
  return raw;
}

// 凭证必须能查：同一实际源封、实际地方两头、地方两拍实际标、最终处置；四类篡改都拒绝
export function verifyTicket(raw,source){
  const voucher=readVoucher(raw);
  const actual=readArchive(source);
  if(actual.lot!==voucher.lot)throw new Error('换原封被拒绝：源封台号不一致');
  if(!voucher.secondHead)throw new Error('凭证缺第二头真读');
  if(voucher.serial!==siteSpecs[voucher.site].serial)throw new Error('换站移用同值首读被拒绝');
  const expected=readGauge(actual,voucher.site,1);
  if(voucher.secondHead.dust===null){
    if(siteSpecs[voucher.site].dust!==null)throw new Error('把遮罩假补为零被拒绝');
    throw new Error('实罩未读，不能自动补 0，保持待补');
  }else{
    if(siteSpecs[voucher.site].dust===null)throw new Error('实罩未读却被自动补尘被拒绝');
    if(voucher.secondHead.dust!==expected.reading.dust)throw new Error('改尘被拒绝：真读对不上');
  }
  if(voucher.trials.length){
    const live=runLocalTrial(voucher);
    const last=voucher.trials[voucher.trials.length-1];
    if(last.status!==live.status||JSON.stringify(last.markings)!==JSON.stringify(live.markings))
      throw new Error('地方两拍实际标与真读不符');
  }
  return {lot:voucher.lot,site:voucher.site,serial:voucher.serial,
    firstHead:voucher.firstHead,secondHead:voucher.secondHead,
    disposition:voucher.disposition,trials:voucher.trials};
}

export function ticketCSV(voucher){
  const v=readVoucher(voucher);
  const header='lot,site,serial,ordinal,wet,press,dust,disposition';
  const rows=[
    [v.lot,v.site,v.serial,1,v.firstHead.wet,v.firstHead.press,'',v.disposition].join(','),
    [v.lot,v.site,v.serial,2,'','',v.secondHead?.dust??'',v.disposition].join(','),
  ];
  return [header,...rows].join('\n')+'\n';
}
