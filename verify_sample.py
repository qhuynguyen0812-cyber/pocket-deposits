"""Compare the bundled example against a fresh independent binary account read."""
import base64
import json
from pathlib import Path
from capture import GENESIS, PROGRAMS, ROOT, SAMPLE, rpc

def pubkey(text):
    alphabet="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
    n=0
    for ch in text:
        n=n*58+alphabet.index(ch)
    return n.to_bytes(32,"big")

if __name__ == "__main__":
    s=json.loads((ROOT/"demo/sample.json").read_text())
    assert rpc("getGenesisHash",[])==s["genesis"]==GENESIS and s["owner"]==SAMPLE
    rows=[r for g in s["groups"] for r in g["rows"]]
    observed=rpc("getMultipleAccounts",[[r["pubkey"] for r in rows],
                 {"commitment":"finalized","encoding":"base64","minContextSlot":max(g["slot"] for g in s["groups"])}])
    eligible=[]
    for row,account in zip(rows,observed["value"],strict=True):
        assert account is not None and account["owner"]==row["account"]["owner"]
        payload=base64.b64decode(account["data"][0],validate=True)
        amount=int.from_bytes(payload[64:72],"little")
        parsed=row["account"]["data"]["parsed"]["info"]
        assert amount==int(parsed["tokenAmount"]["amount"]) and payload[32:64]==pubkey(SAMPLE)
        assert account["lamports"]==row["account"]["lamports"] and payload[:32]==pubkey(parsed["mint"])
        native_option=int.from_bytes(payload[109:113],"little")
        authority_option=int.from_bytes(payload[129:133],"little")
        controls=authority_option==0 or (authority_option==1 and payload[133:165]==pubkey(SAMPLE))
        known=(len(payload)==165 or (account["owner"]==PROGRAMS[1] and len(payload)==170 and
                                   payload[165:170]==bytes([2,7,0,0,0])))
        if amount==0 and native_option==0 and controls and payload[108]==1 and known:
            eligible.append(account["lamports"])
    print("Independent binary read at finalized slot",observed["context"]["slot"])
    print(len(rows),"accounts,",len(eligible),"empty candidates,",sum(eligible),"lamports.")
    assert len(eligible)==6 and sum(eligible)==12235680
