import {depositExample,inspect,marketValue,compareQuote,tokenQuantity,sol} from './core.mjs?v=decimal1';

import {savedExample} from "./snapshot.mjs";

export async function example(bytes){
  const data=await savedExample(bytes);
  const result=inspect(data);
  const pair=depositExample(result.rows);
  if(!pair || result.empty.length!==6 || result.rows.length!==41)throw Error("accounts");
  const [jito,usdc]=pair;
  const slot=data.groups.find(g=>g.program===jito.program).slot;
  const book= [result.total, result.total-BigInt(jito.lamports)].map(amount=>{
    const market=marketValue(data,"vnd",amount);
    if(!market || market.points.length!==169)throw Error("prices");
    return {amount:sol(amount),points:market.points};
  });
  return {slot,deposit:sol(jito.lamports),precise:[jito,usdc].map(x=>tokenQuantity(x.mint,x.units)),book};
}
export function timeline(example,minimum,setAside){
  if(![15000,20000].includes(minimum)||typeof setAside!=="boolean")throw Error("settings");
  const {points,amount}=example.book[Number(setAside)];
  const hits=points.map(p=>compareQuote(p[2],minimum)>=0);
  return {amount,hits,count:hits.filter(Boolean).length,hi:Math.max(...points.map(p=>p[1])),lo:Math.min(...points.map(p=>p[1]))};
}

export function byDay(data, hits) {
  const {points} = data.book[0];
  if (hits.length !== points.length) throw Error("length");
  const days = new Map();
  points.forEach(([time], i) => {
    const key = Math.floor(time/86400000);
    if (!days.has(key)) days.set(key, {time, flags:[]});
    days.get(key).flags.push(hits[i]);
  });
  return [...days.values()];
}
