// The main report and walkthrough make claims about exactly this recording.
const digest="9535df3854bcd3575a8aed406b739d7a3c9ea04624755166787cacd5c6326c8d";
export async function savedExample(bytes) {
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  if (Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,"0")).join("")!==digest)
    throw Error("Changed example snapshot");
  return importSnapshot(bytes);
}

export class RepeatedField extends Error {}

// A repeated key can turn a nonzero token balance into a zero. Check names
// within each object before JSON.parse discards earlier values. Bound nesting
// before parsing, including arrays. JSON.parse still validates the grammar.
export function importSnapshot(bytes) {
  if(bytes.byteLength>16_000_000) throw Error("Snapshot too large");
  const text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  const stack=[];
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==="{" || ch==="["){
      if(stack.length>=64) throw Error("Snapshot too deeply nested");
      stack.push(ch==="{" ? new Set() : null);
    } else if(ch==="}" || ch==="]") stack.pop();
    else if(ch==='"'){
      const start=i++;
      while(i<text.length && text[i]!=='"') {
        if(text[i]==="\\") i++;
        i++;
      }
      if(i>=text.length) throw new SyntaxError("Unterminated string");
      let next=i+1;
      while(/\s/.test(text[next])) next++;
      if(text[next]!==":") continue;
      const key=JSON.parse(text.slice(start,i+1));
      const names=stack.at(-1);
      if(!names) throw new SyntaxError("Field outside object");
      if(names.has(key)) throw new RepeatedField("Repeated field in snapshot");
      names.add(key);
    }
  }
  return JSON.parse(text);
}
