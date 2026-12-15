import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {recheckQuote, quickPrices, compareQuote, inspect, inspectSingle, recheckBatch, marketValue, minimumReport, address, sol, PROGRAMS, SYSTEM} from "./demo/core.mjs";

const example=JSON.parse(fs.readFileSync(new URL("./demo/sample.json",import.meta.url)));
function fixture(change=()=>{}) {
  const s=structuredClone(example);
  const row=s.groups[0].rows.find(r=>r.account.data.parsed.info.tokenAmount.amount==="0");
  s.groups[0].rows=[row];s.groups[1].rows=[];
  change(row.account.data.parsed.info,row,s);return s;
}
const kind=s=>inspect(s).rows[0].kind;
test("docs wallet, exact balances and independently observed row count",()=>{
  const report=inspect(example);assert.equal(report.rows.length,41);assert.equal(report.empty.length,6);
  assert.equal(report.total,12235680n);assert.equal(sol(report.total),"0.01223568");
});
test("base58 validator checks decoded length, alphabet and zero prefix",()=>{
  assert(address(example.owner));assert(address(SYSTEM));assert(!address("1".repeat(33)));
  assert(!address("z".repeat(44)));assert(!address("I".repeat(32)));assert(!address(""));
});
test("a live single lookup binds the parsed owner, source program and slot order",()=>{
  const s=fixture(), group=s.groups[0], row=group.rows[0], token={value:row.account,context:{slot:group.slot}};
  const ownerRead={value:s.ownerRead.value,context:{slot:group.slot+1}};
  const live=inspectSingle(row.pubkey,token,ownerRead,s.owner);
  assert.equal(live.kind,"empty");assert.equal(live.lamports,row.account.lamports);
  assert.throws(()=>inspectSingle(row.pubkey,token,ownerRead,SYSTEM));
  assert.throws(()=>inspectSingle(row.pubkey,token,{...ownerRead,context:{slot:group.slot-1}},s.owner));
  assert.throws(()=>inspectSingle(row.pubkey,{...token,value:{...row.account,owner:SYSTEM}},ownerRead,s.owner));
});
test("exact token amounts ignore rounded UI values",()=>{
  assert.equal(kind(fixture(i=>{i.tokenAmount.amount="1";i.tokenAmount.uiAmount=0;})),"occupied");
  assert.equal(kind(fixture(i=>i.tokenAmount.amount="9999999999999999999")),"occupied");
});
test("explicitly assigned closing authority and fallback",()=>{
  assert.equal(kind(fixture(i=>i.closeAuthority=example.owner)),"empty");
  assert.equal(kind(fixture(i=>i.closeAuthority=SYSTEM)),"review");
});
test("native reserve, frozen, off-wallet, unknown fields",()=>{
  for(const change of [i=>i.state="frozen", i=>delete i.isNative, i=>i.owner=SYSTEM,
                      i=>i.state="uninitialized",i=>i.tokenAmount.amount="-4",i=>delete i.mint]){
    assert.equal(kind(fixture(change)),"review");
  }
  assert.equal(kind(fixture(i=>i.isNative=true)),"wrapped");
});
test("complex owner types cannot enter ordinary-wallet total",()=>{
  for(const change of [o=>o.space=356,o=>o.owner=PROGRAMS[0],o=>o.executable=true]){
    assert.equal(kind(fixture((i,r,s)=>change(s.ownerRead.value))),"review");
  }
});
function token2022(extensions,space){
  return fixture((i,r,s)=>{
    s.groups[0].rows=[];s.groups[1].rows=[r];r.account.owner=PROGRAMS[1];
    r.account.space=space;r.account.data.space=space;i.extensions=extensions;
  });
}
test("Token-2022 includes recognized shapes only",()=>{
  assert.equal(kind(token2022([],165)),"empty");
  assert.equal(kind(token2022([{extension:"immutableOwner"}],170)),"empty");
  for(const ext of ["confidentialTransferAccount","transferFeeAmount","cpiGuard","futureExtension"]){
    assert.equal(kind(token2022([{extension:ext}],190)),"review");
  }
  assert.equal(kind(token2022([],200)),"review");
});
test("partial and duplicate reads never yield a valid total",()=>{
  for(const change of [(i,r,s)=>s.groups.pop(),(i,r,s)=>s.groups[0].rows.push(r),
                       (i,r,s)=>s.groups[1].slot=0,(i,r,s)=>s.genesis="devnet"]){
    assert.throws(()=>inspect(fixture(change)));
  }
  assert.equal(kind(fixture((i,r)=>r.account.lamports=Number.MAX_SAFE_INTEGER+1)),"review");
});
test("fixed SOL value uses actual dated observations for all supported currencies",()=>{
  for(const c of ["vnd","usd","eur"]){
    const m=marketValue(example,c,12235680n);assert(m.points.length>150);
    assert.equal(m.value,0.01223568 * example.market.spot[c]);
  }
  const m=marketValue(example,"usd",0n);assert.equal(m.value,0);assert(m.points.every(p=>p[1]===0));
});
test("missing data, out-of-date price and gaps are distinct",()=>{
  const s=structuredClone(example);s.market.charts.usd.splice(60,16);
  assert.deepEqual(marketValue(s,"usd",2n).points,[]);
  s.market.spot.last_updated_at-=86400;assert.equal(marketValue(s,"usd",2n),null);
  delete s.market;assert.equal(marketValue(s,"vnd",1n),null);
});

function recordedBatch() {
  const s=structuredClone(example);
  const rows=inspect(s).empty;
  const byKey=new Map(s.groups.flatMap(g=>g.rows.map(r=>[r.pubkey,r.account])));
  const minimumSlot=Math.max(...s.groups.map(g=>g.slot));
  return {rows, owner:s.owner, minimumSlot,
    read:{context:{slot:minimumSlot},value:[s.ownerRead.value,...rows.map(r=>byKey.get(r.key))]}};
}

test("live recheck sums current gross lamports only for the same eligible accounts",()=>{
  const {rows,owner,minimumSlot,read}=recordedBatch();
  read.value[1]=null;
  read.value[2].data.parsed.info.closeAuthority=SYSTEM;
  read.value[3].lamports+=123;
  read.value[4].data.parsed.info.mint=SYSTEM;
  read.value[5].data.parsed.info.tokenAmount.amount="1";
  const checked=recheckBatch(owner,rows,read,minimumSlot);
  assert.deepEqual(checked.filter(r=>r.eligible).map(r=>[r.key,r.lamports]),
    [[rows[2].key,rows[2].lamports+123],[rows[5].key,rows[5].lamports]]);
  assert.match(checked[0].why,/no longer exists/);
  assert.match(checked[1].why,/authority/);
  assert.match(checked[3].why,/mint/);
  assert.match(checked[4].why,/holds tokens/);
});

