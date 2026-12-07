import {labels,oldCounts} from './stock.mjs';
import {commitPulse,finished,newBench} from './workbench.mjs';
import {routes} from './pulse.mjs';
import {enabledGroups} from './options.mjs';
import {detailCSV,markCSV,nativeDownload,readArchive} from './archive.mjs';
import {claimOrder,planOrders,recheckOrder} from './orders.mjs';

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
function paint(){
  const marking=bench.marking;
  get('lot').textContent=`${bench.preset} · ${bench.lot} · ${bench.rows.length} 实拍 · 已费 ${bench.fee}`;
  get('marking').replaceChildren(...labels.map((label,i)=>{const box=document.createElement('div');box.append(text('dt',label),text('dd',marking[i]));return box;}));
  get('history').replaceChildren(...bench.rows.map(row=>{const tr=document.createElement('tr');tr.append(...[row.beat,row.keys.join('+'),row.after.join(' / '),row.fee].map(cell=>text('td',cell)));return tr;}));
  const canvas=get('old'), ctx=canvas.getContext('2d');
  ctx.fillStyle='#eae5d6';ctx.fillRect(0,0,540,144);
  const counts=oldCounts(marking);
  for(const [i,value] of counts.entries()){
    ctx.fillStyle=['#254d50','#955938','#66734f'][i];ctx.fillRect(36+i*180,130-value*34,105,value*34);
    ctx.fillStyle='#705b4b';ctx.fillRect(36+i*180,130,105,2);
  }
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
  try{bench=commitPulse(bench,selected);selected=[];plan=null;claim=null;get('order-json').disabled=true;paint();paintOrders();}
  catch(error){get('status').textContent=error.message;}
};
get('clear').onclick=()=>{selected=[];buttonState();};
get('new').onclick=()=>{bench=newBench(get('preset').value);selected=[];plan=null;claim=null;get('order-json').disabled=true;paint();paintOrders();};
get('open').onchange=async(event)=>{
  const file=event.target.files[0];if(!file)return;
  try{bench=readArchive(JSON.parse(await file.text()));selected=[];plan=null;claim=null;get('order-json').disabled=true;get('preset').value=bench.preset;paint();paintOrders();}
  catch(error){get('status').textContent=error.message;}
  finally{event.target.value='';}
};
get('save').onclick=()=>nativeDownload('press-tokens.json',JSON.stringify(bench,null,2),'application/json');
get('csv').onclick=()=>nativeDownload('actual-pulses.csv',markCSV(bench),'text/csv');
get('detail-csv').onclick=()=>nativeDownload('actual-detail.csv',detailCSV(bench),'text/csv');
get('old-png').onclick=()=>{const link=document.createElement('a');link.href=get('old').toDataURL('image/png');link.download='old-marking.png';link.click();};

function paintOrders(){
  const tbody=get('order-groups');
  if(!plan){tbody.replaceChildren();get('order-summary').textContent='';return;}
  get('order-summary').textContent=`原台 ${plan.lot} · 实首已做 ${plan.baseRows} 拍、实费 ${plan.baseFee} · 合格拍费组 ${plan.groups.length} 个 · 实际不同路线共 ${plan.totalRoutes} 条`;
  tbody.replaceChildren(...plan.groups.map(group=>{
    const tr=document.createElement('tr');
    const steps=group.firstSteps.map(step=>`${step.group}(${step.count})`).join('，');
    tr.append(...[group.beats,group.fee,group.count,group.dominated?'':'非劣',steps].map(cell=>text('td',cell)));
    return tr;
  }));
}
const limitOf=id=>{const value=Number(get(id).value);return Number.isInteger(value)&&value>=0?value:0;};
get('plan').onclick=()=>{
  try{
    plan=planOrders(bench,limitOf('max-beats'),limitOf('max-fee'));
    claim=null;get('order-json').disabled=true;
    get('order-status').textContent=plan.groups.length?`已算出 ${plan.groups.length} 个合格组、${plan.totalRoutes} 条路线`:'没有可交的余方案，保实首并停下';
    paintOrders();
  }catch(error){get('order-status').textContent=error.message;}
};
get('claim').onclick=()=>{
  try{
    const maxBeats=limitOf('max-beats'),maxFee=limitOf('max-fee');
    claim=claimOrder(bench,{maxBeats,maxFee});
    plan=planOrders(bench,maxBeats,maxFee);
    get('order-json').disabled=false;
    get('order-status').textContent=`已领单 ${claim.id}：只登记限制，未写任何真拍`;
    paintOrders();
  }catch(error){get('order-status').textContent=error.message;}
};
get('recheck').onclick=()=>{
  if(!claim){get('order-status').textContent='请先领工单';return;}
  try{
    const result=recheckOrder(bench,claim);
    plan=result.plan;paintOrders();
    get('order-status').textContent=`按实做重算：本单后已实做 ${result.elapsedBeats} 拍、实费 ${result.elapsedFee}；余方案仍有 ${plan.groups.length} 组、${plan.totalRoutes} 条`;
  }catch(error){get('order-status').textContent=error.message;}
};
get('order-json').onclick=()=>{if(claim)nativeDownload(`order-${claim.id}.json`,JSON.stringify(claim,null,2),'application/json');};
paint();
paintOrders();
