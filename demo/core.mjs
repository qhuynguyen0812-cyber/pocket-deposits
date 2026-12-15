export const PROGRAMS = [
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
];
export const SYSTEM = "11111111111111111111111111111111";
const INCINERATOR = "1nc1nerator11111111111111111111111111111111";
export const GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function address(value) {
  if (typeof value !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return false;
  let n = 0n;
  for (const digit of value) n = n * 58n + BigInt(ALPHABET.indexOf(digit));
  const zeros = value.length - value.replace(/^1+/, "").length;
  return zeros + (n === 0n ? 0 : Math.ceil(n.toString(16).length / 2)) === 32;
}

function classify(row, program, owner, personal) {
  const account = row.account;
  const parsed = account?.data?.parsed;
  const info = parsed?.info;
  const amount = info?.tokenAmount?.amount;
  if (!address(row.pubkey) || account?.owner !== program || account.executable !== false ||
      parsed?.type !== "account" || info?.owner !== owner || !address(info.mint) ||
      !validUnits(amount) ||
      !Number.isSafeInteger(account.lamports) || account.lamports < 0 ||
      !["initialized","frozen"].includes(info.state)) {
    return ["review","Incomplete account evidence"];
  }
  if (info.isNative === true) return ["wrapped","Contains wrapped SOL or its reserve"];
  if (info.isNative !== false) return ["review","Wrapped SOL status unknown"];
  if (BigInt(amount) > 0n) return ["occupied","Still holds tokens"];
  if (!personal) return ["review","Check the wallet type and signing authority"];
  if (info.closeAuthority != null && info.closeAuthority !== owner) return ["review","Another authority controls closure"];
  if (info.state === "frozen") return ["review","Frozen account needs separate review"];
  const extensions = info.extensions ?? [];
  if (!Array.isArray(extensions) || extensions.some(x => x?.extension !== "immutableOwner")) {
    return ["review","Special token extensions need review"];
  }
  // A larger-than-explained layout can contain extensions omitted by the parser.
  const bytes = account.space ?? account.data.space;
  const expected = program === PROGRAMS[1] && extensions.length === 1 ? 170 : 165;
  if (extensions.length > 1 || (program === PROGRAMS[0] && extensions.length) ||
      bytes !== expected || (account.data.space != null && account.data.space !== expected)) {
    return ["review","Account layout needs review"];
  }
  return ["empty","Empty, with closing authority assigned to this address"];
}

export function ordinaryWallet(owner, account) {
  return account?.owner === SYSTEM && account?.executable === false && account?.space === 0 &&
    ![SYSTEM,INCINERATOR].includes(owner) && address(owner) && onCurve(keyBytes(owner));
}

export function inspectSingle(key, token, ownerRead, ownerKey) {
  const info=token?.value?.data?.parsed?.info;
  if(!address(key) || !address(ownerKey) || !address(info?.owner) || ownerKey!==info.owner ||
     !PROGRAMS.includes(token?.value?.owner) || token.value.data.parsed.type!=="account" ||
     !Number.isSafeInteger(token.context?.slot) || token.context.slot<=0 ||
     !Number.isSafeInteger(ownerRead?.context?.slot) || ownerRead.context.slot<token.context.slot) {
    throw Error("Incomplete single-account read.");
  }
  const [kind,why]=classify({pubkey:key,account:token.value},token.value.owner,ownerKey,
    ordinaryWallet(ownerKey,ownerRead.value));
  return {owner:ownerKey,kind,why,slot:token.context.slot,lamports:token.value.lamports};
}

// getMultipleAccounts returns the wallet first, followed by accounts in request order.
export function recheckBatch(owner, recorded, read, minimumSlot) {
  const slot = read?.context?.slot;
  if (!Number.isSafeInteger(slot) || slot < minimumSlot ||
      !Array.isArray(read.value) || read.value.length !== recorded.length + 1) {
    throw Error("Incomplete finalized batch.");
  }
  const [wallet, ...accounts] = read.value;
  const personal = ordinaryWallet(owner, wallet);
  return recorded.map((row, index) => {
    const account = accounts[index];
    if (account === null) return {key:row.key, eligible:false, why:"Account no longer exists"};
    if (account?.data?.parsed?.info?.mint !== row.mint || account?.owner !== row.program) {
      return {key:row.key, eligible:false, why:"Recorded mint and token program could not be confirmed"};
    }
    const [kind, why] = classify({pubkey:row.key, account}, row.program, owner, personal);
    return {key:row.key, eligible:kind === "empty", lamports:account.lamports, why};
  });
}

export function inspect(s) {
  if (s?.version !== 1 || s.genesis !== GENESIS || !address(s.owner) ||
      !Number.isFinite(Date.parse(s.capturedAt)) || s.groups?.length !== 2 ||
      !Number.isSafeInteger(s.ownerRead?.context?.slot) || s.ownerRead.context.slot <= 0 ||
      !Object.hasOwn(s.ownerRead,"value")) throw Error("Incomplete mainnet snapshot.");
  const o = s.ownerRead.value;
  const personal = ordinaryWallet(s.owner,o);
  const seen = new Set(), rows = [];
  for (const program of PROGRAMS) {
    const g = s.groups.find(group => group.program === program);
    if (!g || !Number.isSafeInteger(g.slot) || g.slot < s.ownerRead.context.slot || !Array.isArray(g.rows)) {
      throw Error("Missing finalized account reads for one of the token programs.");
    }
    for (const raw of g.rows) {
      if (!raw || !address(raw.pubkey) || seen.has(raw.pubkey)) throw Error("Invalid or duplicate token account.");
      seen.add(raw.pubkey);
      const [kind,why] = classify(raw, program, s.owner, personal);
      rows.push({key:raw.pubkey, units:raw.account?.data?.parsed?.info?.tokenAmount?.amount, mint:raw.account?.data?.parsed?.info?.mint, kind, why,
                 lamports:raw.account?.lamports, program});
    }
  }
  const empty = rows.filter(x=>x.kind === "empty");
  const total = empty.reduce((sum,row)=>sum + BigInt(row.lamports),0n);
  return {rows, empty, total, personal};
}

// Use the decimal form of each parsed quote. Keep the product in base ten
// until after the comparison. Only labels and graph coordinates need a Number.
function decimalParts(value) {
  const [mantissa, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  return [BigInt(whole + fraction), Number(exponent) - fraction.length];
}

function quote(lamports, rate) {
  const [units, exponent] = decimalParts(rate);
  return String(BigInt(lamports) * units) + "e" + (exponent - 9);
}

export function compareQuote(amount, minimum) {
  // A conversion to Number can collapse distinct values to a tie.
  const display = Number(amount);
  if (display !== minimum) return display < minimum ? -1 : 1;
  const [a, powerA] = decimalParts(amount);
  const [b, powerB] = decimalParts(minimum);
  const base = Math.min(powerA, powerB);
  const diff = a * 10n ** BigInt(powerA - base) - b * 10n ** BigInt(powerB - base);
  return diff === 0n ? 0 : diff < 0n ? -1 : 1;
}

// Archived reports use the capture clock. A live quote must also pass at display time.
export function currentSpot(stamp, time) {
  if (!Number.isSafeInteger(stamp) || stamp <= 0 ||
      !Number.isSafeInteger(stamp * 1000) || !Number.isSafeInteger(time)) return false;
  const age = time - stamp * 1000;
  return age >= -60000 && age <= 3600000;
}

export function liveValue(snapshot, currency, lamports, now = Date.now()) {
  if (!currentSpot(snapshot?.market?.spot?.last_updated_at, now)) return null;
  const value = marketValue(snapshot, currency, lamports);
  return Number.isFinite(value?.value) ? value : null;
}

export function marketValue(snapshot, currency, lamports) {
  const m = snapshot.market, spot = m?.spot?.[currency], stamp = m?.spot?.last_updated_at;
  const captured = Date.parse(snapshot.capturedAt);
  if (!Number.isFinite(spot) || spot <= 0 || !currentSpot(stamp, captured)) return null;
  const start = captured - 7 * 86400000;
  const raw = m.charts?.[currency] || [];
  const points = Array.isArray(raw) ? raw.filter(p => Array.isArray(p) && Number.isFinite(p[0]) &&
    p[0] >= start - 3600000 && p[0] <= captured + 60000 && Number.isFinite(p[1]) && p[1] > 0)
    .map(([t,v])=>{
      const amount = quote(lamports,v);
      return [t, Number(amount), amount];
    }).sort((a,b)=>a[0]-b[0]) : [];
  const covered = points.length >= 2 && points[0][0] <= start + 7200000 &&
    points.at(-1)[0] >= captured - 7200000 &&
    points.every((p,i)=>i === 0 || (p[0]-points[i-1][0] > 0 && p[0]-points[i-1][0] <= 7200000));
  const exact = quote(lamports,spot);
  return {value:Number(exact), exact, rate:spot, stamp, points:covered ? points : []};
}

// Use only a newly fetched spot quote for a group of rechecked addresses.
// Re-evaluate freshness on each render, even after a change of currency.
export function recheckQuote(spot, currency, lamports, minimum, now=Date.now()){
  if(typeof lamports!=="bigint" || lamports<=0n || !Number.isSafeInteger(now) ||
     !Number.isFinite(new Date(now).getTime()))return null;
  const snapshot={market:{spot},capturedAt:new Date(now).toISOString()};
  const price=marketValue(snapshot,currency,lamports);
  if(!price || !Number.isFinite(price.value))return null;
  const order=Number.isFinite(minimum) && minimum>=0 ? compareQuote(price.exact,minimum) : null;
  return {value:price.value,stamp:price.stamp,order};
}

export function sol(lamports) {
  const n = BigInt(lamports);
  return (n / 1000000000n).toString() + ((n % 1000000000n) ? "." +
    (n % 1000000000n).toString().padStart(9,"0").replace(/0+$/,"") : "");
}

// From the already verified rows only. A selection can only remove lamports.
// Use the same price observations for both cases, including after a refresh.
export function planDeposits(report, keep, prices, currency, minimum) {
  let reserved=0n, count=0;
  for (const row of report.empty) {
    if (keep.has(row.key)) {
      reserved+=BigInt(row.lamports);
      count++;
    }
  }
  const remaining=report.total-reserved;
  const all=marketValue(prices,currency,report.total);
  const rest=marketValue(prices,currency,remaining);
  const stats=all && minimumReport(all.points,minimum);
  return {
    reserved, remaining, count, value:rest?.value ?? null,
    history:stats && {
      samples:all.points.length,
      allHits:stats.hits,
      remainingHits:minimumReport(rest.points,minimum).hits
    }
  };
}

// The wallet would quote the total cost in SOL. Accept an explicit decimal
// string, never a Number or a rounded fiat display. An empty field means zero.
export function costLamports(text) {
  if (typeof text !== "string") return null;
  const raw=text.trim();
  if (!raw) return 0n;
  if (!/^(?:0|[1-9][0-9]{0,10})(?:\.[0-9]{1,9})?$/.test(raw)) return null;
  const [whole, fraction=""]=raw.split(".");
  const value=BigInt(whole+fraction.padEnd(9,"0"));
  return value<=18446744073709551615n ? value : null;
}

// Smallest whole number of lamports reaching the fiat minimum at this rate.
// Divide only after moving both operands to integers. No interpolation or
// rounding to display currency. The result can exceed the entire balance.
export function neededLamports(rate, minimum) {
  if(!Number.isFinite(rate)||rate<=0||!Number.isFinite(minimum)||minimum<0) return null;
  const [price,power]=decimalParts(rate);
  const [target,scale]=decimalParts(minimum);
  const shift=scale+9-power;
  const top=target*10n**BigInt(Math.max(0,shift));
  const bottom=price*10n**BigInt(Math.max(0,-shift));
  return (top+bottom-1n)/bottom;
}

export function costPreview(balance, rate, minimum, text) {
  if(typeof balance!=="bigint" || balance<0n) throw Error("Invalid deposit total");
  const cost=costLamports(text);
  const required=neededLamports(rate,minimum);
  const limit=required===null || required>balance ? null : balance-required;
  const left=cost===null || cost>balance ? null : balance-cost;
  const meets=required===null || left===null ? null : left>=required;
  return {cost,required,limit,left,meets};
}

export function tokenLabel(mint) {
  return knownMints.get(mint)?.[0] ?? null;
}

// Count observations, never hours. CoinGecko's last sample may be off the hour.
export function minimumReport(points, minimum) {
  if (!Number.isFinite(minimum) || minimum < 0 || !points.length) return null;
  let low = Infinity, high = -Infinity, hits = 0, last = null;
  let atOrBelow = false;
  for (const [time, value, amount = value] of points) {
    low = Math.min(low, value);
    high = Math.max(high, value);
    const order = compareQuote(amount, minimum);
    if (order <= 0) atOrBelow = true;
    if (order >= 0) {
      hits++;
      last = time;
    }
  }
  return {hits, last, low, high, within: atOrBelow && hits > 0};
}

// The Associated Token Program uses (wallet, token program, mint) in that order.
// These helpers operate only on public address bytes. No signing material.
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
function keyBytes(key) {
  if (!address(key)) throw Error("Invalid public address");
  let n = 0n;
  for (const c of key) n = 58n*n + BigInt(ALPHABET.indexOf(c));
  const bytes = new Uint8Array(32);
  for (let i=31; i>=0; i--, n>>=8n) bytes[i]=Number(n&255n);
  return bytes;
}
function keyText(bytes) {
  let n=0n, text="", zeros=0;
  for (const x of bytes) n=(n<<8n)+BigInt(x);
  while (zeros<bytes.length && !bytes[zeros]) zeros++;
  for (; n; n/=58n) text=ALPHABET[Number(n%58n)]+text;
  return "1".repeat(zeros)+text;
}
const P=(1n<<255n)-19n;
const D=37095705934669439343138083508754565189542113879843219016388785533085940283555n;
function onCurve(bytes) {
  // Can these bytes decompress to an Edwards point? The high bit encodes sign.
  // x² = (y² - 1)/(d y² + 1). Multiplication instead of division changes
  // this by a square factor, so Euler's criterion gives the same answer.
  let y=BigInt(bytes[31]&127);
  for (let i=30;i>=0;i--) y=(y<<8n)+BigInt(bytes[i]);
  const yy=y*y%P, denom=(D*yy+1n)%P;
  if (!denom) return false;
  let a=(yy+P-1n)*denom%P, r=1n;
  if (!a) return true;
  for (let e=(P-1n)/2n;e;e>>=1n) {
    if (e&1n) r=r*a%P;
    a=a*a%P;
  }
  return r===1n;
}
export async function associatedKey(owner, mint, program) {
  if (!PROGRAMS.includes(program)) throw Error("Unknown token program");
  const seed = new Uint8Array([...keyBytes(owner),...keyBytes(program),...keyBytes(mint),0,
    ...keyBytes(ATA_PROGRAM),...new TextEncoder().encode("ProgramDerivedAddress")]);
  for (let bump=255;bump>0;bump--) {
    seed[96]=bump;
    const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",seed));
    if (!onCurve(bytes)) return keyText(bytes);
  }
  throw Error("Could not derive address");
}

// Nine distinct, fixed mint addresses. A symbol never selects a mint.
// Program and decimals checked at finalized mainnet slot 481661475.
const shortlist = [
  ["J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn","JitoSOL",9,0],
  ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v","USDC",6,0],
  ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB","USDT",6,0],
  ["4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R","RAY",6,0],
  ["JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN","JUP",6,0],
  ["mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So","mSOL",9,0],
  ["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263","BONK",5,0],
  ["2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo","PYUSD",6,1],
  ["6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN","TRUMP",6,0]
];

async function standardKeys(owner) {
  return Promise.all(shortlist.map(([mint,,,i])=>associatedKey(owner,mint,PROGRAMS[i])));
}

// Compare scopes within a single capture. Never mix a live read into the file.
// Two accounts for the same mint can have different addresses and treatment.
export async function coverageOf(snapshot) {
  const report=inspect(snapshot);
  if (!report.personal) throw Error("wallet");
  const keys=await standardKeys(snapshot.owner);
  const standards=new Map(keys.map((key,i)=>[key,shortlist[i]]));
  const outside=new Set();
  const accounts=[];
  for (const group of snapshot.groups) {
    for (const row of group.rows) {
      const token=standards.get(row.pubkey);
      if (!token) continue;
      const [mint,,decimals,index]=token;
      const info=row.account?.data?.parsed?.info;
      if (group.program!==PROGRAMS[index] || info?.mint!==mint ||
          info.owner!==snapshot.owner || info.tokenAmount?.decimals!==decimals ||
          !validUnits(info.tokenAmount.amount)) throw Error("incomplete");
    }
  }
  for (const row of report.empty) {
    const token=standards.get(row.key);
    if (!token) outside.add(row.key);
    accounts.push({key:row.key,name:token?.[1]??null,lamports:row.lamports});
  }
  return {report,accounts,outside};
}

// Extra mints need a mint record plus two candidate addresses apiece.
// The public RPC takes ten keys. Recheck the wallet with each set of up to three triples.
export function extraMints(text,owner) {
  if (typeof text!=="string" || text.length>2400) throw Error("list");
  const items=text.trim().split(/[\s,]+/);
  if(items.length>30) throw Error("limit");
  if(items.some(m=>!address(m)||m===owner||m===SYSTEM||PROGRAMS.includes(m))) throw Error("list");
  if(new Set(items).size!==items.length||shortlist.some(([mint])=>items.includes(mint))) throw Error("repeat");
  return items;
}

// First read the nine standard addresses. In each subsequent batch, owner and mint
// metadata are checked before classification, including the Token-2022 row.
export async function quickCheck(owner,read,extras=[]) {
  if (!address(owner) || shortlist.some(([mint])=>mint===owner) ||
      owner===SYSTEM || !onCurve(keyBytes(owner))) throw Error("wallet");
  if (!Array.isArray(extras) || extras.length>30 || extras.some(m=>!address(m))) throw Error("list");
  const mints=extras.length?extraMints(extras.join(" "),owner):[];
  const keys=await standardKeys(owner);
  const candidates=await Promise.all(mints.map(m=>Promise.all(PROGRAMS.map(p=>associatedKey(owner,m,p)))));
  const query=[owner,...keys,...mints.flatMap((m,i)=>[m,...candidates[i]])];
  if(new Set(query).size!==query.length) throw Error("address");
  if (await read("getGenesisHash",[])!==GENESIS) throw Error("network");
  const reply=await read("getMultipleAccounts",[[owner,...keys],{encoding:"jsonParsed",commitment:"finalized"}]);
  const slot=reply?.context?.slot;
  if (!Number.isSafeInteger(slot)||slot<1||!Array.isArray(reply.value)||reply.value.length!==10)
    throw Error("incomplete");
  if (!ordinaryWallet(owner,reply.value[0])) throw Error("wallet");
  const rows=shortlist.map(([mint,name,decimals,index],i)=>{
    const account=reply.value[i+1],key=keys[i],program=PROGRAMS[index];
    if(account===null)return {name,key,mint,kind:"missing"};
    const info=account?.data?.parsed?.info;
    if(!info || info.owner!==owner || info.mint!==mint || account.owner!==program ||
        info.tokenAmount?.decimals!==decimals || !validUnits(info.tokenAmount.amount))
      throw Error("incomplete");
    const [kind,why]=classify({pubkey:key,account},program,owner,true);
    return {key,mint,name,kind,why,units:info.tokenAmount.amount,
      lamports:kind==="empty"?account.lamports:null};
  });
  let endSlot=slot;
  for(let base=0;base<mints.length;base+=3){
    const batch=[owner,...query.slice(10+base*3,10+base*3+9)];
    const next=await read("getMultipleAccounts",[batch,{encoding:"jsonParsed",commitment:"finalized",minContextSlot:endSlot}]);
    const n=next?.context?.slot;
    if (!Number.isSafeInteger(n) || n<endSlot || !Array.isArray(next.value) ||
        next.value.length!==batch.length) throw Error("incomplete");
    if (!ordinaryWallet(owner,next.value[0])) throw Error("wallet");
    endSlot=n;
    for(let i=base;i<Math.min(base+3,mints.length);i++){
      const mint=mints[i], at=1+(i-base)*3;
      const [asset,...accounts]=next.value.slice(at,at+3);
      const row=depositAt(owner,mint,candidates[i],asset,accounts,n);
      if (row.kind!=="missing"){
        const info=asset.data.parsed.info;
        const token=accounts[PROGRAMS.indexOf(asset.owner)].data.parsed;
        if (token.type!=="account" || !validUnits(row.units) || !Number.isInteger(info.decimals) ||
            info.decimals<0 || info.decimals>255 || info.decimals!==token.info.tokenAmount.decimals) throw Error("incomplete");
      }
      rows.push({...row,mint,extra:true,name:mint.slice(0,6)+"…"+mint.slice(-5)});
    }
  }
  const total=rows.reduce((sum,r)=>r.kind==="empty"?sum+BigInt(r.lamports):sum,0n);
  return mints.length?{slot,endSlot,rows,total}:{slot,rows,total};
}

// Read one wallet and up to two associated accounts at one finalized slot.
// A missing token account is a valid outcome. A missing response is not.
async function readDeposits(owner,mints,read) {
  if (!address(owner)||mints.some(m=>!address(m)||m===owner)) throw Error("address");
  const candidates=await Promise.all(mints.map(mint=>
    Promise.all(PROGRAMS.map(p=>associatedKey(owner,mint,p)))));
  if (await read("getGenesisHash",[])!==GENESIS) throw Error("network");
  const keys=[owner,...mints.flatMap((mint,index)=>[mint,...candidates[index]])];
  const reply=await read("getMultipleAccounts",[keys,{encoding:"jsonParsed",commitment:"finalized"}]);
  const slot=reply?.context?.slot;
  if (!Number.isSafeInteger(slot)||slot<1||!Array.isArray(reply.value)||reply.value.length!==keys.length)
    throw Error("incomplete");
  if (!ordinaryWallet(owner,reply.value[0])) throw Error("wallet");
  const rows=mints.map((mint,index)=>{
    const start=1+index*3;
    const [asset,...accounts]=reply.value.slice(start,start+3);
    return depositAt(owner,mint,candidates[index],asset,accounts,slot);
  });
  return {slot,rows};
}

export async function checkDeposit(owner,mint,read) {
  return (await readDeposits(owner,[mint],read)).rows[0];
}

export async function compareDeposits(owner,read) {
  const mints=[...knownMints.keys()];
  const {slot,rows}=await readDeposits(owner,mints,read);
  const total=rows.reduce((sum,row)=>row.kind==="empty"?sum+BigInt(row.lamports):sum,0n);
  return {slot,total,rows:rows.map((row,i)=>({
    ...row,mint:mints[i],name:knownMints.get(mints[i])[0]
  }))};
}

function depositAt(owner,mint,keys,asset,accounts,slot) {
  const i=PROGRAMS.indexOf(asset?.owner);
  if (i<0||asset.executable!==false||asset.data?.parsed?.type!=="mint"||
      asset.data.parsed.info?.isInitialized!==true) throw Error("mint");
  const key=keys[i], account=accounts[i];
  if (account===null) return {kind:"missing",slot,key};
  if (account?.owner!==PROGRAMS[i]||account?.data?.parsed?.info?.mint!==mint||
      account.data.parsed.info.owner!==owner) throw Error("mismatch");
  const [kind,why]=classify({pubkey:key,account},PROGRAMS[i],owner,true);
  return {kind,why,key,slot,units:account.data.parsed.info.tokenAmount?.amount,lamports:kind==="empty"?account.lamports:null};
}

// Use the raw SPL u64. Rounded UI amounts can hide a single base unit.
function validUnits(amount) {
  return typeof amount==="string" && /^(0|[1-9][0-9]{0,19})$/.test(amount) &&
    BigInt(amount)<=18446744073709551615n;
}
const knownMints=new Map([
  ["J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",["JitoSOL",9]],
  ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",["USDC",6]]
]);
export function tokenQuantity(mint,units) {
  if(!validUnits(units))return null;
  const token=knownMints.get(mint) ?? shortlist.find(([key])=>key===mint)?.slice(1);
  if(!token)return units+(units==="1"?" base unit":" base units");
  const [name,decimals]=token;
  const digits=units.padStart(decimals+1,"0");
  const fraction=digits.slice(-decimals).replace(/0+$/,"");
  return digits.slice(0,-decimals)+(fraction?"."+fraction:"")+" "+name;
}

// Show this lesson only if the two rows really support the comparison.
export function depositExample(rows) {
  const [jito,usdc]=[...knownMints.keys()].map(mint=>rows.find(row=>row.mint===mint));
  if(jito?.kind!=="empty" || jito.units!=="0" || usdc?.kind!=="occupied" ||
     usdc.units!=="1" || jito.program!==PROGRAMS[0] || usdc.program!==PROGRAMS[0] ||
     !jito.lamports || jito.lamports!==usdc.lamports)return null;
  return [jito,usdc];
}

// A new nine-token read owns a new cache. Only the currency goes to the
// price reader. Switching away and back can reuse an in-flight request.
export function quickPrices(read, clock = () => Date.now()) {
  const entries = new Map();
  return function load(code) {
    if (!["vnd", "usd", "eur"].includes(code)) throw Error("Unknown currency");
    const prior = entries.get(code);
    const time = clock();
    if (prior && (prior.pending || (time >= prior.at && time - prior.at < 300000 &&
        currentSpot(prior.stamp, time)))) {
      return prior.promise;
    }
    const entry = {pending: true};
    entries.set(code, entry);
    entry.promise = Promise.resolve().then(() => read(code)).then(market => {
      entry.at = clock();
      const snapshot = {market, capturedAt: new Date(entry.at).toISOString()};
      const check = marketValue(snapshot, code, 1000000000n);
      if (!check?.points.length) entries.delete(code);
      else entry.stamp = check.stamp;
      return check ? snapshot : null;
    }).catch(() => {
      entries.delete(code);
      return null;
    }).finally(() => { entry.pending = false; });
    return entry.promise;
  };
}

// Minimum cardinality among empty deposits, before costs. For a given count,
// the largest balances always maximise the sum. Keep the source order intact.
export function depositCount(balances, rate, minimum) {
  const required=neededLamports(rate, minimum);
  if(required===null || !Array.isArray(balances) ||
      balances.some(v=>!Number.isSafeInteger(v)||v<0)) return null;
  const amounts=balances.slice().sort((a,b)=>b-a);
  let total=0n, smaller=null, count=0;
  for (const amount of amounts) {
    if(total>=required) break;
    smaller=total;
    total+=BigInt(amount);
    count++;
  }
  return {count:total>=required?count:null, covered:total, smaller:total>=required?smaller:null, required};
}

// At each observed price, how few of the same deposits would reach the minimum?
// For a given count, no subset can exceed the sum of the largest deposits.
// Retain both sides of every change, even when a rounded label looks unchanged.
export function weeklyCounts(balances, snapshot, currency, minimum) {
  if (!Array.isArray(balances) || !balances.length ||
      balances.some(n=>!Number.isSafeInteger(n) || n<0) ||
      !Number.isFinite(minimum) || minimum<=0 || !snapshot) return null;
  // Reuse the chart's coverage checks. One SOL gives the original unit prices.
  const prices=marketValue(snapshot,currency,1000000000n)?.points;
  if (!prices?.length) return null;
  const prefix=[0n];
  for (const value of balances.slice().sort((a,b)=>b-a))
    prefix.push(prefix.at(-1)+BigInt(value));
  const frequencies=new Map(), changes=[];
  let last;
  for (const [time,rate] of prices) {
    const required=neededLamports(rate,minimum);
    if (required===null) return null;
    let lo=1,hi=prefix.length;
    while(lo<hi) {
      const mid=Math.floor((lo+hi)/2);
      if(prefix[mid]<required) lo=mid+1;
      else hi=mid;
    }
    const count=lo===prefix.length ? null : lo;
    frequencies.set(count,(frequencies.get(count)??0)+1);
    const current={time,rate,count};
    if(last && count!==last.count) {
      // Hold the smaller feasible set constant to isolate the price effect.
      const size=Math.min(count??Infinity,last.count??Infinity);
      const amount=prefix[size];
      const observation=point=>{
        const exact=quote(amount,point.rate);
        return {...point,exact,meets:compareQuote(exact,minimum)>=0};
      };
      changes.push({size,amount,from:observation(last),to:observation(current)});
    }
    last=current;
  }
  const groups=[...frequencies].sort(([a],[b])=>(a??Infinity)-(b??Infinity));
  return {groups,changes,samples:prices.length,first:prices[0][0],last:last.time};
}
