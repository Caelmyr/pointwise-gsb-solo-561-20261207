export const places=Object.freeze(['raw','head','wet','dry','packed','dust','press']);
export const labels=Object.freeze(['原料','载头','湿片','干片','已封','尘','座']);
export const caps=Object.freeze([3,1,2,2,3,2,1]);
const base=Object.freeze([3,0,0,0,0,0,1]);
const primed=Object.freeze([2,0,1,0,0,1,1]);
export const stock=Object.freeze({Fresh:base,Primed:primed});

export function initial(key){
  if(!Object.hasOwn(stock,key))throw new Error('没有这张实体台');
  return [...stock[key]];
}

export function validate(marking){
  if(!Array.isArray(marking)||marking.length!==places.length||marking.some((value,index)=>!Number.isInteger(value)||value<0||value>caps[index]))
    throw new Error('原标已越实体容量');
  if(marking.slice(0,5).reduce((sum,value)=>sum+value,0)!==3 || marking[6]!==1)throw new Error('三片或一个原座的实体秩序不符');
  return marking;
}

export function oldCounts(state){
  validate(state);
  return [state.slice(0,5).reduce((sum,value)=>sum+value,0),state[4],state[6]];
}