test("a stale or partial live batch cannot produce a fresh total",()=>{
  const {rows,owner,minimumSlot,read}=recordedBatch();
  assert.throws(()=>recheckBatch(owner,rows,read,minimumSlot+1));
  assert.throws(()=>recheckBatch(owner,rows,{...read,value:read.value.slice(1)},minimumSlot));
  read.value[0]=null;
  assert.ok(recheckBatch(owner,rows,read,minimumSlot).every(r=>!r.eligible));
});

import {scanWallet,walletResponse} from "./wallet-read.mjs";

function reader(s, calls=[]) {
  return async (method, params)=>{
    calls.push([method,params]);
    if(method==="getGenesisHash")return s.genesis;
    assert.equal(params[0], s.owner);
    assert.equal(params.at(-1).commitment, "finalized");
    if(method==="getAccountInfo"){
      assert.equal(params[1].encoding,"base64");
      assert.deepEqual(params[1].dataSlice,{offset:0,length:0});
      return s.ownerRead;
    }
    assert.equal(params.at(-1).encoding, "jsonParsed");
    assert.equal(method, "getTokenAccountsByOwner");
    assert.equal(params[2].minContextSlot,s.ownerRead.context.slot);
    const g=s.groups.find(x=>x.program===params[1].programId);
    return {context:{slot:g.slot},value:g.rows};
  };
}
test("a live scan discovers both programs at or after the wallet read",async()=>{
  const calls=[];
  const current=await scanWallet(example.owner,reader(example,calls));
  assert.equal(calls.length,4);
  assert.deepEqual(current.groups,example.groups);
  assert.equal(current.market,null);
  assert.equal(inspect(current).total,12235680n);
});
test("new addresses can change a fresh scan while recorded addresses still qualify",async()=>{
  const partial=fixture();
  const before=await scanWallet(partial.owner,reader(partial));
  const after=await scanWallet(partial.owner,reader(example));
  assert.equal(inspect(before).empty.length,1);
  assert.equal(inspect(after).empty.length,6);
  assert(inspect(after).total>inspect(before).total);
});
test("a real empty result requires both successful account reads",async()=>{
  const s=fixture();
  s.groups[0].rows=[];
  const result=await scanWallet(s.owner,reader(s));
  assert.equal(inspect(result).total,0n);
  delete s.groups[1].rows;
  await assert.rejects(scanWallet(s.owner,reader(s)));
});
test("invalid wallet, unrelated accounts, duplicate addresses and old slots fail the whole read",async()=>{
  for(const change of [
    (i,r,s)=>s.ownerRead.value=null,(i,r,s)=>s.ownerRead.value.owner=PROGRAMS[0],
    (i,r,s)=>s.groups[1].slot=s.ownerRead.context.slot-1,(i,r,s)=>s.groups[0].rows.push(r),
    i=>i.owner=SYSTEM,(i,r)=>r.account.owner=PROGRAMS[1],
    (i,r,s)=>s.groups[0].rows=Array(1001).fill(r)
  ]){
    const s=fixture(change);
    await assert.rejects(scanWallet(s.owner,reader(s)));
  }
});
test("wrong network stops before the address leaves the service",async()=>{
  const calls=[];
  await assert.rejects(scanWallet(example.owner,reader({...example,genesis:"other"},calls)));
  assert.deepEqual(calls,[["getGenesisHash",[]]]);
});
function send(payload,read,opts={}){
  const origin="https://demo.test";
  const req=new Request(origin+"/scan"+(opts.search||""),{
    method:"POST",headers:{"content-type":opts.type||"application/json",origin:opts.origin||origin},
    body:JSON.stringify(payload)
  });
  return walletResponse(req,read);
}
test("only a single valid public address can trigger an upstream call",async()=>{
  const calls=[],read=reader(example,calls),ok={address:example.owner};
  for(const [body,opts,status] of [
    [ok,{origin:"https://wrong.test"},403],[ok,{type:"text/plain"},415],
    [ok,{search:"?address=a"},404],[{...ok,method:"other"}, {},400],
    [{address:"x".repeat(200)},{},400],[{address:"123"},{},400],[{}, {},400]
  ]){
    const r=await send(body,read,opts);
    assert.equal(r.status,status);assert.equal(r.headers.get("Cache-Control"),"no-store");
  }
  assert.equal(calls.length,0);
  const r=await send(ok,read);
  assert.equal(r.status,200);assert.equal(inspect(await r.json()).total,12235680n);
});
test("a failed Token-2022 read returns no total, address or provider details",async()=>{
  const fallback=reader(example);
  const r=await send({address:example.owner},async(method,params)=>{
    if(params[1]?.programId===PROGRAMS[1])throw Error("Private provider details");
    return fallback(method,params);
  });
  assert.equal(r.status,503);
  assert.deepEqual(await r.json(),{error:"rpc_incomplete"});
});

import {source} from "./bundle-worker.mjs";
test("packaged app serves the wallet form and exposes only the demo assets",async()=>{
  const {default:app}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
  const get=path=>app.fetch(new Request("https://demo.test"+path));
  const html=await (await get("/")).text();
  assert.match(html,/name="wallet-service" content="hosted"/);
  assert.match(html,/Check the example wallet live/);
  const sample=await (await get("/sample.json")).json();
  assert.equal(inspect(sample).total,12235680n);
  for(const path of ["/.env","/wallet-read.mjs","/test.mjs","/README.md"]){
    assert.equal((await get(path)).status,404);
  }
  assert.equal((await get("/scan")).status,405);
  assert.equal((await get("/scan?owner=123")).status,404);
});

test("minimum uses the last qualifying observation, including equality",()=>{
  const data=[[40,5],[50,7],[85,8],[90,7],[100,5]];
  assert.deepEqual(minimumReport(data,7),{low:5,high:8,hits:3,last:90,within:true});
  assert.equal(minimumReport(data,8).last,85);
  assert.equal(minimumReport(data,5).hits,data.length);
});
test("out-of-range and constant series do not invent a crossing",()=>{
  const flat=[[1,7],[2,7]];
  assert.deepEqual(minimumReport(flat,8),{low:7,high:7,hits:0,last:null,within:false});
  assert.equal(minimumReport(flat,7).within,true);
  assert.equal(minimumReport(flat,0).within,false);
  for (const value of [NaN,-1,Infinity]) assert.equal(minimumReport(flat,value),null);
  assert.equal(minimumReport([],1),null);
});
test("the two published VND comparisons reproduce from the dated sample",()=>{
  const {points}=marketValue(example,"vnd",inspect(example).total);
  assert.equal(points.length,169);
  assert.equal(minimumReport(points,20000).hits,15);
  assert.equal(minimumReport(points,15000).hits,169);
  assert.equal(minimumReport(points,20000).last,points.filter(p=>p[1]>=20000).at(-1)[0]);
});

