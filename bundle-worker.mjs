// Build one deployable ES module from a fixed allowlist. No filesystem access at runtime.
import {readFileSync, writeFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const read = path => readFileSync(new URL(path, import.meta.url),"utf8");

const assets = {};
for (const [file,type] of Object.entries({
  "index.html":"text/html", "style.css":"text/css", "app.mjs":"text/javascript",
  "core.mjs":"text/javascript", "snapshot.mjs":"text/javascript", "sample.json":"application/json",
  "start.html":"text/html", "start.css":"text/css",
  "start.mjs":"text/javascript", "lesson.mjs":"text/javascript"
})) {
  let content = read("./demo/"+file);
  if (file==="index.html") content=content.replace("<head>",'<head><meta name="wallet-service" content="hosted">');
  assets["/"+file] = [type+"; charset=utf-8", content];
}
export const source=read("./demo/core.mjs")+"\n"+read("./wallet-read.mjs").replace(/^import .*?;$/m, "")+
  "\nconst assets = "+JSON.stringify(assets)+";\n"+`
export default {
  async fetch(request) {
    const {pathname} = new URL(request.url);
    if (pathname==="/scan") return walletResponse(request);
    const asset=assets[pathname==="/" ? "/index.html" : pathname];
    if (!asset || !["GET","HEAD"].includes(request.method)) return new Response("Not found", {status:404});
    return new Response(request.method==="HEAD"?null:asset[1], {headers:{
      "Content-Type":asset[0], "X-Content-Type-Options":"nosniff",
      "Referrer-Policy":"no-referrer", "Cache-Control":"no-cache"
    }});
  }
};
`;
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error("Pass a new output path for the worker module");
  writeFileSync(process.argv[2],source,{flag:"wx"});
}
