import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {extraMints,quickCheck,PROGRAMS,GENESIS,inspect,associatedKey} from "./demo/core.mjs";

const example=JSON.parse(readFileSync(new URL("./demo/sample.json",import.meta.url),"utf8"));
const {owner}=example;
const accountMap=new Map(example.groups.flatMap(g=>g.rows.map(r=>[r.pubkey,r.account])));
const extra=inspect(example).empty.map(r=>r.mint).filter(m=>!m.startsWith("J1toso")&&!m.startsWith("6p6xgH"));
const fakeMint=(p=0,decimals=6)=>({owner:PROGRAMS[p],executable:false,data:{parsed:{type:"mint",info:{isInitialized:true,decimals}}}});
function fixture(mutate=()=>{}){
  const calls=[];
  const read=async (method,params)=>{
    if(method==="getGenesisHash")return GENESIS;
    assert.equal(method,"getMultipleAccounts");
    const [keys,options]=params;
    assert.equal(options.commitment,"finalized");
    assert.equal(keys[0],owner);
    assert(keys.length<=10);
    if(calls.length)assert.equal(options.minContextSlot,500+calls.length-1);
    const value=keys.map((k,i)=>{
      if(!i)return example.ownerRead.value;
      if(calls.length && (i-1)%3===0){
        const hit=[...accountMap.values()].find(a=>a.data.parsed.info.mint===k);
        return fakeMint(0,hit?.data.parsed.info.tokenAmount.decimals??6);
      }
      return accountMap.get(k)??null;
    });
    const result=structuredClone({context:{slot:500+calls.length},value});
    calls.push(keys);
    mutate(calls.length,result);
    return result;
  };
  return {read,calls};
}

test("the saved wallet gains four eligible addresses without counting the nine twice",async()=>{
  const {read,calls}=fixture();
  const r=await quickCheck(owner,read,extra);
  assert.deepEqual(calls.map(c=>c.length),[10,10,4]);
  assert.equal(r.slot,500);assert.equal(r.endSlot,502);
  assert.equal(r.total,12235680n);
  assert.equal(r.rows.filter(x=>x.extra&&x.kind==="empty").length,4);
  assert.equal((await quickCheck(owner,fixture().read)).total,4078560n);
  assert.equal(new Set(r.rows.map(r=>r.key)).size,13);
});
test("newlines, spaces and commas can separate mint addresses",()=>{
  assert.deepEqual(extraMints("  "+extra.join(",\n")+" ",owner),extra);
});
test("reject bad input before any network request",async()=>{
  let requests=0;
  for(const list of [[extra[0],extra[0]],[owner],["bad"],["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"],Array(31).fill(extra[1]),[PROGRAMS[1]]]){
    await assert.rejects(quickCheck(owner,()=>{requests++},list));
  }
  assert.equal(requests,0);
});
test("thirty extra mints fit into ten further calls without exceeding the limit",async()=>{
  const {calls,read}=fixture();
  const mints=Array.from("23456789ABCDEFGHJKLMNPQRSTUVWX",c=>"1".repeat(31)+c);
  const r=await quickCheck(owner,read,mints);
  assert.equal(r.rows.length,39);assert.equal(calls.length,11);assert.equal(r.total,4078560n);
});
test("a correctly absent account adds zero",async()=>{
  const {read}=fixture((i,r)=>{if(i===2)r.value[2]=null;});
  const result=await quickCheck(owner,read,[extra[0]]);
  assert.equal(result.rows.at(-1).kind,"missing");assert.equal(result.total,4078560n);
});
test("a Token-2022 mint selects its own associated account",async()=>{
  const {read}=fixture((i,r)=>{if(i===2){
    const decimals=r.value[1].data.parsed.info.decimals;
    r.value[1]=fakeMint(1,decimals);
  }});
  const r=await quickCheck(owner,read,[extra[0]]);
  assert.equal(r.rows.at(-1).key,await associatedKey(owner,extra[0],PROGRAMS[1]));
  assert.equal(r.rows.at(-1).kind,"missing");
});
for(const [label,edit] of [
  ["older slot",r=>r.context.slot=499],
  ["short response",r=>r.value.pop()],
  ["missing wallet",r=>r.value[0]=null],
  ["wrong mint",r=>r.value[2].data.parsed.info.mint=extra[0]],
  ["wrong decimals",r=>r.value[1].data.parsed.info.decimals++],
  ["uninitialized mint",r=>r.value[1].data.parsed.info.isInitialized=false],
  ["wrong owner",r=>r.value[2].data.parsed.info.owner=extra[1]],
  ["invalid amount",r=>r.value[2].data.parsed.info.tokenAmount.amount="-1"],
  ["failed request",()=>{throw Error("offline");}]
]){
  test("never return a partial sum after a late "+label,async()=>{
    const {read,calls}=fixture((i,r)=>{if(i===3)edit(r);});
    await assert.rejects(quickCheck(owner,read,extra));assert.equal(calls.length,3);
  });
}
