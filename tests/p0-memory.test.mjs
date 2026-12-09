import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryIdentity, memoryContext, preferenceMemory } from "../modules/memory.mjs";

function mockKv() {
  const values = new Map();
  const expiries = new Map();
  return {
    values, expiries,
    async get(key, type) {
      const value=values.get(key);
      if(value===undefined)return null;
      return type==="json"?JSON.parse(value):value;
    },
    async put(key,value,options) { values.set(key,value); expiries.set(key,options?.expirationTtl); },
    async delete(key) { values.delete(key); }
  };
}
const principal=(provider,subject)=>({provider,subject});

test("Memory identity is derived from verified Web2 provider and subject",()=>{
 assert.equal(memoryIdentity(principal("cloudflare_access","employee-1")),"cloudflare_access:employee-1");
 assert.notEqual(memoryIdentity(principal("cloudflare_access","employee-1")),memoryIdentity(principal("cloudflare_access","employee-2")));
 assert.notEqual(memoryIdentity(principal("cloudflare_access","employee-1")),memoryIdentity(principal("other_idp","employee-1")));
 assert.throws(()=>memoryIdentity(null),/Verified enterprise identity required/);
 assert.throws(()=>memoryIdentity({provider:"cloudflare_access",subject:""}),/Verified enterprise identity required/);
});

test("Memory requires verified enterprise identity and explicit consent to save",async()=>{
 const kv=mockKv();
 await assert.rejects(preferenceMemory({MEMORY_KV:kv},"",{action:"save",consent:true,workspace_id:"ws-1",zone_key:"default",preferences:{language:"vi"}}),/Verified enterprise identity required/);
 await assert.rejects(preferenceMemory({MEMORY_KV:kv},"cloudflare_access:employee-1",{action:"save",workspace_id:"ws-1",zone_key:"default",preferences:{language:"vi"}}),/Explicit consent required/);
 assert.equal(kv.values.size,0);
});

test("Memory saves allowlisted preferences with 30-day TTL in Web2 scoped namespace",async()=>{
 const kv=mockKv(), identity=memoryIdentity(principal("cloudflare_access","employee-1"));
 const saved=await preferenceMemory({MEMORY_KV:kv},identity,{action:"save",consent:true,workspace_id:"ws-1",zone_key:"default",preferences:{language:"vi",format:"brief",units:"metric"}});
 assert.deepEqual(saved,{saved:true,preferences:{language:"vi",format:"brief",units:"metric"}});
 const key="portway:preferences:v3:ws-1:default:cloudflare_access%3Aemployee-1";
 assert.equal(kv.expiries.get(key),2592000);
 assert.deepEqual(await preferenceMemory({MEMORY_KV:kv},identity,{action:"read",consent:true,workspace_id:"ws-1",zone_key:"default"}),{preferences:{language:"vi",format:"brief",units:"metric"}});
});

test("Memory rejects arbitrary fields and isolates identities and workspaces",async()=>{
 const kv=mockKv(), a=memoryIdentity(principal("cloudflare_access","employee-1")), b=memoryIdentity(principal("cloudflare_access","employee-2"));
 await assert.rejects(preferenceMemory({MEMORY_KV:kv},a,{action:"save",consent:true,workspace_id:"ws-1",zone_key:"default",preferences:{health:"private"}}),/Unsupported preference/);
 await preferenceMemory({MEMORY_KV:kv},a,{action:"save",consent:true,workspace_id:"ws-1",zone_key:"default",preferences:{language:"vi"}});
 assert.deepEqual(await preferenceMemory({MEMORY_KV:kv},b,{action:"read",consent:true,workspace_id:"ws-1",zone_key:"default"}),{preferences:{}});
 assert.deepEqual(await preferenceMemory({MEMORY_KV:kv},a,{action:"read",consent:true,workspace_id:"ws-2",zone_key:"default"}),{preferences:{}});
});

test("Memory deletes only the current enterprise identity and workspace zone key",async()=>{
 const kv=mockKv(), a=memoryIdentity(principal("cloudflare_access","employee-1")), b=memoryIdentity(principal("cloudflare_access","employee-2"));
 const scope={workspace_id:"ws-1",zone_key:"default"};
 await preferenceMemory({MEMORY_KV:kv},a,{...scope,action:"save",consent:true,preferences:{language:"en"}});
 await preferenceMemory({MEMORY_KV:kv},b,{...scope,action:"save",consent:true,preferences:{language:"vi"}});
 assert.deepEqual(await preferenceMemory({MEMORY_KV:kv},a,{...scope,action:"delete"}),{deleted:true});
 assert.deepEqual(await preferenceMemory({MEMORY_KV:kv},a,{...scope,action:"read",consent:true}),{preferences:{}});
 assert.deepEqual(await preferenceMemory({MEMORY_KV:kv},b,{...scope,action:"read",consent:true}),{preferences:{language:"vi"}});
});

test("Memory context reads only when explicit consent and verified Web2 principal exist",async()=>{
 const kv=mockKv(), p=principal("cloudflare_access","employee-1"), scope={workspace_id:"ws-1",zone_key:"default"};
 await preferenceMemory({MEMORY_KV:kv},memoryIdentity(p),{...scope,action:"save",consent:true,preferences:{language:"vi"}});
 assert.match(await memoryContext({MEMORY_KV:kv},true,p,scope),/language/);
 assert.equal(await memoryContext({MEMORY_KV:kv},false,p,scope),"");
 assert.equal(await memoryContext({MEMORY_KV:kv},true,null,scope),"");
});

test("Memory fails closed when KV is not bound",async()=>{
 await assert.rejects(preferenceMemory({},"cloudflare_access:employee-1",{action:"read",consent:true,workspace_id:"ws-1",zone_key:"default"}),/Memory unavailable/);
});