import {associatedKey,checkDeposit,GENESIS} from "./demo/core.mjs";

test("every documented associated account matches the saved chain address",async()=>{
  for(const g of example.groups)for(const row of g.rows){
    const mint=row.account.data.parsed.info.mint;
    assert.equal(await associatedKey(example.owner,mint,g.program),row.pubkey);
  }
});
function pairFixture(){
  const s=fixture(), g=s.groups[0], row=g.rows[0], owner=s.owner;
  const mint=row.account.data.parsed.info.mint;
  const asset={owner:g.program,executable:false,data:{parsed:{type:"mint",info:{isInitialized:true}}}};
  const values=[s.ownerRead.value,asset,row.account,null];
  let calls=0;
  const read=async(method,params)=>{
    calls++;
    if(method==="getGenesisHash")return GENESIS;
    assert.equal(method,"getMultipleAccounts");
    assert.deepEqual(params[0].slice(0,3),[owner,mint,row.pubkey]);
    assert.equal(params[0].length,4);
    assert.deepEqual(params[1],{encoding:"jsonParsed",commitment:"finalized"});
    return {context:{slot:g.slot},value:values};
  };
  return {run:()=>checkDeposit(owner,mint,read),values,count:()=>calls,owner,mint};
}
test("one-token view reads wallet, mint and both candidate addresses in one slot",async()=>{
  const f=pairFixture(), r=await f.run();
  assert.equal(f.count(),2);assert.equal(r.kind,"empty");assert.equal(r.lamports,f.values[2].lamports);
  assert.equal(r.slot,example.groups[0].slot);
});
test("a missing associated account gives no deposit or whole-wallet claim",async()=>{
  const f=pairFixture();f.values[2]=null;
  const r=await f.run();assert.equal(r.kind,"missing");assert.equal(r.lamports,undefined);
});
test("a balance or a different closing authority withholds the deposit",async()=>{
  const f=pairFixture(), info=f.values[2].data.parsed.info;
  info.tokenAmount.amount="1";
  assert.equal((await f.run()).kind,"occupied");assert.equal((await f.run()).lamports,null);
  info.tokenAmount.amount="0";info.closeAuthority=SYSTEM;
  assert.equal((await f.run()).kind,"review");assert.equal((await f.run()).lamports,null);
});
test("bad wallet, mint, program, slot and incomplete arrays fail closed",async()=>{
  for(const edit of [v=>v.pop(),v=>v[0]=null,v=>v[1].data.parsed.info.isInitialized=false,
     v=>v[2].owner=PROGRAMS[1],v=>v[2].data.parsed.info.mint=SYSTEM,
     v=>v[2].data.parsed.info.owner=SYSTEM,v=>v[2]=undefined]){
    const f=pairFixture();edit(f.values);await assert.rejects(f.run());
  }
  const f=pairFixture();
  await assert.rejects(checkDeposit(f.owner,f.mint,async m=>m==="getGenesisHash"?GENESIS:
    {context:{slot:0},value:f.values}),/incomplete/);
});
test("bad inputs make no requests, a different network stops before reading balances",async()=>{
  let calls=0;
  const read=async()=>{calls++;return "not-mainnet";};
  const f=pairFixture();
  for(const [a,b] of [["test phrase",f.mint],[f.owner,f.owner],[f.owner,"short"]])
    await assert.rejects(checkDeposit(a,b,read),/address/);
  assert.equal(calls,0);await assert.rejects(checkDeposit(f.owner,f.mint,read),/network/);assert.equal(calls,1);
});
test("a Token-2022 mint selects its own address even if a legacy row is present",async()=>{
  const f=pairFixture(),values=f.values;
  values[1].owner=PROGRAMS[1];values[3]=structuredClone(values[2]);values[3].owner=PROGRAMS[1];
  values[3].data.parsed.info.tokenAmount.amount="2";
  const result=await f.run();
  assert.equal(result.kind,"occupied");assert.equal(result.key,await associatedKey(f.owner,f.mint,PROGRAMS[1]));
});

import {tokenQuantity,depositExample} from "./demo/core.mjs";
test("same saved deposit, different eligibility at a single base unit",()=>{
  const result=inspect(example);
  const [a,b]=depositExample(result.rows);
  assert.equal(a.lamports,2039280);assert.equal(a.lamports,b.lamports);
  assert.equal(tokenQuantity(a.mint,a.units),"0 JitoSOL");
  assert.equal(tokenQuantity(b.mint,b.units),"0.000001 USDC");
  assert.equal(result.empty.includes(a),true);assert.equal(result.empty.includes(b),false);
  assert.equal(result.total,12235680n);
});
test("the example disappears if the source no longer supports the comparison",()=>{
  const pair=depositExample(inspect(example).rows);
  for(const edit of [r=>r.pop(),r=>r[1].units="2",r=>r[1].lamports++,
     r=>r[0].kind="review",r=>r[1].program=PROGRAMS[1]]) {
    const r=structuredClone(pair);edit(r);assert.equal(depositExample(r),null);
  }
});
test("small quantities and large u64 values never round through a float",()=>{
  const [a,b]=depositExample(inspect(example).rows);
  assert.equal(tokenQuantity(a.mint,"1"),"0.000000001 JitoSOL");
  assert.equal(tokenQuantity(b.mint,"1000000"),"1 USDC");
  assert.equal(tokenQuantity(b.mint,"18446744073709551615"),"18446744073709.551615 USDC");
  assert.equal(tokenQuantity(SYSTEM,"1"),"1 base unit");
  assert.equal(tokenQuantity(SYSTEM,"204"),"204 base units");
});
test("malformed and overflowing token amounts are never shown or counted",()=>{
  for(const amount of [0,null,undefined,"","-1","1e3","00","18446744073709551616","0".repeat(800)]){
    assert.equal(tokenQuantity(SYSTEM,amount),null);
    assert.equal(kind(fixture(info=>info.tokenAmount.amount=amount)),"review");
  }
});
test("live results expose raw units even if UI amount rounds to zero",async()=>{
  const f=pairFixture();
  Object.assign(f.values[2].data.parsed.info.tokenAmount,{amount:"1",uiAmount:0,uiAmountString:"0.00"});
  const r=await f.run();assert.equal(r.kind,"occupied");assert.equal(r.units,"1");assert.equal(r.lamports,null);
});

