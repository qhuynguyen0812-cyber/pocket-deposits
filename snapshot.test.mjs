import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {inspect} from "./demo/core.mjs";
import {savedExample,importSnapshot,RepeatedField} from "./demo/snapshot.mjs";
import {source} from "./bundle-worker.mjs";
const bytes=readFileSync(new URL("./demo/sample.json",import.meta.url));
const read=s=>importSnapshot(Buffer.from(s));

test("both views use the same recording, and a file import gives the same total",async()=>{
  const saved=await savedExample(bytes);
  assert.deepEqual(saved,importSnapshot(bytes));
  const report=inspect(saved);
  assert.equal(report.empty.length,6);
  assert.equal(report.total,12235680n);
});

test("a repeated raw amount could add a seventh deposit to the estimate",()=>{
  const text=bytes.toString().replace('"amount":"1"','"amount":"1","amou\\u006et":"0"');
  const naive=inspect(JSON.parse(text));
  assert.equal(naive.empty.length,7);
  assert.equal(naive.total,14274960n);
  assert.throws(()=>read(text),RepeatedField);
});

test("reject ambiguity at every level, even identical values and escaped names",()=>{
  for(const text of [
    '{"owner":1,"owner":1}', '{"amount":"0","amount":"1"}',
    '{"sample":[{"owner":1, "\\u006fwner" \n :2}]}',
    '{"a":[{"b":0}],"a":3}', '{"":0,"":null}',
    '{"quote\\"":4,"quote\\u0022":5}', '{"__proto__":0,"__proto__":1}',
    '{"charts":{"vnd":[[1,3]],"vnd":[[1,4]]}}'
  ]) assert.throws(()=>read(text),RepeatedField);
});

test("allow framing characters, quoted text and sibling objects with the same keys",()=>{
  const document={"😃":"x", text:'{ ] : "amount":0,\\\\"amount" }', nested:[{a:1},{a:2}], "a\\":"b"};
  assert.deepEqual(read("\ufeff"+JSON.stringify(document,null,2)),document);
  assert.deepEqual(read('{"a\\\\":0,"a":1}'),{"a\\":0,a:1});
});

test("refuse broken UTF-8, invalid JSON and oversized files",()=>{
  assert.throws(()=>importSnapshot(Buffer.from([34,255,34])),TypeError);
  for(const bad of ['"unclosed','{"a":1,}', '[3]null']) assert.throws(()=>read(bad),SyntaxError);
  assert.throws(()=>importSnapshot(new Uint8Array(16_000_001)),/too large/);
});

test("bound mixed nesting before parsing, ignoring brackets inside strings",()=>{
  const nested=n=>'{"rows":['.repeat(n)+'"'+"]}".repeat(80)+'"'+']}'.repeat(n);
  assert.deepEqual(read(nested(32)),JSON.parse(nested(32)));
  assert.throws(()=>read(nested(33)),/deeply nested/);
  assert.throws(()=>read("[".repeat(100000)),/deeply nested/);
  for(const bad of ['"x\\','["x":0]','"x":1','[{}]{}']) assert.throws(()=>read(bad),SyntaxError);
});

test("unreadable mint metadata puts an otherwise empty account into review",()=>{
  const snapshot=importSnapshot(bytes);
  const key=inspect(snapshot).empty[0].key;
  const row=snapshot.groups.flatMap(g=>g.rows).find(r=>r.pubkey===key);
  row.account.data.parsed.info.mint={toString:null};
  const report=inspect(read(JSON.stringify(snapshot)));
  assert.equal(report.empty.length,5);
  assert.equal(report.rows.find(r=>r.key===key).kind,"review");
  assert.equal(report.total,12235680n-2039280n);
});

test("custom files can change but cannot replace the named example",async()=>{
  const altered=Buffer.concat([bytes,Buffer.from("\n")]);
  assert.equal(inspect(importSnapshot(altered)).total,12235680n);
  await assert.rejects(savedExample(altered),/snapshot/);
});

test("the preview and worker serve the importer, but no test fixtures",async()=>{
  const {default:app}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
  const get=name=>app.fetch(new Request("https://demo.test/"+name));
  const reply=await get("snapshot.mjs");
  assert.equal(reply.status,200);
  assert.deepEqual(Buffer.from(await reply.arrayBuffer()),readFileSync(new URL("./demo/snapshot.mjs",import.meta.url)));
  assert.equal((await get("snapshot.test.mjs")).status,404);
});
