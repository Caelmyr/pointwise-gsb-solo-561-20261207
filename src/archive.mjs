import {commitPulse,format,newBench} from './workbench.mjs';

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

export function nativeDownload(name,content,mime){
  const url=URL.createObjectURL(new Blob([content],{type:mime}));
  const link=document.createElement('a');link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