test("the saved week has a measurable contrast in every supported currency", () => {
  const {total} = inspect(example);
  const cases = [["vnd",15000,20000,15],["usd",0.60,0.80,10],["eur",0.60,0.70,27]];
  for (const [currency,low,high,count] of cases) {
    const {points} = marketValue(example,currency,total);
    assert.equal(points.length,169);
    assert.equal(minimumReport(points,low).hits,169);
    assert.equal(minimumReport(points,high).hits,count);
  }
});

import {compareDeposits} from "./demo/core.mjs";

function sameSlotFixture(){
  const s=structuredClone(example);
  const records=depositExample(inspect(s).rows);
  const wallet=s.ownerRead.value;
  const values=[wallet];
  const asset=()=>({owner:PROGRAMS[0],executable:false,data:{parsed:{type:"mint",info:{isInitialized:true}}}});
  for(const r of records){
    const account=s.groups[0].rows.find(row=>row.pubkey===r.key).account;
    values.push(asset(),account,null);
  }
  let count=0;
  const answer={context:{slot:s.groups[0].slot},value:values};
  const read=async(method,args)=>{
    count++;
    if(method==="getGenesisHash")return GENESIS;
    assert.equal(method,"getMultipleAccounts");
    assert.equal(args[0].length,7);
    assert.equal(new Set(args[0]).size,7);
    assert.equal(args[0][0],s.owner);
    assert.deepEqual(args[1],{encoding:"jsonParsed",commitment:"finalized"});
    for(const [i,r] of records.entries()){
      assert.equal(args[0][1+3*i],r.mint);
      assert.equal(args[0][2+3*i],r.key);
    }
    return answer;
  };
  return {run:()=>compareDeposits(s.owner,read),values,count:()=>count,answer};
}
test("both mints share a finalized read and one base unit excludes USDC",async()=>{
  const f=sameSlotFixture(), report=await f.run();
  assert.equal(f.count(),2);
  assert.deepEqual(report.rows.map(r=>[r.name,r.units,r.kind,r.slot]),[
    ["JitoSOL","0","empty",report.slot],["USDC","1","occupied",report.slot]]);
  assert.equal(report.total,2039280n);
});
test("missing standard accounts are separate from confirmed empty accounts",async()=>{
  const f=sameSlotFixture();
  f.values[5]=null;
  assert.equal((await f.run()).rows[1].kind,"missing");
  assert.equal((await f.run()).total,2039280n);
  f.values[2]=null;
  assert.equal((await f.run()).total,0n);
});
test("two empty accounts sum exactly and a different close authority removes one",async()=>{
  const f=sameSlotFixture();
  const usd=f.values[5].data.parsed.info;
  usd.tokenAmount.amount="0";
  assert.equal((await f.run()).total,4078560n);
  usd.closeAuthority=SYSTEM;
  const out=await f.run();
  assert.equal(out.total,2039280n);assert.equal(out.rows[1].kind,"review");
});
test("a partial, mixed or stale-shaped reply never produces a partial sum",async()=>{
  for(const edit of [v=>v.pop(),v=>v[5]=v[2],v=>v[4]=null,v=>v[5]=undefined,
     v=>v[5].data.parsed.info.owner=SYSTEM,v=>v[4].data.parsed.info.isInitialized=false]){
    const f=sameSlotFixture();edit(f.values);await assert.rejects(f.run());
  }
  const f=sameSlotFixture();f.answer.context.slot=0;await assert.rejects(f.run());
});
test("two-token lookup refuses wrong networks and invalid wallet input",async()=>{
  let calls=0;
  const read=async()=>{calls++;return "devnet";};
  await assert.rejects(compareDeposits("never paste a phrase",read),/address/);
  assert.equal(calls,0);
  await assert.rejects(compareDeposits(example.owner,read),/network/);
  assert.equal(calls,1);
});


test("the first screen reports the recorded wallet even before the sample request finishes",()=>{
  const html=fs.readFileSync(new URL("./demo/index.html",import.meta.url),"utf8");
  const note=html.match(/<aside id="sampleNote"[\s\S]*?<\/aside>/)[0];
  const report=inspect(example);
  const date=new Date(example.capturedAt).toLocaleDateString("en-GB",{timeZone:"UTC",dateStyle:"medium"});
  assert.ok(note.includes("Saved example · "+date));
  assert.ok(note.includes(report.empty.length+" of "+report.rows.length+" accounts"));
  assert.ok(note.includes(sol(report.total)+" SOL"));
  assert.ok(note.includes("before fees"));
});

import {ordinaryWallet,planDeposits,tokenLabel} from "./demo/core.mjs";
test("the same six deposits meet 20,000 VND 15 times, five meet it zero times",()=>{
  const report=inspect(example);
  const jito=report.empty.find(row=>tokenLabel(row.mint)==="JitoSOL");
  const plan=planDeposits(report,new Set([jito.key]),example,"vnd",20000);
  assert.equal(plan.count,1);
  assert.equal(plan.remaining,10196400n);
  assert.equal(plan.reserved,2039280n);
  assert.deepEqual(plan.history,{samples:169,allHits:15,remainingHits:0});
  assert.equal(report.total,12235680n);
});

test("all 64 subsets in three currencies use the same dates and conserve gross lamports",()=>{
  const report=inspect(example);
  for(const [currency,minimum] of [["vnd",20000],["usd",.80],["eur",.70]]) {
    const prices=example.market.charts[currency];
    const hits=total=>prices.filter(([,price])=>price*Number(total)>=minimum*1e9).length;
    for(let mask=0;mask<64;mask++) {
      const chosen=report.empty.filter((row,i)=>mask&(1<<i));
      const keep=new Set(chosen.map(row=>row.key));
      const plan=planDeposits(report,keep,example,currency,minimum);
      assert.equal(plan.count,chosen.length);
      assert.equal(plan.remaining,2039280n*BigInt(6-chosen.length));
      assert.equal(plan.reserved+plan.remaining,report.total);
      assert.deepEqual(plan.history,{samples:prices.length,
        allHits:hits(report.total),remainingHits:hits(plan.remaining)});
    }
  }
});

