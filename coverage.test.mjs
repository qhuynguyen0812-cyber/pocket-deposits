import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {coverageOf,planDeposits,quickCheck,PROGRAMS} from "./demo/core.mjs";

const source=readFileSync(new URL("./demo/sample.json",import.meta.url),"utf8");
const saved=()=>JSON.parse(source);
const all=s=>s.groups.flatMap(g=>g.rows);
const jito=s=>all(s).find(x=>x.pubkey==="384nokbcCkePurxFnCA5R2Bu5xS4XQvdmEqa7nqqbBDq");
const view=(c,s,n=15000,code="vnd")=>planDeposits(c.report,c.outside,s,code,n);

test("one capture gives two deposits inside and four outside the nine addresses",async()=>{
  const s=saved(), c=await coverageOf(s);
  assert.deepEqual(c.accounts.map(x=>x.name).filter(Boolean).sort(),["JitoSOL","TRUMP"]);
  assert.equal(c.outside.size,4);
  assert.equal(c.report.rows.length,41);
  assert.equal(c.report.total,12235680n);
  const byKey=new Map(all(s).map(row=>[row.pubkey,row.account]));
  const same=await quickCheck(s.owner,async(method,params)=>{
    if(method==="getGenesisHash")return s.genesis;
    assert.equal(method,"getMultipleAccounts");
    return {context:{slot:s.groups[0].slot},value:params[0].map(key=>
      key===s.owner?s.ownerRead.value:byKey.get(key)??null)};
  });
  assert.equal(same.total,4078560n);
  assert.equal(view(c,s).remaining,same.total);
  assert.equal(view(c,s).reserved,8157120n);
  assert.deepEqual(s,saved());
});

test("one common week changes 169 decisions at 15k and 15 at 20k",async()=>{
  const s=saved(), c=await coverageOf(s);
  for (const [minimum,allHits] of [[0,169],[15000,169],[20000,15],[30000,0]]) {
    assert.deepEqual(view(c,s,minimum).history,{samples:169,allHits,remainingHits:minimum===0?169:0});
  }
  for(const code of ["usd","eur"])assert.deepEqual(view(c,s,0.6,code).history,
    {samples:169,allHits:169,remainingHits:0});
  assert.equal(view(c,s,NaN).history,null);
});

test("same mint at another address contributes only to the wider scope",async()=>{
  const s=saved(), copy=structuredClone(jito(s));
  copy.pubkey=PROGRAMS[1];
  s.groups.find(g=>g.program===copy.account.owner).rows.unshift(copy);
  const c=await coverageOf(s);
  assert.ok(c.outside.has(copy.pubkey));
  assert.equal(view(c,s).remaining,4078560n);
  assert.equal(c.report.total,14274960n);
});

test("an occupied account drops out even when its decimal display would round to zero",async()=>{
  const s=saved();
  jito(s).account.data.parsed.info.tokenAmount.amount="1";
  const c=await coverageOf(s);
  assert.equal(c.accounts.length,5);
  assert.equal(c.report.total,10196400n);
  assert.equal(view(c,s).remaining,2039280n);
});

test("missing prices leave the address audit and no invented weekly count",async()=>{
  const s=saved(), c=await coverageOf(s);
  s.market.charts.vnd.splice(50,6);
  assert.equal(view(c,s).history,null);
  s.market=null;
  assert.equal(view(c,s).value,null);
  assert.equal(view(c,s).remaining,4078560n);
});

test("inconsistent recorded evidence is never classified as an extra deposit",async()=>{
  for (const change of [r=>r.mint=PROGRAMS[1],r=>r.owner=PROGRAMS[0],r=>r.tokenAmount.decimals=1]) {
    const s=saved();
    change(jito(s).account.data.parsed.info);
    await assert.rejects(coverageOf(s),/incomplete/);
  }
  const s=saved();
  s.groups[0].rows.push(structuredClone(jito(s)));
  await assert.rejects(coverageOf(s),/duplicate/);
});

test("a wallet without empty accounts does not inherit the example",async()=>{
  const s=saved();
  for(const g of s.groups)g.rows=[];
  const c=await coverageOf(s);
  assert.equal(c.accounts.length,0);
  assert.equal(c.outside.size,0);
  assert.equal(c.report.total,0n);
});
