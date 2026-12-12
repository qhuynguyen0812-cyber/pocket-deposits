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
      !/^\d+$/.test(typeof amount === "string" ? amount : "") ||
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
    ![SYSTEM,INCINERATOR].includes(owner);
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
      rows.push({key:raw.pubkey, mint:raw.account?.data?.parsed?.info?.mint, kind, why,
                 lamports:raw.account?.lamports, program});
    }
  }
  const empty = rows.filter(x=>x.kind === "empty");
  const total = empty.reduce((sum,row)=>sum + BigInt(row.lamports),0n);
  return {rows, empty, total, personal};
}

export function marketValue(snapshot, currency, lamports) {
  const m = snapshot.market, spot = m?.spot?.[currency], stamp = m?.spot?.last_updated_at;
  const captured = Date.parse(snapshot.capturedAt);
  const factor = Number(lamports) / 1e9;
  if (!Number.isFinite(spot) || spot <= 0 || !Number.isSafeInteger(stamp) ||
      stamp * 1000 > captured + 60000 || captured - stamp * 1000 > 3600000) return null;
  const start = captured - 7 * 86400000;
  const raw = m.charts?.[currency] || [];
  const points = Array.isArray(raw) ? raw.filter(p => Array.isArray(p) && Number.isFinite(p[0]) &&
    p[0] >= start - 3600000 && p[0] <= captured + 60000 && Number.isFinite(p[1]) && p[1] > 0)
    .map(([t,v])=>[t, v * factor]).sort((a,b)=>a[0]-b[0]) : [];
  const covered = points.length >= 2 && points[0][0] <= start + 7200000 &&
    points.at(-1)[0] >= captured - 7200000 &&
    points.every((p,i)=>i === 0 || (p[0]-points[i-1][0] > 0 && p[0]-points[i-1][0] <= 7200000));
  return {value:spot * factor, rate:spot, stamp, points:covered ? points : []};
}

export function sol(lamports) {
  const n = BigInt(lamports);
  return (n / 1000000000n).toString() + ((n % 1000000000n) ? "." +
    (n % 1000000000n).toString().padStart(9,"0").replace(/0+$/,"") : "");
}

// Count observations, never hours. CoinGecko's last sample may be off the hour.
export function minimumReport(points, minimum) {
  if (!Number.isFinite(minimum) || minimum < 0 || !points.length) return null;
  let low = Infinity, high = -Infinity, hits = 0, last = null;
  for (const [time, value] of points) {
    low = Math.min(low, value);
    high = Math.max(high, value);
    if (value >= minimum) {
      hits++;
      last = time;
    }
  }
  return {hits, last, low, high, within: low <= minimum && minimum <= high};
}