test("the account key, never its mint or the label, determines which balance is excluded",()=>{
  const s=fixture();
  const row=s.groups[0].rows[0],other=structuredClone(row);
  other.pubkey=example.groups[0].rows.find(x=>x.pubkey!==row.pubkey).pubkey;
  other.account.lamports+=1000;
  s.groups[0].rows.push(other);
  const report=inspect(s);
  const subset=planDeposits(report,new Set([row.pubkey,other.account.data.parsed.info.mint]),s,"usd",1);
  assert.equal(subset.count,1);
  assert.equal(subset.remaining,BigInt(other.account.lamports));
  assert.equal(subset.reserved,BigInt(row.account.lamports));
});

test("occupied, missing and unknown accounts cannot alter the preview",()=>{
  const report=inspect(example);
  const skip=report.rows.filter(x=>x.kind!=="empty").map(x=>x.key);
  const plan=planDeposits(report,new Set([...skip,"unknown"]),example,"usd",.7);
  assert.equal(plan.count,0);
  assert.equal(plan.remaining,report.total);
  assert.equal(plan.history.remainingHits,plan.history.allHits);
  assert.equal(tokenLabel("unknown"),null);
});

test("no stale price or partial chart can create a comparison",()=>{
  const s=structuredClone(example),r=inspect(s),keep=new Set([r.empty[0].key]);
  const preview=limit=>planDeposits(r,keep,s,"usd",limit);
  assert.equal(preview(NaN).history,null);
  assert.equal(preview(-1).history,null);
  s.market.charts.usd=[];
  assert.equal(preview(.8).history,null);
  assert(preview(.8).value>0);
  s.market.spot.last_updated_at-=86400;
  assert.equal(preview(.8).history,null);
  assert.equal(preview(.8).value,null);
  assert.equal(preview(.8).remaining,10196400n);
});

test("a derived program address is not a personal wallet even with an empty system account",async()=>{
  const s=fixture(),row=s.groups[0].rows[0];
  const pda=await associatedKey(s.owner,row.account.data.parsed.info.mint,PROGRAMS[0]);
  assert(ordinaryWallet(s.owner,s.ownerRead.value));
  assert.equal(ordinaryWallet(pda,s.ownerRead.value),false);
  s.owner=row.account.data.parsed.info.owner=pda;
  assert.equal(inspect(s).total,0n);
  assert.equal(kind(s),"review");
  assert.equal(ordinaryWallet("invalid",s.ownerRead.value),false);
});

test("a minimum reached exactly counts in VND and USD, even after setting aside a deposit",()=>{
  for (const [currency,price,lamports,minimum] of [
    ["vnd",1562500,9600000,15000], ["usd",60,4500000,.27], ["usd",62.5,2080000,.13]
  ]) {
    const s=fixture((info,row)=>{row.account.lamports=lamports;});
    s.market.spot[currency]=price;
    const series=s.market.charts[currency].map(([time])=>[time,price]);
    s.market.charts[currency]=series;
    for (const delta of [-1,0,1]) {
      const m=marketValue(s,currency,BigInt(lamports+delta));
      const stats=minimumReport(m.points,minimum);
      assert.equal(stats.hits,delta<0?0:series.length);
      assert.equal(stats.within,delta===0);
      assert.equal(stats.last,delta<0?null:series.at(-1)[0]);
      if(delta===0) assert.equal(m.value,minimum);
    }
    const [first]=s.groups[0].rows;
    const extra=structuredClone(first);
    extra.pubkey=example.groups[0].rows.find(x=>x.pubkey!==first.pubkey).pubkey;
    extra.account.lamports=2039280;
    s.groups[0].rows.push(extra);
    const plan=planDeposits(inspect(s),new Set([extra.pubkey]),s,currency,minimum);
    assert.equal(plan.history.remainingHits,series.length);
    assert.equal(plan.value,minimum);
  }
});

test("a rounded tie at the minimum does not promote a lower quote",()=>{
  const s=structuredClone(example);
  s.market.spot.usd=1e-8;
  s.market.charts.usd=s.market.charts.usd.map(([time])=>[time,1e-8]);
  for(const d of [-1,0,1]){
    const m=marketValue(s,"usd",10n**17n+BigInt(d));
    assert.equal(m.value,1);
    assert.equal(compareQuote(m.exact,1),d);
    const stats=minimumReport(m.points,1);
    assert.equal(stats.hits,d<0?0:169);
    assert.equal(stats.within,d===0);
  }
});

test("a zero balance and scientific notation have well-defined comparisons",()=>{
  assert.equal(compareQuote("0e-22",0),0);
  assert.equal(compareQuote("125e-11",1.25e-9),0);
  assert.equal(compareQuote("125e+19",1.25e21),0);
  assert.equal(compareQuote("1250000000000000001e-7",125000000000),1);
});

