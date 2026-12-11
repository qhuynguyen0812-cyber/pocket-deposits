import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {inspect, inspectSingle, recheckBatch, marketValue, address, sol, PROGRAMS, SYSTEM} from "./demo/core.mjs";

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
