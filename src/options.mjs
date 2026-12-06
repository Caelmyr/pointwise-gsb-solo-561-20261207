import {actualPulse,routes} from './pulse.mjs';
import {validate} from './stock.mjs';

export function enabledGroups(marking){
  validate(marking);
  const keys=Object.keys(routes);
  const candidates=keys.flatMap((key,i)=>[[key],...keys.slice(i+1).map(other=>[key,other])]);
  return candidates.flatMap(group=>{
    try{return [{group,...actualPulse(marking,group)}];}
    catch{return [];}
  });
}

export function feeFor(group){
  if(!Array.isArray(group)||group.length>2||new Set(group).size!==group.length||group.some(key=>!Object.hasOwn(routes,key)))throw new Error('实体路线无效');
  return group.reduce((sum,key)=>sum+routes[key].fee,0);
}
