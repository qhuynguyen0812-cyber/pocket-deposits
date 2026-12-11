"""Read finalized token accounts and CoinGecko SOL prices. Only public, read-only APIs."""
import argparse
import datetime as dt
import json
import re
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
SAMPLE = "4kg8oh3jdNtn7j2wcS7TrUua31AgbLzDVkBZgTAe44aF"
RPC = "https://api.mainnet-beta.solana.com"
GECKO = "https://api.coingecko.com/api/v3"
PROGRAMS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
            "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"]
GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"
CURRENCIES = ["usd", "vnd", "eur"]
ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"

def valid_address(address):
    if not isinstance(address, str) or not re.fullmatch(r"[1-9A-HJ-NP-Za-km-z]{32,44}", address):
        return False
    value = 0
    for digit in address:
        value = value * 58 + ALPHABET.index(digit)
    return len(address) - len(address.lstrip("1")) + (value.bit_length() + 7) // 8 == 32

def fetch(url, payload=None):
    body = json.dumps(payload).encode() if payload else None
    req = Request(url, data=body, headers={"Content-Type":"application/json", "User-Agent":"PocketDeposits/1.0"})
    for attempt in range(2):
        try:
            with urlopen(req, timeout=10) as response:
                return json.load(response)
        except HTTPError as exc:
            if exc.code not in (429,502,503) or attempt:
                raise
            time.sleep(2)

def rpc(method, args):
    result = fetch(RPC, {"jsonrpc":"2.0", "id":1, "method":method, "params":args})
    if "error" in result or "result" not in result:
        raise ValueError(f"Solana could not read {method}. Please try again later.")
    return result["result"]

def prices():
    simple = fetch(GECKO + "/simple/price?" + urlencode(
        {"ids":"solana", "vs_currencies":",".join(CURRENCIES), "include_last_updated_at":"true"}))["solana"]
    charts = {}
    for currency in CURRENCIES:
        try:
            points = fetch(GECKO + "/coins/solana/market_chart?" + urlencode(
                {"vs_currency":currency, "days":7}))["prices"]
            charts[currency] = points
        except (KeyError, ValueError, OSError):
            charts[currency] = []
    return {"spot":simple, "charts":charts}

def snapshot(wallet):
    if not valid_address(wallet):
        raise ValueError("Enter a Solana public address of exactly 32 decoded bytes.")
    if rpc("getGenesisHash", []) != GENESIS:
        raise ValueError("Wrong Solana network.")
    opts = {"encoding":"jsonParsed", "commitment":"finalized"}
    owner = rpc("getAccountInfo", [wallet, opts])
    opts["minContextSlot"] = owner["context"]["slot"]
    groups = []
    for program in PROGRAMS:
        result = rpc("getTokenAccountsByOwner", [wallet, {"programId":program}, opts])
        groups.append({"program":program, "slot":result["context"]["slot"], "rows":result["value"]})
    try:
        market = prices()
    except (KeyError, ValueError, OSError):
        market = None
    return {"version":1, "owner":wallet, "rpc":RPC, "genesis":GENESIS, "ownerRead":owner,
            "groups":groups, "market":market, "capturedAt":dt.datetime.now(dt.timezone.utc).isoformat()}

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("address", nargs="?", default=SAMPLE)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    report = snapshot(args.address)
    tmp = args.out.with_suffix(".tmp")
    tmp.write_text(json.dumps(report, separators=(",",":"), allow_nan=False),encoding="utf-8")
    tmp.replace(args.out)
    print("Finalized slots", [g["slot"] for g in report["groups"]], "accounts", [len(g["rows"]) for g in report["groups"]])
