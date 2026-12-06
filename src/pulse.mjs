import {caps,places,validate} from './stock.mjs';

const indices=terms=>Object.freeze(terms.map(name=>places.indexOf(name)));
function path(take,give,fee=0,needsEmpty=[],reads=[]){return Object.freeze({take:indices(take),give:indices(give),fee,needsEmpty:indices(needsEmpty),reads:indices(reads)});}
export const routes=Object.freeze({
  L:path(['raw'],['head']),
  Q:path(['head'],['wet','dust']),
  S:path(['head'],['dry'],2),
  V:path(['wet'],['dry'],0,[],['press']),
  W:path(['dust'],[]),
  P:path(['dry','press'],['packed','press'],0,['dust']),
  U:path(['wet','press'],['packed','press'],1,['dust']),
});

export function actualPulse(marking,keys){
  validate(marking);
  if(!Array.isArray(keys)||keys.length<1||keys.length>2||new Set(keys).size!==keys.length||keys.some(key=>!Object.hasOwn(routes,key)))
    throw new Error('每拍须有一或两条不同的实体路');
  const lines=keys.map(key=>routes[key]);
  const take=places.map(()=>0);
  const give=places.map(()=>0);
  for(const line of lines){
    for(const i of line.take)take[i]++;
    for(const i of line.give)give[i]++;
  }
  for(const i of lines.flatMap(line=>line.needsEmpty)) if(marking[i]!==0) throw new Error(`拍首 ${places[i]} 仍有实标`);
  for(const [i,count] of take.entries())if(marking[i]<count)throw new Error(`拍首 ${places[i]} 的实标不够共同消耗`);
  for(const i of lines.flatMap(line=>line.reads))if(marking[i]-take[i]<1)throw new Error(`同拍消耗后 ${places[i]} 没留实读标`);
  const after=marking.map((value,i)=>value-take[i]+give[i]);
  for(const [i,value] of after.entries())if(value>caps[i])throw new Error(`拍末 ${places[i]} 超容量`);
  validate(after);
  return {marking:after,take,give,fee:lines.reduce((sum,line)=>sum+line.fee,0)};
}