import {costLamports, costPreview, neededLamports} from "./demo/core.mjs";
test("total cost accepts whole lamports and refuses ambiguous or fractional amounts",()=>{
  for(const [raw,n] of [["",0n],[" 0 ",0n],["0.000000001",1n],["1.1",1100000000n],
                        ["18446744073.709551615",18446744073709551615n]]) {
    assert.equal(costLamports(raw),n);
    assert.equal(costLamports(sol(n)),n);
  }
  for(const text of ["18446744073.709551616","-1","1e-9","0.0000000001","1,000","1.","+0","00.2",".1",NaN,null,1])
    assert.equal(costLamports(text),null);
});
test("two net amounts both display 15,000 VND but only one passes",()=>{
  const rate=example.market.spot.vnd;
  assert.equal(rate,1519076);
  const plan=planDeposits(inspect(example),new Set([inspect(example).empty.find(r=>tokenLabel(r.mint)==="JitoSOL").key]),example,"vnd",15000);
  const result=cost=>costPreview(plan.remaining,rate,15000,cost);
  const a=result("0.000321976"),b=result("0.000321977");
  assert.deepEqual(a,{cost:321976n,required:9874424n,limit:321976n,left:9874424n,meets:true});
  assert.equal(b.meets,false);
  assert.equal(a.left-b.left,1n);
  for(const row of [a,b])assert.equal(Math.round(rate*Number(row.left)/1e9),15000);
});
test("no price or invalid minimum preserves the SOL result without inventing a verdict",()=>{
  for(const [rate,min] of [[0,1],[undefined,1],[NaN,4],[2,NaN],[Infinity,1],[1,-1],[1,Infinity]]) {
    assert.deepEqual(costPreview(200n,rate,min,"0.000000020"),
      {cost:20n,required:null,limit:null,left:180n,meets:null});
  }
});
test("costs over budget never produce negative proceeds or a positive verdict",()=>{
  for(const cost of ["0.01","oops"]) {
    const result=costPreview(200n,1,0,cost);
    assert.equal(result.left,null);assert.equal(result.meets,null);
  }
  assert.equal(costPreview(200n,1,0,"0.0000002").meets,true);
  assert.equal(costPreview(200n,1,1,"").limit,null);
  assert.equal(costPreview(200n,1,1,"").meets,false);
  assert.throws(()=>costPreview(-1n,10,0,""));
});
test("cost limit uses decimal arithmetic even for large and tiny prices",()=>{
  assert.equal(neededLamports(1.5625e6,15000),9600000n);
  assert.equal(neededLamports(5e-8,1e-12),20000n);
  assert.equal(neededLamports(1e12,1e-9),1n);
  assert.equal(neededLamports(2.5e-8,0),0n);
  assert.equal(neededLamports(0.1,0.3),3000000000n);
});
test("cost ceilings agree with all 64 selections, three currencies and both example minimums",()=>{
  const report=inspect(example);
  for(const [code,mins] of [["vnd",[15000,20000]],["usd",[0.60,0.80]],["eur",[0.60,0.70]]]){
    const rate=example.market.spot[code];
    const cents=BigInt(Math.round(rate*100));
    for(let mask=0;mask<64;mask++){
      const keep=new Set(report.empty.filter((r,i)=>mask & (1<<i)).map(r=>r.key));
      for(const min of mins) {
        const {remaining}=planDeposits(report,keep,example,code,min);
        const goal=BigInt(Math.round(min*100))*1000000000n;
        const run=n=>costPreview(remaining,rate,min,sol(n));
        const {limit,meets}=run(0n);
        assert.equal(meets,remaining*cents>=goal);
        if(!meets){assert.equal(limit,null);continue;}
        assert.equal(run(limit).meets,true);
        assert.ok((remaining-limit)*cents>=goal);
        assert.ok((remaining-limit-1n)*cents<goal);
        if(limit<remaining)assert.equal(run(limit+1n).meets,false);
      }
    }
  }
});

// Nine standard addresses, derived locally from the fixed mint list.
import {quickCheck} from "./demo/core.mjs";
function nineFixture(){
  const rows=example.groups.flatMap(g=>g.rows);
  const calls=[];
  let slots;
  async function read(method,params){
    calls.push(method);
    if(method==="getGenesisHash")return example.genesis;
    assert.equal(method,"getMultipleAccounts");
    const [keys,opts]=params;
    assert.equal(keys[0],example.owner);
    assert.equal(new Set(keys).size,10);
    assert.deepEqual(opts,{encoding:"jsonParsed",commitment:"finalized"});
    const accounts=keys.slice(1).map(key=>rows.find(row=>row.pubkey===key)?.account??null);
    slots={context:{slot:480069613},value:structuredClone([example.ownerRead.value,...accounts])};
    return slots;
  }
  return {calls,read,get reply(){return slots;}};
}
test("Nine-token check on the recorded wallet has narrower coverage than the full snapshot",async()=>{
  const fixture=nineFixture();
  const out=await quickCheck(example.owner,fixture.read);
  assert.deepEqual(fixture.calls,["getGenesisHash","getMultipleAccounts"]);
  assert.equal(out.slot,480069613);
  assert.equal(out.total,4078560n);
  assert.equal(out.rows.length,9);
  assert.deepEqual(out.rows.filter(r=>r.kind==="empty").map(r=>r.name),["JitoSOL","TRUMP"]);
  assert.equal(out.rows.filter(r=>r.kind==="missing").length,5);
  assert.equal(out.rows[1].kind,"occupied");
  assert.equal(out.rows[1].units,"1");
  assert.equal(inspect(example).empty.length,6);
});
test("No account in the shortlist does not imply a complete wallet scan",async()=>{
  const f=nineFixture();
  const out=await quickCheck(example.owner,async(...args)=>{
    const val=await f.read(...args);
    if(val.value)val.value.fill(null,1);
    return val;
  });
  assert.equal(out.total,0n);
  assert.ok(out.rows.every(r=>r.kind==="missing"));
});
test("Nine-token report stops for an incomplete or swapped RPC result",async()=>{
  const f=nineFixture();
  await quickCheck(example.owner,f.read);
  for(const corrupt of [
    x=>x.value.pop(),x=>delete x.value[4],x=>x.context.slot=0,
    x=>x.value[0].executable=true,x=>x.value[1].owner=PROGRAMS[1],
    x=>x.value[1].data.parsed.info.owner=example.groups[0].rows[0].pubkey,
    x=>x.value[2].data.parsed.info.tokenAmount.decimals=7,
    x=>x.value[2].data.parsed.info.tokenAmount.amount="00",
    x=>[x.value[2],x.value[1]]=[x.value[1],x.value[2]]
  ]){
    const copy=structuredClone(f.reply);corrupt(copy);
    await assert.rejects(quickCheck(example.owner,async m=>m==="getGenesisHash"?example.genesis:copy));
  }
});
test("Nine-token report excludes nonstandard authority and treats raw units exactly",async()=>{
  const f=nineFixture();
  const out=await quickCheck(example.owner,async(...args)=>{
    const x=await f.read(...args);
    if(x.value){
      x.value[1].data.parsed.info.closeAuthority=x.value[1].data.parsed.info.mint;
      x.value[9].data.parsed.info.tokenAmount.amount="1";
    }
    return x;
  });
  assert.equal(out.total,0n);
  assert.equal(out.rows[0].kind,"review");
  assert.equal(tokenQuantity(out.rows[8].mint,out.rows[8].units),"0.000001 TRUMP");
});
test("Token-2022 immutable owner counts only with a matching program and layout",async()=>{
  const f=nineFixture();
  const out=await quickCheck(example.owner,async(...args)=>{
    const x=await f.read(...args);
    if(x.value){
      const token=x.value[8]=structuredClone(x.value[1]);
      token.owner=PROGRAMS[1];token.space=token.data.space=170;
      const info=token.data.parsed.info;
      info.tokenAmount.decimals=6;
      info.mint="2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo";
      info.extensions=[{extension:"immutableOwner"}];
    }
    return x;
  });
  assert.equal(out.rows[7].kind,"empty");
  assert.equal(out.total,6117840n);
});
test("Nine-token check rejects invalid input offline and stops at a different network",async()=>{
  let count=0;
  const read=async()=>{count++;return "different";};
  await assert.rejects(quickCheck("not an address",read));
  await assert.rejects(quickCheck(SYSTEM,read));
  assert.equal(count,0);
  await assert.rejects(quickCheck(example.owner,read),/network/);
  assert.equal(count,1);
});

