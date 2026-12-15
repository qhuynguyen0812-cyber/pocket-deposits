import {extraMints, weeklyCounts, depositCount, liveValue, currentSpot, recheckQuote, coverageOf, quickPrices, quickCheck, costPreview, compareQuote, planDeposits, tokenLabel, compareDeposits, tokenQuantity, depositExample, checkDeposit, inspect, inspectSingle, recheckBatch, marketValue, minimumReport, sol, address, PROGRAMS} from "./core.mjs?v=scope8";
import {savedExample,importSnapshot,RepeatedField} from "./snapshot.mjs";
const $ = id => document.getElementById(id);
const local = location.hostname === "127.0.0.1" && location.port === "8914";
const hosted = document.querySelector('meta[name="wallet-service"]')?.content === "hosted";
if (hosted || local) $("choose").querySelector("summary").textContent = "Change wallet";
$("scan").hidden = !(hosted || local);
$("localguide").hidden = hosted || local;
$("liveExample").hidden = !(hosted || local);
if(local) $("privacy").textContent="Your local server sends the public address to Solana. CoinGecko receives only a request for prices.";
const thresholds = {vnd:20000,usd:1,eur:1};
const names = {empty:"Empty accounts to review",occupied:"Accounts still holding tokens",wrapped:"Wrapped SOL accounts",review:"Accounts needing a closer look"};
let data, result, currentMarket, version = 0, showingExample = false;
let verifiedTotal, verifiedSpot, verifiedBalances=[];
let verifiedPricing=false, quoteVersion=0, quoteExpiry;
let verifiedStatus = "";
let refreshed = new Map();
let requestNumber = 0;
const currency = () => $("currency").value;
function money(value) {
  return new Intl.NumberFormat(currency()==="vnd"?"vi-VN":"en-US",{style:"currency",currency:currency().toUpperCase(),maximumFractionDigits:currency()==="vnd"?0:2}).format(value);
}
function short(key) {return key.slice(0,6)+"…"+key.slice(-5);}
function el(tag, text) {const node=document.createElement(tag);node.textContent=text;return node;}
function activity(text,busy=false) {
  $("notice").textContent=text;
  $("scanStatus").textContent=$("choose").open ? text : "";
  lockScan(busy);
}
function lockScan(busy) {
  $("scan").querySelector("button").disabled=busy;
  $("liveExample").disabled=busy;
  $("scan").setAttribute("aria-busy",String(busy));
}
function when(t){return new Date(t).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"})+" UTC";}
function priceSource(){
  const link=el("a","Data provided by CoinGecko");
  link.href="https://www.coingecko.com/en/coins/solana";
  link.target="_blank";
  link.rel="noreferrer";
  return link;
}
function describeCount(target, amounts, rate, minimum) {
  const result=depositCount(amounts, rate, minimum);
  target.replaceChildren();
  if(!result || !amounts.length || !minimum) return;
  const {count,required,covered,smaller}=result;
  const n=amounts.length;
  if(count===null) {
    target.append(el("strong",n===1?"One deposit falls short.":"Even all "+n+" deposits fall short."),
      el("small","Gap before fees · "+sol(required-covered)+" SOL"));
    return;
  }
  const same=amounts.every(v=>v===amounts[0]);
  const title=count===n ? (n===1?"This deposit meets your minimum.":"You need all "+n+" deposits.") :
    same ? (count===1?"Any one of "+n+" deposits is enough.":"Any "+count+" of "+n+" deposits are enough.") :
      (count===1?"The largest deposit meets your minimum.":"The "+count+" largest deposits meet your minimum.");
  target.append(el("strong",title));
  const detail=count===1 ? covered===required ? "One deposit covers the minimum exactly." : "One deposit covers it with "+sol(covered-required)+" SOL to spare." :
    (same?"With one fewer":"With the largest "+(count-1))+", you fall short by "+sol(required-smaller)+" SOL.";
  target.append(el("small",detail+" Before fees."));
}
function showVerifiedValue() {
  const host=$("verifyValue"), retry=$("verifyPrice");
  clearTimeout(quoteExpiry);
  host.replaceChildren();
  retry.hidden=verifiedTotal==null || verifiedTotal===0n;
  if(verifiedTotal==null)return;
  const change=verifiedTotal-result.total;
  const text=change===0n ? "Same total in SOL." :
    sol(change<0n ? -change : change)+" SOL "+(change>0n?"more":"less")+" than in the report.";
  host.append(el("b",text));
  if(verifiedTotal===0n)return;
  if(verifiedPricing){
    host.append(el("p","Checking the SOL price…"));
    return;
  }
  const minimum=$("threshold").valueAsNumber;
  const price=recheckQuote(verifiedSpot,currency(),verifiedTotal,minimum);
  if(!price){
    host.append(el("p","No price from the last hour for this currency. Showing SOL only."));
    return;
  }
  // Expire the display even if the tab stays open without another input.
  quoteExpiry=setTimeout(showVerifiedValue, Math.max(1, price.stamp*1000+3600001-Date.now()));
  host.append(el("p",money(price.value)+" before fees at the updated price."));
  if(price.order!==null){
    const side=price.order===0?"Exactly at":price.order>0?"Above":"Below";
    const unit=currency().toUpperCase();
    const limit=Number.isInteger(minimum) ? money(minimum) : unit+" "+minimum;
    const verdict=el("p",side+" your ");
    const link=el("a",limit+" minimum");
    link.href="#threshold";
    verdict.append(link," before rounding.");
    host.append(verdict);
    const summary=el("div","");
    summary.className="countHint";
    describeCount(summary,verifiedBalances,verifiedSpot[currency()],minimum);
    host.append(summary);
  }
  const line=el("small","1 SOL = "+money(verifiedSpot[currency()])+" · "+when(price.stamp*1000)+" · ");
  line.append(priceSource());
  host.append(line);
}

// Price and account freshness are independent. A failed request must never
// substitute a saved quote or suppress a successful read of the accounts.
async function updateVerifiedPrice(){
  if(verifiedTotal==null || verifiedTotal===0n)return;
  const ticket=++quoteVersion;
  verifiedPricing=true;
  verifiedSpot=undefined;
  $("verifyPrice").disabled=true;
  showVerifiedValue();
  let spot;
  try { spot=await solPrice(); } catch { /* SOL is still available. */ }
  if(ticket!==quoteVersion)return;
  verifiedSpot=spot;
  verifiedPricing=false;
  $("verifyPrice").disabled=false;
  showVerifiedValue();
}
$("verifyPrice").onclick=updateVerifiedPrice;
document.addEventListener("visibilitychange",()=>{
  if(!document.hidden && verifiedSpot)showVerifiedValue();
});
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
      const link=el("a","Check account on Solana Explorer");link.href="https://explorer.solana.com/address/"+row.key;link.target="_blank";link.rel="noreferrer";
      const use=el("button","Use for live lookup");use.type="button";use.onclick=()=>{
        singleId++;$("oneKey").value=row.key;$("oneKey").focus();$("oneResult").textContent="";
      };
      detail.append(el("p","Mint: "+(address(row.mint)?row.mint:"unknown")),link,document.createTextNode(" · "),use);group.append(detail);
    }
    host.append(group);
  }
  if(!result.rows.length) host.append(el("p","This address has no accounts under either supported token program."));
}
// The two buttons change only the minimum. Counts always come from the displayed series.
const presets = {vnd:[15000,20000], usd:[0.60,0.80], eur:[0.60,0.70]};
const choices = [...document.querySelectorAll("#presets button")];
for (const [index, button] of choices.entries()) {
  button.onclick = () => {
    $("threshold").value = presets[currency()][index];
    compare();
    draw();
  };
}
// Choices are in memory, tied to the current snapshot, and never sent to an RPC.
const keep=new Set();
const controls=new Map();
let exampleKey=null;
function buildPlan() {
  keep.clear();
  $("costInput").value="";
  $("costs").open=false;
  controls.clear();
  exampleKey=null;
  $("planChoices").open=false;
  $("plan").hidden=!result.empty.length;
  const box=$("planList");
  box.classList.toggle("longList",result.empty.length>8);
  box.replaceChildren(el("legend","Exclude from this estimate"));
  for (const row of result.empty) {
    const label=el("label","");
    const cb=document.createElement("input");
    cb.type="checkbox";
    cb.autocomplete="off";
    const name=tokenLabel(row.mint);
    const title=name || "Token "+short(row.mint);
    const desc=el("span",title);
    desc.append(el("small","Account "+short(row.key)));
    label.append(cb,desc,el("span",sol(row.lamports)+" SOL"));
    const link=el("a","Explorer ↗");
    link.href="https://explorer.solana.com/address/"+row.key;
    link.target="_blank";link.rel="noreferrer";
    link.setAttribute("aria-label","Verify "+row.key+" on Solana Explorer");
    const line=el("div","");
    line.append(label,link);
    box.append(line);
    controls.set(row.key,cb);
    cb.onchange=()=>{
      if(cb.checked)keep.add(row.key);else keep.delete(row.key);
      displayPlan();
    };
    if(showingExample && name==="JitoSOL") exampleKey=row.key;
  }
  $("tryKeep").hidden=!exampleKey;
}
let costBalance=0n;
function showCosts(){
  const input=$("costInput"), rate=currentMarket?.rate;
  const minimum=$("threshold").valueAsNumber;
  const {cost,required,limit,left,meets}=costPreview(costBalance,rate,minimum,input.value);
  const eligible=result.empty.length-keep.size;
  const hasLimit=eligible>0 && limit!==null && limit<=18446744073709551615n;
  $("costScope").textContent=sol(costBalance)+" SOL across "+eligible+(eligible===1?" account":" accounts")+" before costs";
  $("costTools").hidden=$("costUnit").hidden=!hasLimit;
  $("costInput").disabled=!eligible;
  $("overLimit").hidden=!hasLimit || limit===18446744073709551615n;
  $("atLimit").onclick=()=>tryCost(limit);
  $("overLimit").onclick=()=>tryCost(limit===null ? null : limit+1n);
  function tryCost(value){
    if(!hasLimit || value===null)return;
    input.value=sol(value);
    showCosts();
  }
  $("costLimit").textContent=!eligible ? "Include an account to try costs." :
    !currentMarket ? "No price for this currency. You can still check the SOL left." :
    required===null ? "Enter a valid minimum above to compare." :
    limit===null ? "Below your minimum even with zero cost." :
    "Largest total cost that still meets your minimum: "+sol(limit)+" SOL.";
  $("costPrice").replaceChildren();
  if(currentMarket && eligible)$("costPrice").append("Priced "+when(currentMarket.stamp*1000)+" · ",priceSource());
  const bad=eligible && left===null;
  input.setAttribute("aria-invalid",String(Boolean(bad)));
  $("costError").hidden=!bad;
  $("costError").textContent=!bad?"":cost===null ?
    "Enter SOL as a nonnegative number with a decimal point and up to nine decimal places." :
    "That cost exceeds the deposits by "+sol(cost-costBalance)+" SOL.";
  $("costAnswer").hidden=!eligible || left===null;
  $("costVerdict").textContent="";
  $("costDetail").textContent="";
  if(!eligible || left===null)return;
  $("costAnswer").classList.toggle("below",meets===false);
  $("costVerdict").textContent=meets===null ? "SOL left after costs" :
    meets ? "Meets your minimum after costs" : "Below your minimum after costs";
  const fiat=currentMarket ? " (about "+money(Number(left)*rate/1e9)+")":"";
  let gap=required!==null && left<required ? " Short by "+sol(required-left)+" SOL." : "";
  if(meets!==null && money(Number(left)*rate/1e9)===money(minimum)){
    gap+=" The display rounds. The check uses every unit of SOL.";
  }
  $("costDetail").textContent=sol(left)+" SOL left"+fiat+"."+gap;
}
$("costInput").oninput=showCosts;
function displayPlan() {
  const active=keep.size>0;
  $("planSpot").textContent="";
  $("grossLabel").hidden=!active && !$("costs").open;
  costBalance=result.total;
  $("resetPlan").hidden=$("planOutput").hidden=!active;
  $("tryKeep").textContent=keep.has(exampleKey)?"Include JitoSOL again":"Set aside JitoSOL";
  if(!active) {
    for(const id of ["planAmount","planCount","planPrice","beforeHits","afterHits"])
      $(id).replaceChildren();
    showCosts();
    return;
  }
  const minimum=$("threshold").valueAsNumber;
  const plan=planDeposits(result,keep,refreshed.get(currency())||data,currency(),minimum);
  costBalance=plan.remaining;
  showCosts();
  const before=costPreview(costBalance,currentMarket?.rate,minimum,"");
  if(plan.count<result.empty.length && before.meets!==null){
    $("planSpot").textContent=before.meets ? "Still meets your minimum at this price." :
      "Below your minimum at this price.";
  }
  const amount=sol(plan.remaining)+" SOL"+(plan.value===null?"":" (about "+money(plan.value)+")");
  const left=result.empty.length-plan.count;
  $("planAmount").textContent=amount+" left to review before fees";
  const parts=[left+" of "+result.empty.length+ (result.empty.length===1?" empty account":" empty accounts")+" left. "+sol(plan.reserved)+" SOL set aside."];
  const h=plan.history;
  $("planHistory").hidden=!h;
  if(h) {
    const limit=minimum.toLocaleString(currency()==="vnd"?"vi-VN":"en-US",
      {style:"currency",currency:currency().toUpperCase(),maximumFractionDigits:12});
    parts.push("How often did the balance reach "+limit+"?");
    for (const [bar,label,n] of [["planBefore","beforeHits",h.allHits],["planAfter","afterHits",h.remainingHits]]) {
      $(bar).style.width=(100*n/h.samples)+"%";
      $(label).textContent=n+" of "+h.samples;
    }
  } else if(plan.value===null)parts.push("No price available for this currency.");
  else if(!Number.isFinite(minimum)||minimum<0)parts.push("Enter a valid minimum to compare.");
  else parts.push("Weekly price comparison unavailable.");
  $("planCount").textContent=parts.join(" ");
  $("planPrice").replaceChildren();
  if(currentMarket) $("planPrice").append("Priced "+when(currentMarket.stamp*1000)+" · ",priceSource());
}
$("costs").ontoggle=()=>{$("grossLabel").hidden=!keep.size && !$("costs").open;};
$("tryKeep").onclick=()=>{
  const cb=controls.get(exampleKey);
  if(cb)cb.click();
};
$("resetPlan").onclick=()=>{
  for(const cb of controls.values())cb.checked=false;
  keep.clear();
  $("costInput").value="";
  displayPlan();
  ($("tryKeep").hidden ? $("planChoices").querySelector("summary") : $("tryKeep")).focus();
};
let coverage=null;
function focusCoverage() {
  if (!coverage) return;
  $("coverage").open=true;
  $("scopeTitle").focus({preventScroll:true});
  $("coverage").scrollIntoView({block:"start"});
}
$("jumpScope").onclick=focusCoverage;
window.addEventListener("hashchange",()=>{if(location.hash==="#coverage")focusCoverage();});

