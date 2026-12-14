import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import worker from "../worker.js";

const origin="https://example.com";
const issuer="https://test-team.cloudflareaccess.com";
const audience="workspace-audience";
const pair=await webcrypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
const jwk=await webcrypto.subtle.exportKey("jwk",pair.publicKey);
Object.assign(jwk,{kid:"rag-test-key",alg:"RS256",use:"sig"});
const b64=value=>Buffer.from(typeof value==="string"?value:JSON.stringify(value)).toString("base64url");
async function token(){
  const now=Math.floor(Date.now()/1000),header=b64({alg:"RS256",typ:"JWT",kid:jwk.kid});
  const payload=b64({iss:issuer,aud:audience,sub:"user-a",exp:now+300,nbf:now-5,email:"user-a@example.com",email_verified:true});
  const input=header+"."+payload;
  const signature=await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5",pair.privateKey,new TextEncoder().encode(input));
  return input+"."+Buffer.from(signature).toString("base64url");
}
const withJwks=async fn=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>{
    assert.equal(url,issuer+"/cdn-cgi/access/certs");
    return Response.json({keys:[jwk]});
  };
  try{return await fn()}finally{globalThis.fetch=original}
};
const assertion=await token();
const request=(body,access=assertion)=>new Request("https://worker.example/api/knowledge/search",{
  method:"POST",headers:{"Content-Type":"application/json",Origin:origin,...(access?{"Cf-Access-Jwt-Assertion":access}:{})},body
});
const rows=[
  {id:"P101",review_version:2,last_review_transition_id:"transition-P101",title:"Hiệp định Thuận lợi hóa Thương mại",entities:"WTO Tổ chức Thương mại Thế giới",source_organization:"World Trade Organization",source_url:"https://www.wto.org/english/tratop_e/tradfa_e/tradfa_e.htm",review_due_at:"2099-12-31T23:59:59Z",approval_status:"approved",rag_enabled:1,workspace_id:"w1",zone_key:"zone-a",body:"TFA simplifies customs procedures."},
  {id:"draft",title:"WTO draft",source_url:"https://example.org/draft",approval_status:"draft",rag_enabled:0,workspace_id:"w1",zone_key:"zone-a",body:"Draft evidence"},
  {id:"unsafe",title:"WTO unsafe",source_url:"http://example.org/source",approval_status:"approved",rag_enabled:1,workspace_id:"w1",zone_key:"zone-a",body:"Unsafe source"},
  {id:"blank",title:"WTO blank",source_url:"https://example.org/blank",approval_status:"approved",rag_enabled:1,workspace_id:"w1",zone_key:"zone-a",body:"  "},
  {id:"expired",title:"WTO expired review",source_url:"https://example.org/expired",approval_status:"approved",rag_enabled:1,review_due_at:"2026-01-01T00:00:00Z",workspace_id:"w1",zone_key:"zone-a",body:"Expired review must not enter RAG"},
  {id:"malformed",title:"WTO malformed review date",source_url:"https://example.org/malformed",approval_status:"approved",rag_enabled:1,review_due_at:"not-a-date",workspace_id:"w1",zone_key:"zone-a",body:"Malformed review date must not enter RAG"},
  {id:"impossible-date",title:"WTO impossible review date",source_url:"https://example.org/impossible-date",approval_status:"approved",rag_enabled:1,review_due_at:"2099-02-30T00:00:00Z",workspace_id:"w1",zone_key:"zone-a",body:"Impossible calendar date must not enter RAG"},
  {id:"future",review_version:2,last_review_transition_id:"transition-future",title:"WTO future review",source_url:"https://example.org/future",approval_status:"approved",rag_enabled:1,review_due_at:"2099-01-01T00:00:00Z",workspace_id:"w1",zone_key:"zone-a",body:"Later record stays eligible"},
  {id:"no-audit",title:"WTO no audit",source_url:"https://example.org/no-audit",approval_status:"approved",rag_enabled:1,review_due_at:"2099-01-01T00:00:00Z",workspace_id:"w1",zone_key:"zone-a",body:"Missing current audit must not enter RAG"},
  {id:"stale-audit",review_version:3,last_review_transition_id:"transition-stale-audit",title:"WTO stale audit",source_url:"https://example.org/stale-audit",approval_status:"approved",rag_enabled:1,review_due_at:"2099-01-01T00:00:00Z",workspace_id:"w1",zone_key:"zone-a",body:"Old audit version must not enter RAG"},
  {id:"revoked-audit",review_version:2,last_review_transition_id:"transition-revoked-audit",title:"WTO revoked audit",source_url:"https://example.org/revoked-audit",approval_status:"approved",rag_enabled:1,review_due_at:"2099-01-01T00:00:00Z",workspace_id:"w1",zone_key:"zone-a",body:"Revoked audit must not enter RAG"},
  {id:"missing-review",title:"WTO missing review",source_url:"https://example.org/missing-review",approval_status:"approved",rag_enabled:1,workspace_id:"w1",zone_key:"zone-a",body:"Missing review date must not enter RAG"},
  {id:"blank-review",title:"WTO blank review",source_url:"https://example.org/blank-review",approval_status:"approved",rag_enabled:1,review_due_at:"  ",workspace_id:"w1",zone_key:"zone-a",body:"Blank review date must not enter RAG"},
  {id:"null-review",title:"WTO null review",source_url:"https://example.org/null-review",approval_status:"approved",rag_enabled:1,review_due_at:null,workspace_id:"w1",zone_key:"zone-a",body:"Null review date must not enter RAG"},
  {id:"foreign",title:"WTO foreign zone",source_url:"https://example.org/foreign",approval_status:"approved",rag_enabled:1,workspace_id:"w1",zone_key:"zone-b",body:"Other zone data"}
];
const reviewEvents=[
  {transition_id:"transition-P101",knowledge_id:"P101",workspace_id:"w1",zone_key:"zone-a",action:"approved",to_status:"approved",rag_enabled:1,record_version:2},
  {transition_id:"transition-future",knowledge_id:"future",workspace_id:"w1",zone_key:"zone-a",action:"approved",to_status:"approved",rag_enabled:1,record_version:2},
  {transition_id:"transition-stale-audit",knowledge_id:"stale-audit",workspace_id:"w1",zone_key:"zone-a",action:"approved",to_status:"approved",rag_enabled:1,record_version:2},
  {transition_id:"transition-revoked-audit",knowledge_id:"revoked-audit",workspace_id:"w1",zone_key:"zone-a",action:"revoked",to_status:"revoked",rag_enabled:0,record_version:2}
];
function makeDb(){
  let sqlSeen="",binds=[];
  return {
    get sql(){return sqlSeen},get binds(){return binds},
    prepare(sql){sqlSeen=sql;return{bind(...params){binds=params;return{
      async all(){return{results:rows.filter(row=>row.workspace_id===params[0]&&row.zone_key===params[1]&&row.approval_status==="approved"&&row.rag_enabled===1&&reviewEvents.some(event=>event.transition_id===row.last_review_transition_id&&event.knowledge_id===row.id&&event.workspace_id===row.workspace_id&&event.zone_key===row.zone_key&&event.action==="approved"&&event.to_status==="approved"&&event.rag_enabled===1&&event.record_version===row.review_version)&&(typeof row.review_due_at==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(row.review_due_at)&&Number.isFinite(Date.parse(row.review_due_at))&&new Date(Date.parse(row.review_due_at)).toISOString().slice(0,19)+"Z"===row.review_due_at&&Date.parse(row.review_due_at)>Date.now())&&/^https:\/\//i.test(row.source_url)&&String(row.body||"").trim())}},
      async first(){if(sql.includes("pw_workspace_zones"))return params[0]==="w1"&&params[1]==="zone-a"&&params[2]==="cloudflare_access"&&params[3]==="user-a"?{workspace_id:"w1",zone_key:"zone-a",display_name:"Zone A",role:"owner"}:null;return null}
    }}}}
  };
}
const envBase= db=>({ALLOWED_ORIGINS:origin,ACCESS_ISSUER:issuer,ACCESS_AUD:audience,KNOWLEDGE_DB:db});

test("PortWay knowledge RAG rejects missing, malformed and non-object query bodies",async()=>{
  const env={ALLOWED_ORIGINS:origin,KNOWLEDGE_DB:{}};
  for(const body of ["","{","null","[]","{}",JSON.stringify({query:" "})]){
    const response=await worker.fetch(request(body,null),env,{});
    assert.equal(response.status,400);
  }
});

test("RAG search filters approved, RAG-enabled HTTPS records inside exact workspace and zone",async()=>withJwks(async()=>{
  const db=makeDb(),env=envBase(db);
  const cases=[
    ["P101",["P101"]],
    ["WTO",["P101","future"]],
    ["thuan loi thuong mai",["P101"]],
    ["Tổ chức Thương mại Thế giới",["P101"]]
  ];
  for(const [query,expectedIds] of cases){
    const response=await worker.fetch(request(JSON.stringify({workspace_id:"w1",zone_key:"zone-a",query})),env,{});
    assert.equal(response.status,200,query);
    const payload=await response.json();
    assert.equal(payload.count,expectedIds.length,query);
    assert.deepEqual(payload.records.map(record=>record.id).sort(),expectedIds,query);
  }
  assert.match(db.sql,/workspace_id = \? AND zone_key = \?/);
  assert.match(db.sql,/approval_status = 'approved'/);
  assert.match(db.sql,/rag_enabled = 1/);
  assert.match(db.sql,/review_due_at GLOB/);
  assert.match(db.sql,/strftime/);
  assert.ok(db.sql.includes("EXISTS (SELECT 1 FROM pw_knowledge_review_events"));
  assert.match(db.sql,/e.record_version = portway_knowledge.review_version/);
  assert.deepEqual(db.binds,["w1","zone-a"]);
}));

test("knowledge search fails closed without D1 or Access and rejects foreign origins",async()=>{
  const noDb=await worker.fetch(request(JSON.stringify({query:"ports",workspace_id:"w1",zone_key:"zone-a"})),{ALLOWED_ORIGINS:origin,ACCESS_ISSUER:issuer,ACCESS_AUD:audience},{});
  assert.equal(noDb.status,503);
  const noAccess=await worker.fetch(request(JSON.stringify({query:"ports",workspace_id:"w1",zone_key:"zone-a"}),null),{...envBase(makeDb())},{});
  assert.equal(noAccess.status,401);
  const foreign=new Request("https://worker.example/api/knowledge/search",{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://evil.example"},body:JSON.stringify({query:"ports",workspace_id:"w1",zone_key:"zone-a"})});
  assert.equal((await worker.fetch(foreign,{...envBase(makeDb())},{})).status,403);
});

test("research-assist uses verified workspace-zone RAG and preserves conservative evidence provenance",async()=>withJwks(async()=>{
  let messages;
  const records=[
    {...rows[0],review_due_at:"2099-12-31T23:59:59Z",claim:"Synthetic claim",summary:"Synthetic summary",evidence_status:"verified_primary",source_title:"Official notice",source_organization:"Regulator",published_at:"2026-01-01",effective_at:"2026-02-01",last_checked_at:"2026-03-01",reviewer:"reviewer-a",confidence_rationale:"Primary source",counter_evidence:"",unknowns:""},
    {id:"inference",review_due_at:"2099-12-31T23:59:59Z",title:"Inference record",geography:"Vietnam",claim:"Synthetic inference",summary:"Derived",body:"SYNTHETIC_INFERENCE_BODY",approval_status:"approved",rag_enabled:1,workspace_id:"w1",zone_key:"zone-a",evidence_status:"inference",source_title:"Analysis",source_organization:"Research desk",source_url:"https://source.example/analysis",last_checked_at:"2026-03-01",confidence_rationale:"Analytical interpretation",counter_evidence:"Alternative explanation",unknowns:"Not independently confirmed"},
    {id:"unknown",review_due_at:"2099-12-31T23:59:59Z",title:"Unknown record",geography:"Vietnam",claim:"Unverified claim",summary:"Unknown",body:"SYNTHETIC_UNKNOWN_BODY",approval_status:"approved",rag_enabled:1,workspace_id:"w1",zone_key:"zone-a",source_url:"https://source.example/unknown"}
  ];
  const db={
    prepare(sql){return{bind(...params){return{
      async all(){return{results:records.filter(row=>row.workspace_id===params[0]&&row.zone_key===params[1]&&row.approval_status==="approved"&&row.rag_enabled===1)}},
      async first(){return sql.includes("pw_workspace_zones")?{workspace_id:"w1",zone_key:"zone-a",display_name:"Zone A",role:"owner"}:null}
    }}}}
  };
  const env={...envBase(db),AI_MODEL:"test-model",AI:{run:async(_model,args)=>{messages=args.messages;return{response:"Kết quả tham khảo."}}}};
  const response=await worker.fetch(new Request("https://worker.example/api/research-assist",{
    method:"POST",headers:{Origin:origin,"Content-Type":"application/json","Cf-Access-Jwt-Assertion":assertion},
    body:JSON.stringify({question:"synthetic",workspace_id:"w1",zone_key:"zone-a"})
  }),env,{});
  assert.equal(response.status,200);
  assert.match(messages[0].content,/classification ĐÃ XÁC NHẬN/);
  assert.match(messages[0].content,/classification NHẬN ĐỊNH/);
  assert.match(messages[0].content,/classification CHƯA XÁC NHẬN/);
  assert.match(messages[0].content,/Counter-evidence: Alternative explanation/);
  const payload=await response.json();
  assert.equal(payload.knowledge_sources[0].classification,"ĐÃ XÁC NHẬN");
  assert.equal(payload.knowledge_sources[1].classification,"NHẬN ĐỊNH");
  assert.equal(payload.knowledge_sources[2].classification,"CHƯA XÁC NHẬN");
  assert.equal(payload.knowledge_sources[0].source_title,"Official notice");
  assert.equal(payload.knowledge_sources[0].last_checked_at,"2026-03-01");
}));

test("scoped PORTWAY chat fails closed instead of bypassing Worker RAG when the bridge is unconfigured", async () => {
  const route = await readFile(new URL("../frontend/app/api/chat/route.ts", import.meta.url), "utf8");
  assert.match(route, /const hasWorkspaceScope = Boolean\(parsed\.data\.workspace_id \|\| parsed\.data\.zone_key\)/);
  assert.match(route, /const workerChatOrigin = hasWorkspaceScope\s*\? \(process\.env\.PORTWAY_WORKER_CHAT_ORIGIN \|\| process\.env\.PORTWAY_API_ORIGIN\)/);
  assert.match(route, /if \(hasWorkspaceScope && !workerChatOrigin\)[\s\S]*?worker_rag_not_configured/);
  assert.match(route, /Cf-Access-Jwt-Assertion/);
  assert.match(route, /workspace_id: workspaceId, zone_key: zoneKey/);
});


test("PortWay status performs read-only staging dependency and migration checks", async () => {
  const queried = [];
  const env = {
    AI_MODEL: "test-model",
    AI: { run: async () => ({ response: "unused" }) },
    ACCESS_ISSUER: issuer,
    ACCESS_AUD: audience,
    KNOWLEDGE_ADMIN_TOKEN: "admin-token",
    KNOWLEDGE_ADMIN_ID: "ingester",
    KNOWLEDGE_REVIEWER_TOKEN: "reviewer-token",
    KNOWLEDGE_REVIEWER_ID: "reviewer",
    MCP_READ_TOKEN: "mcp-token",
    KNOWLEDGE_DB: {
      prepare(sql) {
        queried.push(sql);
        return { first: async () => ({ ok: 1 }) };
      }
    },
    MEMORY_KV: {
      get: async key => { assert.equal(key, "__portway_si_status_probe__"); return null; },
      put: async () => { throw new Error("status endpoint must never write KV"); }
    }
  };
  const response = await worker.fetch(new Request("https://worker.example/api/status"), env, {});
  assert.equal(response.status, 200);
  const status = await response.json();
  assert.equal(status.ready, true);
  assert.equal(status.ai_configured, true);
  assert.equal(status.access_configured, true);
  assert.equal(status.d1_core_schema_ready, true);
  assert.equal(status.d1_review_audit_schema_ready, true);
  assert.equal(status.d1_crm_rfq_schema_ready, true);
  assert.equal(status.memory_kv_readable, true);
  assert.equal(queried.length, 14);
  assert.ok(queried.some(sql => sql.includes("pw_workspace_zones")));
  assert.ok(queried.some(sql => sql.includes("portway_knowledge")));
  assert.ok(queried.some(sql => sql.includes("pw_knowledge_review_events")));
  assert.ok(queried.some(sql => sql.includes("pw_rfqs")));
  assert.ok(queried.some(sql => sql.includes("pw_quotes")));
  assert.ok(queried.some(sql => sql.includes("pw_organizations")));
  assert.ok(queried.some(sql => sql.includes("pw_lead_opportunities")));
  assert.ok(queried.some(sql => sql.includes("pw_audit_events")));
  assert.ok(queried.some(sql => sql.includes("pw_rfq_items")));
  assert.ok(queried.some(sql => sql.includes("pw_quote_items")));
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("PortWay status fails readiness closed when staging schemas or KV are unavailable", async () => {
  const env = {
    AI_MODEL: "test-model",
    AI: { run: async () => ({ response: "unused" }) },
    ACCESS_ISSUER: issuer,
    ACCESS_AUD: audience,
    KNOWLEDGE_DB: { prepare: () => ({ first: async () => { throw new Error("migration missing"); } }) },
    MEMORY_KV: { get: async () => { throw new Error("KV unavailable"); } }
  };
  const response = await worker.fetch(new Request("https://worker.example/api/status"), env, {});
  const status = await response.json();
  assert.equal(status.ready, false);
  assert.equal(status.d1_core_schema_ready, false);
  assert.equal(status.d1_review_audit_schema_ready, false);
  assert.equal(status.d1_crm_rfq_schema_ready, false);
  assert.equal(status.memory_kv_readable, false);
});


test("PortWay readiness fails when the RAG review audit table is missing", async () => {
  const env = {
    AI_MODEL: "test-model",
    AI: { run: async () => ({ response: "unused" }) },
    ACCESS_ISSUER: issuer,
    ACCESS_AUD: audience,
    KNOWLEDGE_DB: {
      prepare(sql) {
        return { first: async () => {
          if (sql.includes("pw_knowledge_review_events")) throw new Error("review audit migration missing");
          return { ok: 1 };
        } };
      }
    },
    MEMORY_KV: { get: async () => null }
  };
  const response = await worker.fetch(new Request("https://worker.example/api/status"), env, {});
  const status = await response.json();
  assert.equal(status.d1_core_schema_ready, true);
  assert.equal(status.d1_review_audit_schema_ready, false);
  assert.equal(status.d1_crm_rfq_schema_ready, true);
  assert.equal(status.ready, false);
});
