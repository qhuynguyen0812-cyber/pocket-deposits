// Serve the same five assets and wallet reader as the Worker without extra packages.
import {createServer} from "node:http";
import {source} from "./bundle-worker.mjs";
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const origin="http://127.0.0.1:8963";
createServer(async(req,res)=>{
  try {
    if(req.headers.host!=="127.0.0.1:8963" || !req.url.startsWith("/") || req.url.startsWith("//")){
      res.writeHead(400).end();
      return;
    }
    const request=new Request(origin+req.url,{
      method:req.method,headers:req.headers,
      ...(req.method==="POST" ? {body:req,duplex:"half"} : {})
    });
    const response=await worker.fetch(request);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
}).listen(8963,"127.0.0.1",()=>console.log("Open "+origin));