async function loadCoverage(snapshot) {
  coverage=null;
  $("coverage").hidden=$("jumpScope").hidden=true;
  $("coverage").open=$("scopeEvidence").open=false;
  $("scopeList").replaceChildren();
  if (!result.empty.length || !result.personal || !globalThis.crypto?.subtle) return;
  let checked;
  try {checked=await coverageOf(snapshot);}
  catch {return;}
  if (data!==snapshot) return;
  coverage=checked;
  const {accounts,outside}=coverage;
  $("scopeContext").textContent=result.rows.length+" recorded "+(result.rows.length===1?"account":"accounts")+
    " for "+short(data.owner)+" · "+when(data.capturedAt)+
    ". We compare the nine standard addresses with this whole snapshot, before fees or exclusions. New accounts may exist.";
  $("scopeTitle").textContent=outside.size
    ? "The 9-token check misses "+outside.size+" empty "+(outside.size===1?"account":"accounts")+" here"
    : "The 9-token check covers every empty account here";
  for (const item of accounts) {
    const row=el("li","");
    const link=el("a",short(item.key)+" ↗");
    link.href="https://explorer.solana.com/address/"+item.key;
    link.target="_blank";link.rel="noreferrer";
    link.setAttribute("aria-label","Inspect "+item.key+" on Solana Explorer");
    row.append(link,el("span",item.name ? item.name+" · in both" : "Outside quick check"),el("span",sol(item.lamports)+" SOL"));
    $("scopeList").append(row);
  }
  $("coverage").hidden=false;
  $("jumpScope").hidden=!showingExample;
  drawCoverage();
  if (location.hash==="#coverage") focusCoverage();
}
$("scopeTry").onclick=()=>{
  const [low]=presets[currency()];
  choices[Number($("threshold").valueAsNumber===low)].click();
};
function drawCoverage() {
  if(!coverage)return;
  const {report,outside}=coverage;
  const minimum=$("threshold").valueAsNumber;
  const p=planDeposits(report,outside,refreshed.get(currency())||data,currency(),minimum);
  const label=(n,v)=>n+(n===1?" empty account":" empty accounts")+(v===null?"":" · ≈ "+money(v));
  $("scopeQuick").textContent=sol(p.remaining)+" SOL";
  $("scopeAll").textContent=sol(report.total)+" SOL";
  $("scopeSmall").textContent=label(report.empty.length-p.count,p.value);
  $("scopeFull").textContent=label(report.empty.length,currentMarket?.value??null);
  $("scopeShare").style.width=(report.total===0n?0:Number(10000n*p.remaining/report.total)/100)+"%";
  $("scopeTotalBar").style.width=report.total===0n?"0%":"100%";
  const h=p.history;
  $("scopeTry").hidden=!h || !showingExample || refreshed.has(currency());
  if(!$("scopeTry").hidden){
    const [low,high]=presets[currency()];
    $("scopeTry").textContent="Try a minimum of "+money(minimum===low?high:low);
  }
  let info="No weekly price comparison available.";
  if(!Number.isFinite(minimum)||minimum<0) info="Enter a minimum of zero or more above.";
  else if(h){
    const gap=h.allHits-h.remainingHits;
    info="The quick check reaches your "+minimum.toLocaleString("en-US",{maximumSignificantDigits:17})+" "+currency().toUpperCase()+
      " minimum at "+h.remainingHits+" of "+h.samples+
      " prices. All empty accounts together reach it at "+h.allHits+" of "+h.samples+". "+
      (gap?"That changes the answer at "+gap+(gap===1?" price.":" prices."):"The answer stays the same at each price.");
  }
  $("scopeVerdict").textContent=info;
  $("scopeSource").replaceChildren();
  if(currentMarket)$("scopeSource").append("Priced "+when(currentMarket.stamp*1000)+
    ". Each comparison holds SOL fixed across the same prices. ",priceSource());
}
let weekReport=null, switchIndex=0;
function drawWeekCount() {
  const minimum=$("threshold").valueAsNumber;
  const amounts=result.empty.map(row=>row.lamports);
  weekReport=currentMarket?.points.length
    ? weeklyCounts(amounts,refreshed.get(currency())||data,currency(),minimum) : null;
  const box=$("weekCount");
  box.hidden=!weekReport;
  $("weekBars").replaceChildren();
  $("switchPoints").replaceChildren();
  $("weekSwitch").hidden=true;
  $("weekTrial").textContent="";
  if(!weekReport)return;
  const {groups,changes,samples,first,last}=weekReport;
  const limit=Number.isSafeInteger(minimum)?money(minimum):minimum+" "+currency().toUpperCase();
  $("weekQuestion").textContent="How many deposits would cover "+limit+" over the week?";
  $("weekScope").textContent="Fewest needed at each of "+samples+
    " recorded prices. We keep the same balances and count the largest first, before fees or exclusions.";
  for(const [count,hits] of groups){
    const item=el("div","");
    const track=el("div",""), fill=el("i","");
    fill.style.width=(100*hits/samples)+"%";
    if(count===null)fill.className="miss";
    track.setAttribute("aria-hidden","true");
    track.append(fill);
    const label=count===null?"All fall short":count+(count===1?" deposit":" deposits");
    item.append(el("b",label),track,el("span",hits+" of "+samples));
    $("weekBars").append(item);
  }
  $("weekFoot").replaceChildren("Values are rounded for display only. "+when(first)+" – "+when(last)+". Each price counts once. ",priceSource());
  $("weekSize").max=String(amounts.length);
  $("weekSize").value=String(changes[0]?.size??groups[0][0]??amounts.length);
  tryWeekSize();
  switchIndex=0;
  $("weekSwitch").hidden=!changes.length;
  $("olderSwitch").hidden=$("newerSwitch").hidden=changes.length<=1;
  if(changes.length)drawSwitch();
}
function tryWeekSize(){
  if(!weekReport)return;
  const size=$("weekSize").valueAsNumber;
  const max=result.empty.length;
  const valid=Number.isSafeInteger(size) && size>=1 && size<=max;
  $("weekSize").setAttribute("aria-invalid",String(!valid));
  if(!valid){
    $("weekTrial").textContent="Enter a whole number from 1 to "+max+".";
    return;
  }
  const hits=weekReport.groups.reduce((sum,[k,n])=>k!==null && k<=size ? sum+n : sum,0);
  const subject=max===1?"This deposit":size===max?"All "+size+" deposits":size===1?"The largest deposit":"The "+size+" largest deposits";
  $("weekTrial").textContent=subject+" reached your minimum at "+hits+" of "+weekReport.samples+" prices.";
}
$("weekSize").oninput=tryWeekSize;
function drawSwitch(){
  if(!weekReport?.changes.length)return;
  const {changes}=weekReport;
  const {size,amount,from,to}=changes[switchIndex];
  $("switchLabel").textContent="Change "+(switchIndex+1)+" of "+changes.length;
  const active=document.activeElement;
  $("olderSwitch").disabled=switchIndex===0;
  $("newerSwitch").disabled=switchIndex===changes.length-1;
  if(changes.length>1 && (active===$("olderSwitch") || active===$("newerSwitch")) && active.disabled){
    (switchIndex===0?$("newerSwitch"):$("olderSwitch")).focus({preventScroll:true});
  }
  const subject=size===1?"deposit":size+" deposits";
  $("switchAmount").textContent="What changed? Compare the same "+subject+" ("+sol(amount)+" SOL) at two consecutive prices.";
  $("switchPoints").replaceChildren();
  for(const row of [from,to]){
    const cell=el("div","");
    const label=row.count===null?"All fall short":row.count+" needed";
    cell.className=row.meets?"enough":"shortfall";
    cell.append(el("small",when(row.time)),el("strong","≈ "+money(Number(row.exact))),
      el("b",(row.meets?"Meets minimum":"Below minimum")+" · "+label),
      el("small","1 SOL ≈ "+money(row.rate)));
    $("switchPoints").append(cell);
  }
}
$("olderSwitch").onclick=()=>{if(switchIndex>0){switchIndex--;drawSwitch();}};
$("newerSwitch").onclick=()=>{
  if(weekReport && switchIndex+1<weekReport.changes.length){switchIndex++;drawSwitch();}
};

