import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {example, timeline, byDay} from "./demo/lesson.mjs";
import {source} from "./bundle-worker.mjs";

const bytes = readFileSync(new URL("./demo/sample.json", import.meta.url));
const data = await example(bytes);
test("the walkthrough describes the exact pair at the same slot", () => {
  assert.deepEqual(data.precise, ["0 JitoSOL","0.000001 USDC"]);
  assert.equal(data.deposit,"0.00203928");
  assert.equal(data.slot,480069613);
});

test("even a valid but different snapshot cannot inherit these labels", async () => {
  const changed = JSON.parse(bytes);
  changed.market.charts.vnd[0][1] += 1;
  await assert.rejects(example(Buffer.from(JSON.stringify(changed))), /snapshot/);
  await assert.rejects(example(bytes.subarray(0,100)), /snapshot/);
});

for (const [limit,keep,count] of [[15000,false,169],[20000,false,15],[15000,true,156],[20000,true,0]]) {
  test("check every raw quote at " + limit + " VND with " + (keep ? "five" : "six") + " deposits", () => {
    const result = timeline(data,limit,keep);
    const units = keep ? 10196400n : 12235680n;
    const expected = JSON.parse(bytes).market.charts.vnd.map(([,price]) => {
      const [whole,frac=""] = String(price).split(".");
      return BigInt(whole+frac) * units >= BigInt(limit) * 1000000000n * 10n**BigInt(frac.length);
    });
    assert.deepEqual(result.hits,expected);
    assert.equal(result.count,count);
    assert.equal(result.amount, keep ? "0.0101964" : "0.01223568");
    const days = byDay(data,result.hits);
    assert.deepEqual(days.map(d=>d.flags.length),[19,24,24,24,24,24,24,6]);
    assert.deepEqual(days.flatMap(d=>d.flags),expected);
    assert.deepEqual(days.map(d=>new Date(d.time).getUTCDate()),[4,5,6,7,8,9,10,11]);
  });
}

test("an exact tie counts while an almost identical lower value does not", () => {
  const points = ["149999999999999999e-13","15000","150000000000000001e-13"].map((s,i)=>[i,Number(s),s]);
  assert.ok(points.every(p=>p[1]===15000));
  assert.deepEqual(timeline({book:[{points}]},15000,false).hits,[false,true,true]);
});

test("bad UI options or missing observations never produce a plausible chart", () => {
  for(const n of [0,NaN,undefined,19999,"20000"]) assert.throws(()=>timeline(data,n,false),/settings/);
  assert.throws(()=>timeline(data,20000,1),/settings/);
  assert.throws(()=>byDay(data,[]),/length/);
});

test("the packaged app serves the same lesson bytes for both languages", async () => {
  const {default:app} = await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
  for (const path of ["start.html","start.css","start.mjs","lesson.mjs","core.mjs","sample.json"]) {
    const reply=await app.fetch(new Request("https://demo.test/"+path+"?lang=vi"));
    assert.equal(reply.status,200);
    assert.deepEqual(Buffer.from(await reply.arrayBuffer()),readFileSync(new URL("./demo/"+path,import.meta.url)));
  }
  assert.equal((await app.fetch(new Request("https://demo.test/lesson.test.mjs"))).status,404);
});