const exampleTime = Date.parse(example.capturedAt);
test("weekly reads share a request per currency and never take a wallet address", async()=>{
  const requests=[];
  const load=quickPrices(async (...args)=>{requests.push(args);return example.market;},()=>exampleTime);
  const vnd=load("vnd"), usd=load("usd");
  assert.equal(load("vnd"),vnd);
  const total=4078560n;
  for (const [code,req] of [["vnd",vnd],["usd",usd],["eur",load("eur")]]) {
    const check=marketValue(await req,code,total);
    assert.equal(check.points.length,example.market.charts[code].length);
    assert.ok(check.points.length>100);
    assert.equal(check.rate,example.market.spot[code]);
    assert.equal(load(code),req);
  }
  assert.deepEqual(requests,[["vnd"],["usd"],["eur"]]);
  assert.throws(()=>load("other"),/currency/);
});

test("different wallet reads and a five minute timeout isolate cached prices", async()=>{
  let time=exampleTime;
  const make=()=>quickPrices(()=>example.market,()=>time);
  const first=make(), second=make();
  const a=first("usd");
  await a;
  assert.notEqual(second("usd"),a);
  time+=299999;
  assert.equal(first("usd"),a);
  time+=1;
  assert.notEqual(first("usd"),a);
});

test("a missing week retains the spot value and allows retry", async()=>{
  const gap=structuredClone(example.market);
  gap.charts.vnd.splice(40,6);
  const seq=[gap,example.market];
  const load=quickPrices(()=>seq.shift(),()=>exampleTime);
  const spot=marketValue(await load("vnd"),"vnd",4078560n);
  assert.ok(spot.value>0);
  assert.deepEqual(spot.points,[]);
  const fresh=marketValue(await load("vnd"),"vnd",4078560n);
  assert.ok(fresh.points.length>100);
  assert.equal(minimumReport(fresh.points,3000).hits,fresh.points.length);
  assert.equal(minimumReport(fresh.points,30000).hits,0);
});

test("an unavailable or stale price cannot produce a weekly verdict", async()=>{
  let n=0;
  const load=quickPrices(()=>{
    if(++n===1)throw Error("offline");
    if(n===2)return {spot:{...example.market.spot,last_updated_at:0},charts:example.market.charts};
    return example.market;
  },()=>exampleTime);
  assert.equal(await load("usd"),null);
  assert.equal(await load("usd"),null);
  assert.ok(await load("usd"));
});

const atRecheck=1797334400000;
const spotAt=(ms,usd=100)=>({usd, last_updated_at:ms/1000});
const priceAt=(ms,minimum=1)=>recheckQuote(spotAt(ms),"usd",10000000n,minimum,atRecheck);
test("a recorded spot cannot stand in for an updated price",()=>{
  assert.equal(priceAt(atRecheck-3601000),null);
  assert.equal(priceAt(atRecheck-3600000).order,0);
  assert.equal(priceAt(atRecheck+61000),null);
  assert.equal(priceAt(atRecheck+60000).order,0);
});
test("a missing currency or price leaves only the SOL result",()=>{
  assert.equal(recheckQuote(spotAt(atRecheck),"vnd",1n,0,atRecheck),null);
  for(const spot of [undefined,null,{},spotAt(atRecheck,0),spotAt(atRecheck,-1),spotAt(atRecheck,Infinity)]){
    assert.equal(recheckQuote(spot,"usd",1n,0,atRecheck),null);
  }
});
test("an empty recheck does not get priced",()=>{
  for(const amount of [-1n,0n,undefined,1]){
    assert.equal(recheckQuote(spotAt(atRecheck),"usd",amount,1,atRecheck),null);
  }
});
test("minimum comparison uses lamports before rounding",()=>{
  for(const d of [-1,0,1]){
    const price=recheckQuote(spotAt(atRecheck),"usd",10000000n+BigInt(d),1,atRecheck);
    assert.equal(price.value.toFixed(2),"1.00");
    assert.equal(price.order,d);
  }
  const spot=spotAt(atRecheck,1562500);
  assert.equal(recheckQuote(spot,"usd",9600000n,15000,atRecheck).order,0);
});
test("incomplete editing leaves the price without a verdict",()=>{
  for(const floor of [NaN,-1,Infinity,null]){
    assert.deepEqual(priceAt(atRecheck,floor),{value:1,stamp:atRecheck/1000,order:null});
  }
});
test("a recheck price ages independently of the saved snapshot",()=>{
  const live=spotAt(atRecheck);
  assert.equal(recheckQuote(live,"usd",10000000n,1,atRecheck).order,0);
  assert.equal(recheckQuote(live,"usd",10000000n,1,atRecheck+3601000),null);
});

import {liveValue, currentSpot} from "./demo/core.mjs";

test("a live result expires at the source clock even while a saved result remains valid",()=>{
  const stamp=example.market.spot.last_updated_at, at=stamp*1000;
  const fresh=liveValue(example,"vnd",4078560n,at+3600000);
  assert.equal(fresh.points.length,169);
  assert.equal(liveValue(example,"vnd",4078560n,at+3600001),null);
  assert.equal(liveValue(example,"vnd",4078560n,at-60001),null);
  assert.equal(liveValue(example,"vnd",4078560n,at-60000).exact,fresh.exact);
  assert.equal(marketValue(example,"vnd",4078560n).exact,fresh.exact);
});

test("neither a bad capture time nor invalid price evidence yields a live amount",()=>{
  const stamp=example.market.spot.last_updated_at, at=stamp*1000;
  for(const t of [undefined,0,NaN,Infinity,stamp+0.3,String(stamp)])assert.equal(currentSpot(t,at),false);
  assert.equal(currentSpot(stamp,NaN),false);
  for(const capturedAt of ["missing",new Date(at-60001).toISOString(),new Date(at+3600001).toISOString()]){
    assert.equal(liveValue({...example,capturedAt},"usd",1n,at),null);
  }
  assert.equal(liveValue(null,"eur",1n,at),null);
  const bad=structuredClone(example);
  bad.market.spot.usd=Number.MAX_VALUE;
  assert.equal(liveValue(bad,"usd",2000000000n,at),null);
});

test("a five-minute cache cannot extend a 59-minute-old quote",async()=>{
  const first=structuredClone(example.market);
  first.spot.last_updated_at=Math.floor(exampleTime/1000)-3599;
  let time=exampleTime, calls=0;
  const read=quickPrices(()=>++calls===1?first:example.market,()=>time);
  const initial=await read("vnd");
  assert.ok(initial);
  time=first.spot.last_updated_at*1000+3600000;
  assert.equal(await read("vnd"),initial);
  time+=1;
  assert.notEqual(await read("vnd"),initial);
  assert.equal(calls,2);
});

