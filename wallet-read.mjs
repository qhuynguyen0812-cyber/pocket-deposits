// Read-only endpoint shared by the web demo and the offline tests.
import { address, PROGRAMS, inspect, ordinaryWallet, GENESIS } from "./demo/core.mjs";

const RPC = "https://api.mainnet-beta.solana.com";
const MAX_ACCOUNTS = 1000;

class ReadError extends Error {
  constructor(code, status=503) {
    super(code);
    this.status = status;
  }
}

async function readLimited(body, maxBytes) {
  if (!body) throw new ReadError("empty_body", 400);
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw new ReadError("too_large", 413);
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function rpc(method, params) {
  const response = await fetch(RPC, {
    method: "POST", redirect: "error",
    headers: { "Content-Type":"application/json" },
    signal: AbortSignal.timeout(8500),
    body: JSON.stringify({ id:1, jsonrpc:"2.0", method, params })
  });
  if (!response.ok) throw new ReadError("rpc_unavailable");
  const message = JSON.parse(await readLimited(response.body, 1900000));
  if (message.jsonrpc !== "2.0" || message.id !== 1 || message.error || !Object.hasOwn(message, "result")) {
    throw new ReadError("rpc_incomplete");
  }
  return message.result;
}

export async function scanWallet(owner, read=rpc) {
  if (!address(owner)) throw new ReadError("invalid_address", 400);
  const genesis = await read("getGenesisHash", []);
  if (genesis !== GENESIS) throw new ReadError("network");
  const opts = { encoding:"jsonParsed", commitment:"finalized" };
  const ownerRead = await read("getAccountInfo", [owner, {...opts, encoding:"base64",dataSlice:{offset:0,length:0}}]);
  const minContextSlot = ownerRead?.context?.slot;
  if (!Number.isSafeInteger(minContextSlot) || minContextSlot < 1 || !Object.hasOwn(ownerRead, "value")) {
    throw new ReadError("rpc_incomplete");
  }
  if (!ownerRead.value) throw new ReadError("missing_wallet", 422);
  if (!ordinaryWallet(owner, ownerRead.value)) throw new ReadError("not_wallet", 422);
  const groups = await Promise.all(PROGRAMS.map(async program => {
    const result = await read("getTokenAccountsByOwner", [owner, {programId:program}, {...opts, minContextSlot}]);
    if (!Array.isArray(result?.value)) throw new ReadError("rpc_incomplete");
    if (result.value.length > MAX_ACCOUNTS) throw new ReadError("too_large", 413);
    for (const row of result.value) {
      const parsed = row?.account?.data?.parsed;
      if (row?.account?.owner !== program || parsed?.type !== "account" || parsed.info?.owner !== owner) {
        throw new ReadError("rpc_incomplete");
      }
    }
    return {program, slot:result.context?.slot, rows:result.value};
  }));
  if (groups[0].rows.length + groups[1].rows.length > MAX_ACCOUNTS) throw new ReadError("too_large", 413);
  const snapshot = {version:1, owner, rpc:RPC, genesis, ownerRead, groups, market:null, capturedAt:new Date().toISOString()};
  inspect(snapshot);
  return snapshot;
}

export async function walletResponse(request, read=rpc) {
  const url = new URL(request.url);
  const respond = (status, body) => Response.json(body, {
    status, headers: {"Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"}
  });
  if (url.pathname !== "/scan" || url.search) return respond(404, {error:"not_found"});
  if (request.method !== "POST") return respond(405, {error:"post_only"});
  if (request.headers.get("Origin") !== url.origin) return respond(403, {error:"origin"});
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return respond(415, {error:"expected_json"});
  }
  let input;
  try {
    input = JSON.parse(await readLimited(request.body, 160));
    if (!input || Object.keys(input).length !== 1 || !address(input.address)) throw new Error();
  } catch {
    return respond(400, {error:"invalid_address"});
  }
  try {
    return respond(200, await scanWallet(input.address, read));
  } catch (error) {
    if (error instanceof ReadError) return respond(error.status, {error:error.message});
    return respond(503, {error:"rpc_incomplete"});
  }
}
