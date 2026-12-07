import {commitPulse,format,newBench} from './workbench.mjs';
import {places} from './stock.mjs';

export function readArchive(raw){
  if(raw?.format!==format||!Array.isArray(raw.rows))throw new Error('原档格式无效');
  if(typeof raw.lot!=='string')throw new Error('原台号缺失');
  let replay=newBench(raw.preset,raw.lot);
  for(const row of raw.rows)replay=commitPulse(replay,row.keys);
  for(const key of ['marking','fee','rows'])if(JSON.stringify(replay[key])!==JSON.stringify(raw[key]))
    throw new Error('实组、费用或真标和原档不符');
  return replay;
}

export function markCSV(job){
  const actual=readArchive(job);
  const header='lot,beat,group,raw,head,wet,dry,packed,dust,press,fee';
  return [header,...actual.rows.map(row=>[actual.lot,row.beat,row.keys.join('+'),...row.after,row.fee].join(','))].join('\n')+'\n';
}

// 实导每拍前后七标、各实际路、消费、实产、费用及版本
export function detailCSV(job){
  const actual=readArchive(job);
  const header=['lot','version','beat','routes',
    ...places.map(p=>'before_'+p),...places.map(p=>'take_'+p),
    ...places.map(p=>'give_'+p),...places.map(p=>'after_'+p),'pulse_fee','total_fee'];
  const lines=[header.join(',')];
  for(const row of actual.rows){
    const pulseFee=row.beat===1?row.fee:row.fee-actual.rows[row.beat-2].fee;
    lines.push([actual.lot,format,row.beat,row.keys.join('+'),
      ...row.before,...row.take,...row.give,...row.after,pulseFee,row.fee].join(','));
  }
  return lines.join('\n')+'\n';
}

export function nativeDownload(name,content,mime){
  const url=URL.createObjectURL(new Blob([content],{type:mime}));
  const link=document.createElement('a');link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