import {depositCount} from "./demo/core.mjs";

test("one unchanged wallet, two prices and different minimum counts",()=>{
  const amounts=inspect(example).empty.map(x=>x.lamports);
  assert.equal(depositCount(amounts,example.market.spot.vnd,15000).count,5);
  assert.equal(depositCount(amounts,1454865,15000).count,6);
  assert.equal(depositCount(amounts,example.market.spot.vnd,20000).count,null);
  assert.equal(depositCount(amounts,example.market.spot.vnd,0).count,0);
});

test("minimum count uses raw amounts and keeps the evidence order",()=>{
  const amounts=Object.freeze([1,0,1000000000,10]);
  assert.equal(depositCount(amounts,1,1).count,1);
  assert.equal(depositCount(amounts,1,1.000000001).count,2);
  assert.equal(depositCount(amounts,1,1.000000011).count,3);
  assert.equal(depositCount(amounts,1,1.000000012).count,null);
  assert.equal(depositCount([Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER],1,18014398).covered,18014398509481982n);
  assert.equal(depositCount([],3,1).count,null);
  assert.equal(depositCount([3],2,0.000000006).count,1);
  assert.equal(depositCount([3],2,0.00000000601).count,null);
  for(const v of [-1,1.2,NaN,Infinity,"19",Number.MAX_SAFE_INTEGER+1])
    assert.equal(depositCount([v],1,1),null);
  for(const v of [-1,Infinity,NaN,null,undefined]) {
    assert.equal(depositCount([1],v,1),null);
    assert.equal(depositCount([1],1,v),null);
  }
});

test("small uneven deposits match enumeration of every subset",()=>{
  let cases=0;
  for(let x=0;x<256;x++){
    const a=Array.from({length:4},(_,i)=>(x>>(2*i))&3);
    const totals=[0,0,0,0,0];
    for(let mask=0;mask<16;mask++){
      const sub=a.filter((_,i)=>mask&(1<<i));
      totals[sub.length]=Math.max(totals[sub.length],sub.reduce((s,v)=>s+v,0));
    }
    for(const price of [250000000,1250000000,2000000000]) for(let k=0;k<=32;k++){
      const trial=depositCount(a,price,k/4);
      const best=totals.findIndex(x=>4*x*price>=k*1e9);
      assert.equal(trial.count,best<0?null:best);
      assert.equal(trial.covered,BigInt(totals[best<0?4:best]));
      assert.equal(trial.smaller,best>0?BigInt(totals[best-1]):null);
      cases++;
    }
  }
  assert.equal(cases,25344);
});

// The saved wallet is only an example. Test every recorded price against
// all possible subsets without using the implementation's sorted prefixes.
import {weeklyCounts} from "./demo/core.mjs";
const fixed=inspect(example).empty.map(row=>row.lamports);
test("the saved week needs five or six deposits and has eight changes",()=>{
  const report=weeklyCounts(fixed,example,"vnd",15000);
  assert.deepEqual(report.groups,[[5,156],[6,13]]);
  assert.equal(report.samples,169);
  assert.equal(report.changes.length,8);
  const {size,amount,from,to}=report.changes[0];
  assert.equal(size,5);
  assert.equal(amount,10196400n);
  assert.deepEqual([from.time,to.time],[Date.UTC(2026,11,5),Date.UTC(2026,11,5,1)]);
  assert.deepEqual([from.meets,to.meets],[true,false]);
  assert.deepEqual(weeklyCounts(fixed,example,"vnd",20000).groups,[[6,15],[null,154]]);
});

test("every counted transition agrees with an exhaustive subset search",()=>{
  for(const amounts of [fixed,[340000,2300000,5700000,1,0,3100000]]) {
    const combos=Array.from({length:2**amounts.length},(_,mask)=>{
      const kept=amounts.filter((_,i)=>mask&(1<<i));
      return [kept.length,kept.reduce((sum,n)=>sum+n,0)];
    }).sort(([a],[b])=>a-b);
    for(const [code,minima] of [["vnd",[1,15000,20000,30000]],["usd",[.1,.6,.8,1]],["eur",[.1,.6,.7,1]]]){
      for(const limit of minima) {
        const counts=new Map(),flips=[];
        let previous;
        for(const [time,rate] of example.market.charts[code]) {
          const count=combos.find(([,n])=>n*rate>=1e9*limit)?.[0]??null;
          counts.set(count,(counts.get(count)??0)+1);
          if(previous!==undefined && previous!==count) flips.push([time,previous,count]);
          previous=count;
        }
        const r=weeklyCounts(amounts,example,code,limit);
        assert.deepEqual(new Map(r.groups),counts);
        assert.deepEqual(r.changes.map(c=>[c.to.time,c.from.count,c.to.count]),flips);
        for(const c of r.changes)assert.notEqual(c.from.meets,c.to.meets);
      }
    }
  }
});

test("an exact boundary, a one-lamport miss and a return to the boundary",()=>{
  const s=structuredClone(example);
  for(const p of s.market.charts.vnd)p[1]=1562500;
  s.market.charts.vnd[1][1]=1562499.9999999998;
  const amounts=[1,9600000];
  const result=weeklyCounts(amounts,s,"vnd",15000);
  assert.deepEqual(result.groups,[[1,168],[2,1]]);
  assert.deepEqual(result.changes.map(c=>c.from.meets),[true,false]);
  assert.deepEqual(amounts,[1,9600000]);
  assert.deepEqual(weeklyCounts([9599999],s,"vnd",15000).groups,[[null,169]]);
  assert.deepEqual(weeklyCounts([0],s,"vnd",1).changes,[]);
});

test("invalid minima, missing history and incomplete charts have no weekly counts",()=>{
  for(const n of [-1,0,NaN,Infinity,undefined])assert.equal(weeklyCounts(fixed,example,"vnd",n),null);
  for(const a of [null,[],[0.1],[-1],["100"],[Number.MAX_SAFE_INTEGER+1]])
    assert.equal(weeklyCounts(a,example,"usd",1),null);
  const s=structuredClone(example);
  s.market.charts.vnd.splice(35,4);
  assert.equal(weeklyCounts(fixed,s,"vnd",15000),null);
  assert.equal(weeklyCounts(fixed,example,"xyz",1),null);
  assert.equal(weeklyCounts(fixed,null,"usd",1),null);
});
