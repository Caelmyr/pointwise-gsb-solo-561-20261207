import {gaugeCSV,readGauge,trial} from './receiver.mjs';
import {nativeDownload,readArchive} from './archive.mjs';
import {continueVoucher,firstHead,recordTrial,runLocalTrial,ticketCSV,verifyTicket} from './voucher.mjs';
const get=id=>document.getElementById(id);
let source=null;
let entries=[];
let voucher=null;
const text=(tag,value)=>{const node=document.createElement(tag);node.textContent=value??'';return node;};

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
function paintVoucher(){
  const site=get('site').value;
  get('mobile-link').href=`mobile.html`;
  get('first-head').disabled=!source;
  get('second-head').disabled=!voucher||!!voucher.secondHead;
  get('trial-vw').disabled=!voucher||!voucher.secondHead||voucher.secondHead.dust===null;
  get('trial-p').disabled=get('trial-vw').disabled;
  get('verify').disabled=!voucher||!source;
  get('voucher-json').disabled=!voucher;
  get('voucher-csv').disabled=!voucher;
  const tbody=get('ticket');
  if(!voucher){tbody.replaceChildren();return;}
  const outcome=runLocalTrial(voucher);
  const markings=outcome.markings.length?outcome.markings.map(m=>m.join('/')).join(' → '):(voucher.secondHead?.dust===null?'实罩待补':'');
  const tr=document.createElement('tr');
  tr.append(...[voucher.lot,voucher.site,voucher.serial,
    `${voucher.firstHead.wet}/${voucher.firstHead.press}`,
    voucher.secondHead?(voucher.secondHead.dust??'实罩'):'缺读',
    markings,voucher.disposition].map(cell=>text('td',cell)));
  tbody.replaceChildren(tr);
  get('voucher-status').textContent=`凭证 ${voucher.id} · ${voucher.disposition}`;
}
get('site').onchange=()=>{entries=[];voucher=null;paint();paintVoucher();};
get('open').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    const candidate=readArchive(JSON.parse(await file.text()));
    if(!candidate.marking||candidate.marking[4]!==3||candidate.marking[5]!==0)throw new Error('请完成原台三片');
    source=candidate;entries=[];voucher=null;paint();paintVoucher();
  }
  catch(error){get('status').textContent=error.message;}
  finally{e.target.value='';}
};
get('read').onclick=()=>{try{entries.push(readGauge(source,get('site').value,entries.length));paint();}catch(error){get('status').textContent=error.message;}};
get('csv').onclick=()=>nativeDownload('actual-witness.csv',gaugeCSV(entries),'text/csv');

get('first-head').onclick=()=>{
  try{
    voucher=firstHead(source,get('site').value);
    nativeDownload(`half-voucher-${voucher.site}-${voucher.id}.json`,JSON.stringify(voucher,null,2),'application/json');
    get('voucher-status').textContent='第一头真读完成，半档已下载；请到独立 390 像素页面续第二头';
    paintVoucher();
  }catch(error){get('voucher-status').textContent=error.message;}
};
get('voucher-file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{voucher=JSON.parse(await file.text());if(voucher.format!=='press-tokens-voucher-v1')throw new Error('凭证格式无效');paintVoucher();}
  catch(error){get('voucher-status').textContent=error.message;voucher=null;}
  finally{e.target.value='';}
};
get('second-head').onclick=()=>{
  try{voucher=continueVoucher(voucher,source);paintVoucher();}
  catch(error){get('voucher-status').textContent=error.message;}
};
get('trial-vw').onclick=()=>{
  try{
    const outcome=runLocalTrial(voucher);
    voucher=recordTrial(voucher);
    get('voucher-status').textContent=`V+W 实拍后：${outcome.markings[0].join(' / ')}（留痕，可继续真实试 P）`;
    paintVoucher();
  }catch(error){get('voucher-status').textContent=error.message;}
};
get('trial-p').onclick=()=>{
  try{
    const outcome=runLocalTrial(voucher);
    if(outcome.status==='allowed'){
      voucher=recordTrial(voucher);
      get('voucher-status').textContent=`P 实收：${outcome.markings[1].join(' / ')}，${outcome.disposition}`;
    }else{
      get('voucher-status').textContent=`P 实拒后退：${outcome.reason}；真读与凭证保持不变`;
    }
    paintVoucher();
  }catch(error){get('voucher-status').textContent=error.message;}
};
get('verify').onclick=()=>{
  try{
    const ticket=verifyTicket(voucher,source);
    get('voucher-status').textContent=`核票通过：同一源封 ${ticket.lot} · ${ticket.site} 两头真读 · 处置「${ticket.disposition}」`;
  }catch(error){get('voucher-status').textContent='核票拒绝：'+error.message;}
};
get('voucher-json').onclick=()=>nativeDownload(`ticket-${voucher.site}-${voucher.id}.json`,JSON.stringify(voucher,null,2),'application/json');
get('voucher-csv').onclick=()=>nativeDownload(`ticket-${voucher.site}-${voucher.id}.csv`,ticketCSV(voucher),'text/csv');
paint();
paintVoucher();