function compare() {
  drawWeekCount();
  showVerifiedValue();
  displayPlan();
  drawCoverage();
  const n=$("threshold").valueAsNumber;
  for (const [index, button] of choices.entries()) {
    button.setAttribute("aria-pressed",String(presets[currency()][index] === n));
  }
  $("frequency").textContent="";
  describeCount($("countHint"), result.empty.map(r=>r.lamports), currentMarket?.rate,n);
  if(!Number.isFinite(n)||n<0){$("comparison").textContent="Enter a minimum of zero or more.";return;}
  thresholds[currency()]=n;
  if(!result.empty.length){$("comparison").textContent="No empty accounts passed the checks at these slots.";return;}
  if(!currentMarket){$("comparison").textContent="A dated CoinGecko price is needed to compare your minimum.";return;}
  const difference=currentMarket.value-n;
  const order=compareQuote(currentMarket.exact,n);
  const lessThanUnit = order!==0 && Math.abs(difference)<(currency()==="vnd"?0.5:0.005);
  const delta=lessThanUnit?"Less than "+(currency()==="vnd"?"₫1":money(.01)):money(Math.abs(difference));
  $("comparison").textContent=(order===0?"Exactly at your minimum":delta+(order>0?" above":" below")+" your minimum")+" at the recorded price, before any fees.";
  const points=currentMarket.points;
  if(points.length){
    const above=minimumReport(points,n).hits;
    $("frequency").textContent="Met your minimum at "+above+" of "+points.length+" recorded prices in the week shown.";
  }
}
function draw() {
  const canvas=$("chart");const points=currentMarket?.points||[];
  canvas.hidden=!points.length;
  $("minimumKey").hidden=true;
  $("lastHit").textContent="";
  $("minimumText").textContent="";
  if(!points.length){$("range").textContent="Weekly range unavailable";$("chartdates").textContent="Refresh prices to request this currency’s chart.";return;}
  const minimum=$("threshold").valueAsNumber;
  const stats=result.empty.length ? minimumReport(points, minimum) : null;
  let lo=Infinity, hi=-Infinity;
  for(const [,v] of points){lo=Math.min(lo,v);hi=Math.max(hi,v);}
  if(stats){
    $("minimumKey").hidden=false;
    $("minimumKey").classList.toggle("inside",stats.within);
    $("minimumText").textContent=money(minimum)+" minimum";
    $("lastHit").textContent=stats.hits===0 ? "No recorded price reached it." :
      stats.hits===points.length ? "Every recorded price met it." :
      "Last met on "+when(stats.last)+".";
  }
  $("range").textContent=money(lo)+" – "+money(hi);
  const fmt=t=>new Date(t).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
  $("chartdates").textContent=fmt(points[0][0])+" – "+fmt(points.at(-1)[0])+" UTC · "+points.length+" prices";
  const rect=canvas.getBoundingClientRect(), ratio=window.devicePixelRatio||1;
  canvas.width=Math.max(1,Math.round(rect.width*ratio));canvas.height=Math.max(1,Math.round(rect.height*ratio));
  const ctx=canvas.getContext("2d");ctx.scale(ratio,ratio);
  const w=rect.width,h=rect.height,first=points[0][0],span=points.at(-1)[0]-first;
  const xy=points.map(([t,v])=>[2+(w-4)*(t-first)/span,lo===hi?h/2:6+(h-12)*(hi-v)/(hi-lo)]);
  ctx.beginPath();ctx.moveTo(xy[0][0],h);for(const [x,y] of xy)ctx.lineTo(x,y);ctx.lineTo(xy.at(-1)[0],h);ctx.closePath();ctx.fillStyle="#deebcb";ctx.fill();
  ctx.beginPath();xy.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle="#357052";ctx.lineWidth=2;ctx.stroke();
  if(stats?.within){
    const y=lo===hi ? h/2 : 6+(h-12)*(hi-minimum)/(hi-lo);
    ctx.save();
    ctx.beginPath();ctx.moveTo(1,y);ctx.lineTo(w-1,y);
    ctx.strokeStyle="#984817";ctx.lineWidth=1.6;ctx.setLineDash([6,4]);ctx.stroke();
    ctx.restore();
  }
}
function showContrast(isExample) {
  const rows=isExample && depositExample(result.rows);
  // Never attach the public wallet's example to a visitor's own report.
  $("sampleNote").hidden=$("jumpCount").hidden=!isExample;
  $("allExample").hidden=!isExample;
  $("why-zero").hidden=$("exampleJump").hidden=!rows;
  $("contrast").replaceChildren();
  if(!rows)return;
  const slot=data.groups.find(g=>g.program===rows[0].program).slot;
  $("lessonSource").textContent="Saved example · Slot "+slot;
  for(const row of rows) {
    const card=el("div","");
    const included=row.kind==="empty";
    const link=el("a",short(row.key)+" ↗");
    link.href="https://explorer.solana.com/address/"+row.key;
    link.target="_blank";link.rel="noreferrer";
    link.setAttribute("aria-label","View "+row.key+" on Solana Explorer");
    card.append(el("strong",tokenQuantity(row.mint,row.units)),
      el("span",included?"Included · No tokens left":"Excluded · One base unit left"),link);
    $("contrast").append(card);
  }
  const price=marketValue(data,currency(),BigInt(rows[0].lamports));
  $("differenceSource").replaceChildren();
  if(price)$("differenceSource").append(priceSource());
  const equivalent=price ? "about "+money(price.value)+" at the saved CoinGecko price" : "one extra deposit";
  $("difference").textContent="Each account holds "+sol(rows[0].lamports)+" SOL. Counting both would overstate the total by "+equivalent+".";
}
function render() {
  if(!data)return;
  currentMarket=marketValue(refreshed.get(currency())||data,currency(),result.total);
  $("amount").textContent=currentMarket?money(currentMarket.value):sol(result.total)+" SOL";
  $("under").textContent=currentMarket ? sol(result.total)+" SOL · priced "+when(currentMarket.stamp*1000) : "Fiat price unavailable for this snapshot";
  if ($("sourceLink")) $("sourceLink").hidden=!currentMarket;
  if ($("presets")) $("presets").hidden=!(showingExample && !refreshed.has(currency()) && currentMarket?.points.length && result.empty.length);
  for (const [index, button] of choices.entries()) {
    button.textContent=money(presets[currency()][index]);
  }
  $("count").textContent=result.empty.length+" of "+result.rows.length+(result.rows.length===1?" account":" accounts");
  $("unit").textContent=currency().toUpperCase();$("threshold").value=thresholds[currency()];
  compare();draw();
  showContrast(showingExample);
}
function show(snapshot,label,id) {
  if(id!==version)return;
  // Validate the input before replacing the current report or its choices.
  if(typeof snapshot?.capturedAt!=="string") throw Error("Missing capture date");
  const firstReport=!data;
  const checked=inspect(snapshot);
  $("weekCount").open=false;
  data=snapshot;
  result=checked;
  $("retryExample").hidden=true;
  $("address").value="";
  $("oneKey").value="";$("oneResult").textContent="";singleId++;
  $("ownerProof").textContent=snapshot.owner;
  $("ownerProof").href="https://explorer.solana.com/address/"+snapshot.owner;
  verifiedBalances=[];
  verifiedTotal=verifiedSpot=undefined;
  verifiedPricing=false;
  quoteVersion++;
  $("verifyPrice").disabled=false;
  verifiedStatus="";
  $("verifyGroup").hidden=!result.rows.length;
  $("verifyRecorded").disabled=false;
  $("verifyStatus").textContent="";
  $("verifyChanges").replaceChildren();
  $("verifyChanges").hidden=true;
  $("report").hidden=false;$("source").textContent=label+" · "+short(data.owner);
  updateBoundary();
  $("evidence").textContent="Wallet read at slot "+data.ownerRead.context.slot+". "+
    data.groups.map(g=>(g.program===PROGRAMS[0]?"SPL Token":"Token-2022")+" · "+g.rows.length+" at slot "+g.slot).join(". ")+".";
  $("recorded").textContent=when(data.capturedAt)+" · "+(label==="Live wallet"?"Finalized mainnet read":"Saved snapshot");
  refreshed=new Map(); requestNumber++; $("reprice").disabled=false;$("priceStatus").textContent="";
  $("choose").open=false;
  activity(label==="Imported snapshot"
    ? "Read from your file. Use Recheck recorded accounts to compare it with Solana." : "");
  groups();
  showingExample=label==="Public example";buildPlan();loadCoverage(snapshot);render();
  if(firstReport && showingExample && ["#five-or-six","#weekCount"].includes(location.hash)){
    $("jumpCount").click();
    if(location.hash==="#weekCount")$("weekCount").scrollIntoView();
  }
  if(firstReport && location.hash==="#verifyGroup" && result.rows.length) $("verifyGroup").scrollIntoView();
  if(firstReport && location.hash==="#costs" && !$("plan").hidden){
    $("costs").open=true;
    $("plan").scrollIntoView();
  }
  if(location.hash==="#plan" && !$("plan").hidden)$("plan").scrollIntoView();
  if(location.hash==="#why-zero" && !$("why-zero").hidden)$("why-zero").scrollIntoView();
}
function error(id,msg){if(id===version)activity(msg+(data?" The previous report is still displayed.":""));}
async function sample(){
  const id=++version;
  const retry=$("retryExample");
  const fromRetry=document.activeElement===retry;
  retry.hidden=true;
  activity("Opening saved example…");
  try {
    const r=await fetch("./sample.json",{signal:AbortSignal.timeout(8000)});
    if(!r.ok) throw Error();
    const snapshot=await savedExample(await r.arrayBuffer());
    if(id!==version)return;
    show(snapshot,"Public example",id);
    if(fromRetry && location.hash!=="#why-zero") $("choose").querySelector("summary").focus({preventScroll:true});
  } catch {
    if(id!==version)return;
    retry.hidden=false;
    if(!data)$("sampleNote").hidden=true;
    error(id,"Could not verify the saved example. Retry or open a saved JSON file.");
    if(fromRetry)retry.focus({preventScroll:true});
  }
}
$("retryExample").onclick=sample;
$("sample").onclick=sample;
$("currency").onchange=()=>{requestNumber++;$("reprice").disabled=false;$("priceStatus").textContent="";render();};$("threshold").oninput=()=>{compare();draw();};
async function gecko(path) {
  const endpoint="https://api.coingecko.com/api/v3";

    const reply=await fetch(endpoint+path,{cache:"no-store",signal:AbortSignal.timeout(12000),credentials:"omit",redirect:"error"});
    if(!reply.ok)throw Error("Price unavailable");
    return reply.json();
}
async function solPrice(){
  return (await gecko("/simple/price?ids=solana&vs_currencies=vnd,usd,eur&include_last_updated_at=true")).solana;
}
async function prices(c) {
  const [price,history]=await Promise.all([
    solPrice(),
    gecko("/coins/solana/market_chart?vs_currency="+c+"&days=7").catch(()=>({prices:[]}))
  ]);
  return {spot:price,charts:{[c]:history?.prices || []}};
}
$("reprice").onclick=refreshPrices;
async function refreshPrices(){
  const c=currency(),id=++requestNumber;
  $("reprice").disabled=true;$("priceStatus").textContent="Checking CoinGecko…";
  try {
    const market=await prices(c);
    if(id!==requestNumber)return;
    const updated={capturedAt:new Date().toISOString(),market};
    const checked=marketValue(updated,c,result.total);
    if(!checked)throw Error("Invalid price");
    refreshed.set(c,updated);
    if(hosted && !data.market){
      for(const code of Object.keys(thresholds)) if(!refreshed.has(code))refreshed.set(code,updated);
    }
    render();
    $("priceStatus").textContent=checked.points.length
      ? "Updated the SOL price and chart. Wallet slots are unchanged."
      : "Updated the SOL price. A full week of prices was unavailable. Try refreshing again later.";
  } catch {
    if(id===requestNumber)$("priceStatus").textContent="CoinGecko could not supply a fresh price. Showing the previous figures.";
  } finally {if(id===requestNumber)$("reprice").disabled=false;}
};
const scanErrors={
  missing_wallet:"The network found no account at this address. Check it and try again.",
  not_wallet:"Use a personal wallet address. To check one token account, scroll down to the single-account check.",
  too_large:"That wallet exceeds the online limit. Use the local version to capture it."
};
async function scan(key){
  const id=++version;
  if(!address(key)){ $("address").value=""; error(id,"Enter a valid public Solana address.");return;}
  activity("Checking wallet "+short(key)+" on Solana mainnet…",true);
  try {
    const r=await fetch("/scan",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({address:key}),signal:AbortSignal.timeout(30000),redirect:"error",cache:"no-store"});
    const snapshot=await r.json();
    if(id!==version)return;
    if(!r.ok){
      error(id,scanErrors[snapshot?.error]||"Could not read both token programs. Try again later.");
      return;
    }
    if(snapshot.owner!==key)throw Error();
    inspect(snapshot);
    show(snapshot,"Live wallet",id);
    if(hosted){
      await refreshPrices();
      if(id===version && !currentMarket && !$("reprice").disabled) $("priceStatus").textContent="Wallet checked. Select Refresh CoinGecko prices to retry the conversion.";
    }
  }catch{error(id,"Could not verify this wallet. Try again later.");}
  finally{if(id===version)lockScan(false);}
}
$("choose").ontoggle=()=>{
  $("scanStatus").textContent=$("choose").open ? $("notice").textContent : "";
};
$("address").oninput=()=>{
  if($("scan").getAttribute("aria-busy")==="true")version++;
  activity("");
};
$("scan").onsubmit=e=>{e.preventDefault();scan($("address").value.trim());};
$("liveExample").onclick=()=>scan("4kg8oh3jdNtn7j2wcS7TrUua31AgbLzDVkBZgTAe44aF");
$("file").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;const id=++version;
  e.target.value="";
  try{
    if(file.size>16_000_000) throw Error();
    const bytes=await file.arrayBuffer();
    if(id!==version)return;
    show(importSnapshot(bytes),"Imported snapshot",id);
  } catch(err){
    if(id!==version)return;
    $("choose").open=false;
    error(id,err instanceof RepeatedField
      ? "File skipped. A field appears twice, so the balance is unclear. Export a new snapshot."
      : "File skipped. Choose a Pocket Deposits JSON file up to 16 MB.");
    $("choose").querySelector("summary").focus({preventScroll:true});
  }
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
      redirect:"error",
      method:"POST",headers:{"Content-Type":"application/json"},credentials:"omit",
      signal:AbortSignal.timeout(12000),body:JSON.stringify({id:1,jsonrpc:"2.0",method,params})
    });
    if(!r.ok)throw Error("RPC unavailable");
    const j=await r.json();if(j.jsonrpc!=="2.0"||j.id!==1||j.error||j.result===undefined)throw Error("RPC unavailable");
    return j.result;
}

