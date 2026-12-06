import {gaugeCSV,readGauge,trial} from './receiver.mjs';
import {nativeDownload,readArchive} from './archive.mjs';
import {finished} from './workbench.mjs';
const get=id=>document.getElementById(id);
let source=null;
let entries=[];
function paint(){
  get('status').textContent=source?`原台 ${source.lot} · ${entries.length}/2 读头`:'请打开真实三片封好原档';
  get('read').disabled=!source||entries.length===2;
  get('csv').disabled=entries.length===0;
  get('witness').replaceChildren(...entries.map(row=>{
    const tr=document.createElement('tr');
    for(const value of [row.serial,row.index+1,row.reading.wet,row.reading.press,row.reading.dust]){
      const td=document.createElement('td');td.textContent=value??'缺读';tr.append(td);
    }
    return tr;
  }));
  const result=trial(entries);
  get('result').textContent=({allowed:'可实际干封',blocked:'禁止干封，'+result.reason,pending:'待补地方读头'})[result.status];
}
get('site').onchange=()=>{entries=[];paint();};
get('open').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{const candidate=readArchive(JSON.parse(await file.text()));if(!finished(candidate))throw new Error('请完成原台三片');source=candidate;entries=[];paint();}
  catch(error){get('status').textContent=error.message;}
  finally{e.target.value='';}
};
get('read').onclick=()=>{try{entries.push(readGauge(source,get('site').value,entries.length));paint();}catch(error){get('status').textContent=error.message;}};
get('csv').onclick=()=>nativeDownload('actual-witness.csv',gaugeCSV(entries),'text/csv');
paint();
