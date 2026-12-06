import {initial} from './stock.mjs';
import {actualPulse} from './pulse.mjs';

export const format='press-tokens-work-v1';
export function newBench(preset,lot=globalThis.crypto.randomUUID()){
  if(typeof lot!=='string'||lot.length<4)throw new Error('原台号无效');
  return {format,preset,lot,rows:[],marking:initial(preset),fee:0};
}

export function finished(job){return job.marking[4]===3&&job.marking[5]===0;}

export function commitPulse(job,keys){
  if(finished(job))throw new Error('实片已全部封好');
  const next=actualPulse(job.marking,keys);
  const row={beat:job.rows.length+1,keys:[...keys],before:job.marking,take:next.take,give:next.give,after:next.marking,fee:job.fee+next.fee};
  return {...job,marking:row.after,fee:row.fee,rows:[...job.rows,row]};
}