$("verifyRecorded").onclick=async()=>{
  const snapshot=data, rows=result.rows, button=$("verifyRecorded"), status=$("verifyStatus");
  const changes=$("verifyChanges");
  button.disabled=true;
  status.textContent="Checking the recorded addresses on mainnet…"+
    (verifiedStatus ? " Previous result: "+verifiedStatus : "");
  try {
    const genesis=await rpc("getGenesisHash",[]);
    if(genesis!==snapshot.genesis)throw Error("Wrong network");
    let minimumSlot=Math.max(...snapshot.groups.map(group=>group.slot));
    let firstSlot, lastSlot, total=0n, count=0;
    const differences=[], balances=[];
    // PublicNode accepts ten addresses per call, including the wallet.
    const tokensPerBatch=9;
    for(let offset=0;offset<rows.length;offset+=tokensPerBatch){
      if(data!==snapshot)return;
      const batch=rows.slice(offset,offset+tokensPerBatch);
      const keys=[snapshot.owner,...batch.map(row=>row.key)];
      const read=await rpc("getMultipleAccounts",[keys,{encoding:"jsonParsed",commitment:"finalized",minContextSlot:minimumSlot}]);
      if(!read?.value?.[0])throw Error("Missing wallet evidence");
      const checked=recheckBatch(snapshot.owner,batch,read,minimumSlot);
      firstSlot??=read.context.slot; lastSlot=minimumSlot=read.context.slot;
      for(const [index,row] of checked.entries()){
        const previous=batch[index];
        if(row.eligible){
          count++; total+=BigInt(row.lamports); balances.push(row.lamports);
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
    verifiedStatus="Eligible accounts: "+count+" of "+rows.length+". "+
      sol(total)+" SOL at finalized "+slots+".";
    status.textContent=verifiedStatus;
    verifiedTotal=total;
    verifiedBalances=balances;
    verifiedSpot=undefined;
    verifiedPricing=false;
    quoteVersion++;
    $("verifyPrice").disabled=false;
    showVerifiedValue();
    if(total>0n)updateVerifiedPrice();
    changes.replaceChildren(...differences); changes.hidden=!differences.length;
  } catch {
    if(data===snapshot)status.textContent="Could not verify the full set. "+
      (verifiedStatus ? "Last successful check: "+verifiedStatus : "The report above shows the saved snapshot.");
  } finally {
    if(data===snapshot)button.disabled=false;
  }
};
$("jumpCount").onclick=e=>{
  e.preventDefault();
  if(!showingExample)return;
  if(currency()!=="vnd"){
    $("currency").value="vnd";
    $("currency").dispatchEvent(new Event("change"));
  }
  choices[0].click();
  $("weekCount").open=!$("weekCount").hidden;
  $("five-or-six").setAttribute("tabindex","-1");
  $("five-or-six").focus({preventScroll:true});
  $("five-or-six").scrollIntoView({block:"start"});
};
sample();

$("showHow").addEventListener("click",()=>{ $("how").open=true; });
if(location.hash==="#how") $("how").open=true;

let pairVersion=0, pairRead=null, pairPrice=null;
let loadWeek=null, currencyRequest=0;
const liveFloors = new Map([["vnd","3000"],["usd","0.10"],["eur","0.10"]]);
const pairOut=$("pairResult");
let pairExpiry;
function updateBoundary(){
  const entered=$("pairWallet").value.trim();
  const active=!!entered || !!$("pairMint").value.trim() || !!$("extraKeys").value.trim() || !!pairOut.textContent;
  $("clearQuick").hidden=!active;
  $("separateReport").hidden=!(active && data);
  if(active && data) $("separateReport").textContent=entered===data.owner
    ? "Separate report below · Same address, different check. Compare the dates and accounts."
    : "Separate report · Figures below are for "+short(data.owner)+". They are independent of your quick check.";
}
$("clearQuick").onclick=()=>{
  $("pairWallet").value=$("pairMint").value=$("extraKeys").value="";
  $("assetChoice").value="quick";
  invalidatePair();
  $("pairWallet").focus();
};
function invalidatePair(){
  clearTimeout(pairExpiry);
  pairVersion++;currencyRequest++;loadWeek=null;
  pairRead=pairPrice=null;pairOut.replaceChildren();
  updateBoundary();
  const expanded=$("assetChoice").value==="expanded";
  $("pairExample").hidden=expanded;
  $("expandList").hidden=!expanded;$("extraKeys").required=expanded;
  const custom=$("assetChoice").value==="other";
  $("customMint").hidden=!custom;$("pairMint").required=custom;
  $("tryJito").disabled=false;
  $("pairForm").querySelectorAll("button").forEach(b=>b.disabled=false);
}
$("pairForm").oninput=invalidatePair;
$("assetChoice").onchange=invalidatePair;
async function showCurrencyWeek() {
  if(!loadWeek)return;
  const code=currency(), id=++currencyRequest;
  pairPrice=null;
  displayPair();
  const snapshot=await loadWeek(code);
  if(id!==currencyRequest || currency()!==code)return;
  pairPrice=snapshot || {};
  displayPair();
}

function liveMinimum(value) {
  const code=currency();
  const group=el("div","");
  group.className="liveMinimum";
  const label=el("label","My minimum before fees · "+code.toUpperCase());
  const input=el("input","");
  input.type="number";input.min="0";input.step="any";input.inputMode="decimal";
  input.value=liveFloors.get(code);
  input.setAttribute("aria-describedby","weekResult");
  const output=el("div","");
  output.id="weekResult";
  const verdict=el("strong",""), history=el("span","");
  const countHint=el("div","");
  countHint.className="countHint";
  const comparison=el("p","");
  comparison.id="scopeChange";
  const extras=pairRead.rows.some(r=>r.extra);
  comparison.hidden=!extras;
  const basic=pairRead.rows.slice(0,9).reduce((sum,r)=>r.kind==="empty"?sum+BigInt(r.lamports):sum,0n);
  const base=extras?marketValue(pairPrice,code,basic):null;
  output.append(verdict,comparison,history,countHint);
  function update(){
    const floor=input.valueAsNumber;
    const valid=Number.isFinite(floor) && floor>=0;
    input.setAttribute("aria-invalid",String(!valid));
    history.textContent="";
    comparison.textContent="";
    describeCount(countHint,pairRead.rows.filter(r=>r.kind==="empty").map(r=>r.lamports),value.rate,floor);
    if(!valid){
      verdict.textContent="Enter a minimum of zero or more.";
      return;
    }
    liveFloors.set(code,input.value);
    const order=compareQuote(value.exact,floor);
    if(base){
      const change=order<0?"Both totals fall short.":compareQuote(base.exact,floor)<0
        ?"Only the wider check reaches your minimum.":"Both totals reach your minimum.";
      comparison.textContent="First 9 tokens · "+money(base.value)+". All "+pairRead.rows.length+" · "+money(value.value)+". "+change+" Both use the same price before costs.";
    }
    verdict.textContent=order<0?"Below your minimum":order===0?"Exactly at your minimum":"Above your minimum";
    const rounded=order!==0 && money(value.value)===money(floor)
      ? " The displayed amounts round to the same number. The check uses the unrounded price." : "";
    const week=minimumReport(value.points,floor);
    history.textContent=(week
      ? "Met at "+week.hits+" of "+value.points.length+" prices over seven days with the same SOL balance."
      : "A full week of prices is unavailable. Only the dated price above was used.")+rounded;
  }
  input.oninput=()=>{
    if(!currentSpot(value.stamp, Date.now())){expirePair();return;}
    update();
  };
  update();
  label.append(input);
  group.append(label);
  if(extras){
    const trial=el("button","Try "+money(code==="vnd"?15000:0.50));
    trial.type="button";trial.id="higherFloor";
    trial.onclick=()=>{input.value=code==="vnd"?"15000":"0.50";input.oninput();};
    group.append(trial);
  }
  group.append(output);
  pairOut.append(group);
}
// A suspended tab can skip a timer. Check again on return and before using a minimum.
function expirePair(){
  const stamp=pairPrice?.market?.spot?.last_updated_at;
  if(!pairRead || !stamp)return;
  if(currentSpot(stamp,Date.now())){
    schedulePairExpiry(stamp);
    return;
  }
  const focused=pairOut.contains(document.activeElement);
  pairPrice={};
  displayPair();
  if(focused)pairOut.focus({preventScroll:true});
}
document.addEventListener("visibilitychange",()=>{if(!document.hidden)expirePair();});
window.addEventListener("pageshow",expirePair);
function resumeQuote(){if(verifiedSpot)showVerifiedValue();}
window.addEventListener("pageshow",resumeQuote);
window.addEventListener("focus",resumeQuote);
window.addEventListener("focus",expirePair);
function schedulePairExpiry(stamp){
  clearTimeout(pairExpiry);
  pairExpiry=setTimeout(expirePair,Math.max(1,stamp*1000+3600001-Date.now()));
}
function priceForPair(amount){
  const value=liveValue(pairPrice,currency(),amount);
  if(value)schedulePairExpiry(value.stamp);
  return value;
}
async function refreshPairSpot(){
  const id=pairVersion;
  pairPrice=null;
  displayPair();
  let price={};
  try{
    const market={spot:await solPrice()};
    price={market,capturedAt:new Date().toISOString()};
  }catch{}
  if(id!==pairVersion)return;
  pairPrice=price;
  displayPair();
}
function retryPrices(){
  const retry=el("button","Retry "+currency().toUpperCase()+" prices");
  retry.type="button";
  retry.onclick=()=>{
    pairOut.focus({preventScroll:true});
    if(loadWeek)showCurrencyWeek();else refreshPairSpot();
  };
  pairOut.append(retry);
}
function displayComparison({rows,slot,total,endSlot=slot}){
  const quick=rows.length>=9;
  const extra=rows.filter(row=>row.extra);
  const gross=rows.filter(row=>row.kind==="empty").length;
  pairOut.replaceChildren(el("strong",gross
    ? sol(total)+" SOL in "+gross+" empty "+(gross===1?"account":"accounts")
    : "No confirmed empty accounts in this check"));
  if(extra.length){
    const plus=extra.filter(r=>r.kind==="empty");
    const delta=plus.reduce((n,row)=>n+BigInt(row.lamports),0n);
    const panel=el("div","");panel.id="tokenDelta";
    for(const [label,n,amount] of [["First 9 tokens",gross-plus.length,total-delta],["All "+rows.length+" selected",gross,total]]){
      const card=el("div","");
      card.append(el("span",label),el("b",sol(amount)+" SOL"),el("span",n+" empty "+(n===1?"account":"accounts")));
      panel.append(card);
    }
    panel.append(el("p","Adding "+extra.length+" token"+(extra.length===1?"":"s")+" found "+sol(delta)+" more SOL. "+(endSlot===slot?"All reads at slot "+slot+".":"Finalized slots "+slot+"–"+endSlot+". The balances may change between reads.")));
    pairOut.append(panel);
  }
  if(gross){
    const value=priceForPair(total);
    pairOut.append(el("div",value
      ? money(value.value)+" before fees · "+when(value.stamp*1000)
      : pairPrice?"No fresh price. Your SOL reading is unchanged.":"Checking the SOL price…"));
    if(value){
      pairOut.append(priceSource());
      if(quick)liveMinimum(value);
    }
    if(pairPrice && (!value || (quick && !value.points.length)))retryPrices();
  }
  if(quick){
    pairOut.append(el("small",rows.length+" standard addresses checked for "+short($("pairWallet").value.trim())+
      ". Other tokens and nonstandard accounts are outside this check."));
    if(!extra.length && coverage && data.owner===$("pairWallet").value.trim()){
      const jump=el("a","Compare coverage on the recorded snapshot ↓");
      jump.href="#coverage";jump.onclick=focusCoverage;
      pairOut.append(jump);
    }
  }
  const display=quick?rows.filter(row=>row.kind!=="missing").sort((a,b)=>
    Number(b.kind==="empty")-Number(a.kind==="empty")):rows;
  for(const row of display){
    const box=el("div","");
    box.className="tokenCheck";
    const quantity=tokenQuantity(row.mint,row.units);
    const link=el("a",row.extra?"Added · "+row.name:quantity||row.name);
    if(row.extra){link.className="extraLink";link.title=row.mint;}
    link.href="https://explorer.solana.com/address/"+row.key;
    link.target="_blank";link.rel="noreferrer";
    link.setAttribute("aria-label",(row.extra?row.mint:quantity||row.name)+" · View associated address on Solana Explorer");
    const note=row.kind==="empty"?"Included · "+sol(row.lamports)+" SOL":
      row.kind==="missing"?"No standard account":
      row.kind==="occupied"?"Excluded · still holds tokens":row.why;
    box.append(link,el("span",note));
    pairOut.append(box);
  }
  if(quick){
    const missing=rows.filter(r=>r.kind==="missing").map(r=>r.name);
    if(missing.length)pairOut.append(el("p","No standard account found for "+missing.join(", ")+"."));
    pairOut.append(el("small",(extra.length?"Partial check":"Finalized slot "+slot)+" · No funds moved. Other accounts need a separate check."));
  }else pairOut.append(el("small","Wallet "+short($("pairWallet").value.trim())+" · Finalized slot "+slot+" · Two standard accounts only."));
}
function displayPair(){
  clearTimeout(pairExpiry);
  if(!pairRead)return;
  if(pairRead.rows)return displayComparison(pairRead);
  const {key,kind,slot,why,lamports}=pairRead;
  const isEmpty=kind==="empty";
  const lead=isEmpty ? sol(lamports)+" SOL in one empty account" :
    kind==="missing" ? "No standard account for this token" :
    kind==="occupied" ? "This account still holds tokens" : "Check this account separately";
  const hint=isEmpty ? "Gross deposit before fees. Only the associated account is included." :
    kind==="missing" ? "This wallet may have other accounts for the same token." :
    kind==="occupied" ? "It does not qualify as an empty account." : why+".";
  const title=el("strong",lead);
  pairOut.replaceChildren(title);
  if(kind==="occupied" || isEmpty){
    const mint=$("assetChoice").value==="other"?$("pairMint").value.trim():$("assetChoice").value;
    const quantity=tokenQuantity(mint,pairRead.units);
    if(quantity)pairOut.append(el("div","Token balance · "+quantity));
  }
  if(isEmpty && pairPrice){
    const value=priceForPair(BigInt(lamports));
    if(value)pairOut.append(el("div",money(value.value)+" before fees · "+when(value.stamp*1000)),priceSource());
    else {pairOut.append(el("span","No fresh price. Your SOL reading is unchanged."));retryPrices();}
  }else if(isEmpty)pairOut.append(el("span","Checking the SOL price…"));
  pairOut.append(el("p",hint),el("small","Wallet "+short($("pairWallet").value.trim())+" · Finalized slot "+slot+" · Token account "+short(key)));
  const link=el("a","View account on Solana Explorer");
  link.href="https://explorer.solana.com/address/"+key;link.target="_blank";link.rel="noreferrer";
  pairOut.append(link);
}
$("currency").addEventListener("change",()=>loadWeek ? showCurrencyWeek() : displayPair());
const exampleOwner="4kg8oh3jdNtn7j2wcS7TrUua31AgbLzDVkBZgTAe44aF";
// These four mints explain the gap in the December example. No balance is assumed.
const four=[
  "Csxsui6QX5ueyKYuyDLFnzY1Aew3ubv3fHjcWDRnaeLY",
  "8QSpWE3T8veiutiUgWd3nRArGnANcd5LxevoP5vb9anT",
  "3ZjHcJKyEqFbdTqeFGhFL2P7oLAMPc7XasT5UG64VgMm",
  "PhUsd11YkbjSaWjFncfAAmatntsjx3MgDR9B6g1ks3A"
];
function loadExtras(){
  $("pair").open=true;
  const current=$("pairWallet").value.trim();
  if ((current && current!==exampleOwner) || $("pairMint").value.trim() ||
      ($("extraKeys").value.trim() && $("extraKeys").value!==four.join("\n"))){
    invalidatePair();
    pairOut.textContent="Your entries are still here. Clear quick check before loading the example.";
    $("clearQuick").focus();
    return;
  }
  $("pairWallet").value=exampleOwner;
  $("assetChoice").value="expanded";
  $("extraKeys").value=four.join("\n");
  invalidatePair();
  $("pairForm").scrollIntoView({block:"center"});
  $("pairForm").querySelector('button[type="submit"]').focus({preventScroll:true});
}
$("loadFour").onclick=loadExtras;
$("openExpand").onclick=e=>{e.preventDefault();loadExtras();};
if(location.hash==="#expand")loadExtras();
window.addEventListener("hashchange",()=>{if(location.hash==="#expand")loadExtras();});
$("tryJito").onclick=()=>{
  $("pair").open=true;
  // Never replace a visitor's own input with the public example.
  const entered=$("pairWallet").value.trim();
  if((entered && entered!==exampleOwner) || $("pairMint").value.trim() || $("extraKeys").value.trim()){
    invalidatePair();
    pairOut.textContent="Your entries are still in the form. Clear quick check before loading the example.";
    ($("pairExample").hidden?$("clearQuick"):$("pairExample")).focus();
    return;
  }
  $("assetChoice").value="quick";
  $("pairExample").click();
  pairOut.focus({preventScroll:true});
  pairOut.scrollIntoView({block:"center"});
};
$("pairExample").onclick=()=>{
  if($("assetChoice").value==="expanded"){loadExtras();return;}
  $("extraKeys").value="";
  $("pairWallet").value=exampleOwner;
  $("assetChoice").value=$("assetChoice").value==="quick"?"quick":"both";$("pairMint").value="";
  invalidatePair();$("pairForm").requestSubmit();
};
$("pairForm").onsubmit=async e=>{
  e.preventDefault();invalidatePair();
  const id=pairVersion,owner=$("pairWallet").value.trim();
  const mint=$("assetChoice").value==="other"?$("pairMint").value.trim():$("assetChoice").value;
  const both=mint==="both" && $("assetChoice").value==="both";
  const expanded=$("assetChoice").value==="expanded";
  const quick=expanded||$("assetChoice").value==="quick";
  let additions=[];
  if(!address(owner)||(!both && !quick && (!address(mint)||owner===mint))){
    if(!address(owner))$("pairWallet").value="";
    if(!address(mint))$("pairMint").value="";
    updateBoundary();
    pairOut.textContent=quick||both?"Use only a public Solana wallet address.":"Use a public wallet address and a different token mint address.";
    return;
  }
  if(expanded){
    try{additions=extraMints($("extraKeys").value,owner);}
    catch(err){
      pairOut.textContent=err.message==="repeat"?"A token is listed twice or already in the first nine. Remove the duplicate.":
        err.message==="limit"?"Add up to 30 tokens at a time.":
        "Use only valid public token mint addresses, one per line. Nothing was sent.";
      if(err.message==="list")$("extraKeys").value="";
      $("extraKeys").focus();return;
    }
  }
  $("tryJito").disabled=true;
  const readGroup=async(method,params)=>{
    if(id!==pairVersion)throw Error("stopped");
    return rpc(method,params);
  };
  $("pairForm").querySelectorAll("button:not(#clearQuick)").forEach(b=>b.disabled=true);
  pairOut.textContent=expanded?"Checking "+(9+additions.length)+" tokens in groups…":quick?"Checking nine accounts together…":both?"Checking two accounts at the same slot…":"Checking one account on Solana mainnet…";
  try{
    const result=quick?await quickCheck(owner,readGroup,additions):both?await compareDeposits(owner,rpc):await checkDeposit(owner,mint,rpc);
    if(id!==pairVersion)return;
    pairRead=result;displayPair();updateBoundary();
    if(quick && ($("pairForm").contains(document.activeElement) || document.activeElement===document.body)){
      pairOut.focus({preventScroll:true});
      pairOut.scrollIntoView({block:"nearest"});
    }
    if((quick||both)?result.rows.some(row=>row.kind==="empty"):result.kind==="empty"){
      if(quick){
        loadWeek=quickPrices(prices);
        await showCurrencyWeek();
        return;
      }
      await refreshPairSpot();
    }
  }catch(err){
    if(id!==pairVersion)return;
    pairOut.textContent=err.message==="wallet"?"Enter a personal wallet address active on mainnet.":
      err.message==="mint"?"The token mint could not be confirmed. Check its address.":
      expanded?"Could not verify every group. No total shown. Check the addresses or try again later.":"Could not verify this deposit. Try again later.";
    if(!err.message?.match(/^(mint|wallet)$/) && !$("why-zero").hidden){
      const link=el("a","See the saved example instead");link.href="#why-zero";
      pairOut.append(el("br",""),link);
    }
  }finally{
    if(id===pairVersion){
      $("tryJito").disabled=false;
      $("pairForm").querySelectorAll("button").forEach(b=>b.disabled=false);
    }
  }
};
