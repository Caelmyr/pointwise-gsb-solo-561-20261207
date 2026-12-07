import {labels} from './stock.mjs';
import {commitPulse,finished,newBench} from './workbench.mjs';
import {routes} from './pulse.mjs';
import {enabledGroups} from './options.mjs';
import {detailCSV,nativeDownload,readArchive} from './archive.mjs';
import {planOrders,readClaim,recheckOrder} from './orders.mjs';

const get=id=>document.getElementById(id);
const names={L:'送料',Q:'湿制',S:'干制',V:'换干',W:'拭尘',P:'干封',U:'湿封'};
let bench=newBench('Fresh');
let selected=[];
let plan=null;
let claim=null;
const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value;return node;};

function buttonState(){
  for(const key of Object.keys(routes))get('route-'+key).setAttribute('aria-pressed',selected.includes(key));
  get('choices').textContent=selected.map(k=>`${k} ${names[k]}`).join(' / ');
  get('pulse').disabled=!selected.length||finished(bench);
}
function paintOrders(){
  const tbody=get('order-groups');
  if(!plan){tbody.replaceChildren();return;}
  tbody.replaceChildren(...plan.groups.map(group=>{
    const tr=document.createElement('tr');
    tr.append(...[group.beats,group.fee,group.count].map(cell=>text('td',cell)));
    return tr;
  }));
}
function paint(){
  const marking=bench.marking;
  get('lot').textContent=`${bench.preset} · ${bench.lot} · ${bench.rows.length} 实拍 · 已费 ${bench.fee}`;
  get('marking').replaceChildren(...labels.map((label,i)=>{const box=document.createElement('div');box.append(text('dt',label),text('dd',marking[i]));return box;}));
  get('history').replaceChildren(...bench.rows.map(row=>{const tr=document.createElement('tr');tr.append(...[row.beat,row.keys.join('+'),row.after.join('/'),row.fee].map(cell=>text('td',cell)));return tr;}));
  get('status').textContent=finished(bench)?'三片已封，真尘为零。':`此刻合法单路和双路共 ${enabledGroups(marking).length} 组`;
  buttonState();
}
for(const [key,label] of Object.entries(names)){
  const button=text('button',`${key} ${label}`);button.id='route-'+key;
  button.onclick=()=>{
    if(selected.includes(key))selected=selected.filter(value=>value!==key);
    else if(selected.length<2)selected.push(key);
    buttonState();
  };
  get('routes').append(button);
}
get('pulse').onclick=()=>{
  try{bench=commitPulse(bench,selected);selected=[];plan=null;paint();paintOrders();}
  catch(error){get('status').textContent=error.message;}
};
get('clear').onclick=()=>{selected=[];buttonState();};
get('open').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{bench=readArchive(JSON.parse(await file.text()));selected=[];plan=null;paint();paintOrders();}
  catch(error){get('status').textContent=error.message;}
  finally{e.target.value='';}
};
get('save').onclick=()=>nativeDownload(`half-${bench.lot}.json`,JSON.stringify(bench,null,2),'application/json');
get('detail-csv').onclick=()=>nativeDownload('actual-detail.csv',detailCSV(bench),'text/csv');
get('order-file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{claim=readClaim(JSON.parse(await file.text()));get('order-status').textContent=`已载入工单 ${claim.id}`;}
  catch(error){get('order-status').textContent=error.message;claim=null;}
  finally{e.target.value='';}
};
get('recheck').onclick=()=>{
  if(!claim){get('order-status').textContent='请先打开工单';return;}
  try{
    const result=recheckOrder(bench,claim);
    plan=result.plan;paintOrders();
    get('order-status').textContent=`已实做 ${result.elapsedBeats} 拍、实费 ${result.elapsedFee}；余方案 ${plan.groups.length} 组、${plan.totalRoutes} 条`;
  }catch(error){get('order-status').textContent=error.message;}
};
paint();
paintOrders();
