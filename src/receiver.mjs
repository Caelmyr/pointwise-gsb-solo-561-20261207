import {readArchive} from './archive.mjs';
import {actualPulse} from './pulse.mjs';
import {finished} from './workbench.mjs';

const benches=Object.freeze({Level:Object.freeze({serial:'PT-LEVEL',dust:1}),Drift:Object.freeze({serial:'PT-DRIFT',dust:2}),Blind:Object.freeze({serial:'PT-BLIND',dust:null})});
export const sites=Object.keys(benches);
export const siteSpecs=benches;

export function readGauge(raw,site,index){
  const actual=readArchive(raw);
  if(!finished(actual))throw new Error('请先完成真实出件');
  if(!Object.hasOwn(benches,site)||![0,1].includes(index))throw new Error('找不到实际读头');
  const setup=benches[site];
  return {index,site,serial:setup.serial,lot:actual.lot,reading:index===0?{wet:1,press:1}:{dust:setup.dust}};
}

export function trial(rows){
  const first=rows[0];const second=rows[1];
  if(!first||!second)return {status:'pending',rows:[]};
  if(first.index!==0||second.index!==1||first.site!==second.site||first.lot!==second.lot)throw new Error('混用读头或原件');
  if(second.reading.dust===null)return {status:'pending',rows:[]};
  const local=[0,0,first.reading.wet,0,2,second.reading.dust,first.reading.press];
  const dry=actualPulse(local,['V','W']);
  try {const pack=actualPulse(dry.marking,['P']);return {status:'allowed',rows:[dry.marking,pack.marking]};}
  catch(error){return {status:'blocked',rows:[dry.marking],reason:error.message};}
}

export function gaugeCSV(rows){
  return ['lot,site,serial,ordinal,wet,press,dust',...rows.map(row=>[row.lot,row.site,row.serial,row.index,row.reading.wet,row.reading.press,row.reading.dust].join(','))].join('\n')+'\n';
}
