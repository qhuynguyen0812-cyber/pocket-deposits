import {inspect, inspectSingle, recheckBatch, marketValue, sol, address, PROGRAMS} from "./core.mjs";
const $ = id => document.getElementById(id);
const local = location.hostname === "127.0.0.1" && location.port === "8914";
$("scan").hidden = !local; $("localguide").hidden = local;
const thresholds = {vnd:20000,usd:1,eur:1};
const names = {empty:"Empty accounts to review",occupied:"Accounts still holding tokens",wrapped:"Wrapped SOL accounts",review:"Accounts needing a closer look"};
let data, result, currentMarket, version = 0;
let verifiedTotal;
let verifiedStatus = "";
let refreshed = new Map();
let requestNumber = 0;
const currency = () => $("currency").value;
function money(value) {
  return new Intl.NumberFormat(currency()==="vnd"?"vi-VN":"en-US",{style:"currency",currency:currency().toUpperCase(),maximumFractionDigits:currency()==="vnd"?0:2}).format(value);
}
function short(key) {return key.slice(0,6)+"…"+key.slice(-5);}
function el(tag, text) {const node=document.createElement(tag);node.textContent=text;return node;}
function activity(text) {$("notice").textContent=text;}
function when(t){return new Date(t).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"})+" UTC";}
function showVerifiedValue() {
  const price=verifiedTotal==null ? null : marketValue(refreshed.get(currency())||data,currency(),verifiedTotal);
  $("verifyValue").textContent=price ? money(price.value)+" at the CoinGecko price from "+when(price.stamp*1000)+"." : "";
}
function groups() {
  const host=$("groups");host.replaceChildren();
  for (const [kind,name] of Object.entries(names)) {
    const rows=result.rows.filter(x=>x.kind===kind);
    if (!rows.length) continue;
    const group=el("details",""); group.append(el("summary",name+" · "+rows.length));
    for (const row of rows) {
      const detail=el("details","");detail.className="account";
      const raw=Number.isSafeInteger(row.lamports)&&row.lamports>=0 ? sol(row.lamports)+" SOL" : "Balance unavailable";
      detail.append(el("summary",short(row.key)+" · "+raw),el("p",row.why));
      const link=el("a","Check account on Solana Explorer ↗");link.href="https://explorer.solana.com/address/"+row.key;link.target="_blank";link.rel="noreferrer";
      const use=el("button","Use for live lookup");use.type="button";use.onclick=()=>{
        singleId++;$("oneKey").value=row.key;$("oneKey").focus();$("oneResult").textContent="";
      };
      detail.append(el("p","Mint: "+(row.mint||"unknown")),link,document.createTextNode(" · "),use);group.append(detail);
    }
    host.append(group);
  }
  if(!result.rows.length) host.append(el("p","This address has no accounts under either supported token program."));
}
function compare() {
  const n=$("threshold").valueAsNumber;
  $("frequency").textContent="";
  if(!Number.isFinite(n)||n<0){$("comparison").textContent="Enter a minimum of zero or more.";return;}
  thresholds[currency()]=n;
  if(!result.empty.length){$("comparison").textContent="No empty accounts passed the checks at these slots.";return;}
  if(!currentMarket){$("comparison").textContent="A dated CoinGecko price is needed to compare your minimum.";return;}
  const difference=currentMarket.value-n;
  const lessThanUnit = Math.abs(difference)>0 && Math.abs(difference)<(currency()==="vnd"?0.5:0.005);
  const delta=lessThanUnit?"Less than "+(currency()==="vnd"?"₫1":money(.01)):money(Math.abs(difference));
  $("comparison").textContent=(difference===0?"Exactly at your minimum":delta+(difference>0?" above":" below")+" your minimum")+" at the recorded price, before any fees.";
  const points=currentMarket.points;
  if(points.length){
    const above=points.filter(([, value])=>value>=n).length;
    $("frequency").textContent="At or above this minimum at "+above+" of "+points.length+" price observations in the past week.";
  }
}
function draw() {
  const canvas=$("chart");const points=currentMarket?.points||[];
  canvas.hidden=!points.length;
  if(!points.length){$("range").textContent="Weekly range unavailable";$("chartdates").textContent="Insufficient price history for this currency.";return;}
  const vals=points.map(p=>p[1]), lo=Math.min(...vals), hi=Math.max(...vals);
  $("range").textContent=money(lo)+" – "+money(hi);
  const fmt=t=>new Date(t).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"});
  $("chartdates").textContent=fmt(points[0][0])+" – "+fmt(points.at(-1)[0])+" UTC · "+points.length+" prices";
  const rect=canvas.getBoundingClientRect(), ratio=window.devicePixelRatio||1;
  canvas.width=Math.max(1,Math.round(rect.width*ratio));canvas.height=Math.max(1,Math.round(rect.height*ratio));
  const ctx=canvas.getContext("2d");ctx.scale(ratio,ratio);
  const w=rect.width,h=rect.height,first=points[0][0],span=points.at(-1)[0]-first;
  const xy=points.map(([t,v])=>[2+(w-4)*(t-first)/span,lo===hi?h/2:6+(h-12)*(hi-v)/(hi-lo)]);
  ctx.beginPath();ctx.moveTo(xy[0][0],h);for(const [x,y] of xy)ctx.lineTo(x,y);ctx.lineTo(xy.at(-1)[0],h);ctx.closePath();ctx.fillStyle="#deebcb";ctx.fill();
  ctx.beginPath();xy.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle="#357052";ctx.lineWidth=2;ctx.stroke();
}
function render() {
  if(!data)return;
  currentMarket=marketValue(refreshed.get(currency())||data,currency(),result.total);
  $("amount").textContent=currentMarket?money(currentMarket.value):sol(result.total)+" SOL";
  $("under").textContent=currentMarket ? sol(result.total)+" SOL · priced "+when(currentMarket.stamp*1000) : "Fiat price unavailable for this snapshot";
  $("count").textContent=result.empty.length+" of "+result.rows.length+" accounts";
  $("unit").textContent=currency().toUpperCase();$("threshold").value=thresholds[currency()];
  compare();draw();showVerifiedValue();
}
function show(snapshot,label,id) {
  if(id!==version)return;
  const checked=inspect(snapshot); data=snapshot;result=checked;
  verifiedTotal=undefined;
  verifiedStatus="";
  $("verifyGroup").hidden=!result.rows.length;
  $("verifyRecorded").disabled=false;
  $("verifyStatus").textContent="";
  $("verifyChanges").replaceChildren();
  $("verifyChanges").hidden=true;
  $("report").hidden=false;$("source").textContent=label+" · "+short(data.owner);
  $("evidence").textContent="Captured "+when(data.capturedAt)+". Finalized slots "+data.groups.map(x=>x.slot).join(" / ")+".";
  refreshed=new Map(); requestNumber++; $("reprice").disabled=false;$("priceStatus").textContent="";
  $("choose").open=false;activity("");groups();render();
}
function error(id,msg){if(id===version)activity(msg+(data?" The previous report is still displayed.":""));}
async function sample(){
  const id=++version;activity("Opening documented public example…");
  try {const r=await fetch("./sample.json");if(!r.ok)throw Error();show(await r.json(),"Public example",id);}
  catch{error(id,"Could not open the example.");}
}
$("sample").onclick=sample;
$("currency").onchange=()=>{requestNumber++;$("reprice").disabled=false;$("priceStatus").textContent="";render();};$("threshold").oninput=compare;
$("reprice").onclick=async()=>{
  const c=currency(),id=++requestNumber;
  $("reprice").disabled=true;$("priceStatus").textContent="Checking CoinGecko…";
  const endpoint="https://api.coingecko.com/api/v3";
  async function get(path) {
    const reply=await fetch(endpoint+path,{signal:AbortSignal.timeout(12000),credentials:"omit"});
    if(!reply.ok)throw Error("Price unavailable");
    return reply.json();
  }
  try {
    const [price,history]=await Promise.all([
      get("/simple/price?ids=solana&vs_currencies="+c+"&include_last_updated_at=true"),
      get("/coins/solana/market_chart?vs_currency="+c+"&days=7").catch(()=>({prices:[]}))
    ]);
    if(id!==requestNumber)return;
    const updated={capturedAt:new Date().toISOString(),market:{spot:price.solana,charts:{[c]:history.prices}}};
    const checked=marketValue(updated,c,result.total);
    if(!checked)throw Error("Invalid price");
    refreshed.set(c,updated);render();
    $("priceStatus").textContent="Repriced the recorded SOL amount. Wallet slots are shown below.";
  } catch {
    if(id===requestNumber)$("priceStatus").textContent="CoinGecko could not supply a fresh price. Showing the previous figures.";
  } finally {if(id===requestNumber)$("reprice").disabled=false;}
};
$("scan").onsubmit=async e=>{
  e.preventDefault();const key=$("address").value.trim(),id=++version;
  if(!address(key)){error(id,"Enter a valid public Solana address.");return;}
  activity("Reading finalized accounts and CoinGecko prices…");
  try {const r=await fetch("/scan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({address:key})});
    if(!r.ok)throw Error();const snapshot=await r.json();if(snapshot.owner!==key)throw Error();show(snapshot,"Wallet check",id);}
  catch{error(id,"Could not complete this lookup.");}
};
$("file").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;const id=++version;
  try{if(file.size>16000000)throw Error();show(JSON.parse(await file.text()),"Imported snapshot",id);}
  catch{error(id,"Could not read this snapshot.");}
  e.target.value="";
};
new ResizeObserver(()=>{if(data)draw();}).observe($("chart").parentElement);
let singleId=0;
$("oneKey").oninput=()=>{singleId++;$("oneResult").textContent="";};
$("one").onsubmit=async e=>{
  e.preventDefault();const id=++singleId,key=$("oneKey").value.trim();
  const out=$("oneResult");
  if(!address(key)){out.textContent="Enter a valid token account address.";return;}
  out.textContent="Checking mainnet…";
  try {
    const options={commitment:"finalized",encoding:"jsonParsed"};
    const [network,token]=await Promise.all([rpc("getGenesisHash",[]),rpc("getAccountInfo",[key,options])]);
    if(network!=="5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d")throw Error();
    if(id!==singleId)return;
    if(!token.value){out.textContent="No account exists at this address at finalized slot "+token.context.slot+".";return;}
    const owner=token.value?.data?.parsed?.info?.owner;
    if(!PROGRAMS.includes(token.value.owner)||!address(owner)||token.value?.data?.parsed?.type!=="account"){out.textContent="This address is not a parsed token account. Choose the token account from Explorer.";return;}
    const read=await rpc("getAccountInfo",[owner,{...options,minContextSlot:token.context.slot}]);
    const checked=inspectSingle(key,token,read,owner);if(id!==singleId)return;
    const amount=Number.isSafeInteger(checked.lamports)?sol(checked.lamports)+" SOL held. ":"";
    out.textContent=checked.why+". "+amount+"Token owner: "+owner+". Finalized slot "+checked.slot+".";
  } catch{if(id===singleId)out.textContent="The public RPC could not complete this check. Try again later.";}
};

async function rpc(method,params) {
    const r=await fetch("https://solana-rpc.publicnode.com",{
      method:"POST",headers:{"Content-Type":"application/json"},credentials:"omit",
      signal:AbortSignal.timeout(12000),body:JSON.stringify({id:1,jsonrpc:"2.0",method,params})
    });
    if(!r.ok)throw Error("RPC unavailable");
    const j=await r.json();if(j.error||j.result===undefined)throw Error("RPC unavailable");
    return j.result;
}

$("verifyRecorded").onclick=async()=>{
  const snapshot=data, rows=result.rows, button=$("verifyRecorded"), status=$("verifyStatus");
  const changes=$("verifyChanges");
  button.disabled=true;
  status.textContent="Checking the recorded addresses on mainnet…";
  try {
    const genesis=await rpc("getGenesisHash",[]);
    if(genesis!==snapshot.genesis)throw Error("Wrong network");
    let minimumSlot=Math.max(...snapshot.groups.map(group=>group.slot));
    let firstSlot, lastSlot, total=0n, count=0;
    const differences=[];
    // PublicNode accepts ten addresses per call, including the wallet.
    const tokensPerBatch=9;
    for(let offset=0;offset<rows.length;offset+=tokensPerBatch){
      if(data!==snapshot)return;
      const batch=rows.slice(offset,offset+tokensPerBatch);
      const keys=[snapshot.owner,...batch.map(row=>row.key)];
      const read=await rpc("getMultipleAccounts",[keys,{encoding:"jsonParsed",commitment:"finalized",minContextSlot:minimumSlot}]);
      const checked=recheckBatch(snapshot.owner,batch,read,minimumSlot);
      firstSlot??=read.context.slot; lastSlot=minimumSlot=read.context.slot;
      for(const [index,row] of checked.entries()){
        const previous=batch[index];
        if(row.eligible){
          count++; total+=BigInt(row.lamports);
          if(previous.kind!=="empty"){
            differences.push(el("li",short(row.key)+" · Newly eligible: "+sol(row.lamports)+" SOL"));
          } else if(row.lamports!==previous.lamports){
            differences.push(el("li",short(row.key)+" · "+sol(previous.lamports)+" → "+sol(row.lamports)+" SOL"));
          }
        } else if(previous.kind==="empty"){
          differences.push(el("li",short(row.key)+" · No longer eligible: "+row.why));
        }
      }
    }
    if(data!==snapshot)return;
    const slots=firstSlot===lastSlot?"slot "+firstSlot:"slots "+firstSlot+"–"+lastSlot;
    verifiedStatus=count+" of "+rows.length+" recorded accounts qualify. "+
      sol(total)+" SOL at finalized "+slots+".";
    status.textContent=verifiedStatus;
    verifiedTotal=total; showVerifiedValue();
    changes.replaceChildren(...differences); changes.hidden=!differences.length;
  } catch {
    if(data===snapshot)status.textContent="Could not verify the full set. "+
      (verifiedStatus ? "Last successful check: "+verifiedStatus : "The report above shows the saved snapshot.");
  } finally {
    if(data===snapshot)button.disabled=false;
  }
};
sample();
