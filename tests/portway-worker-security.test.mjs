import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "../worker.js";

const origin="https://portwaysix5564.pinet.com";
const issuer="https://portway-test.cloudflareaccess.com";
const audience="portway-test-aud";
const pair=await webcrypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
const jwk=await webcrypto.subtle.exportKey("jwk",pair.publicKey);
Object.assign(jwk,{kid:"portway-test-key",alg:"RS256",use:"sig"});
const b64=value=>Buffer.from(typeof value==="string"?value:JSON.stringify(value)).toString("base64url");
async function accessToken(subject="user-a"){
  const now=Math.floor(Date.now()/1000);
  const h=b64({alg:"RS256",typ:"JWT",kid:jwk.kid});
  const p=b64({iss:issuer,aud:audience,sub:subject,exp:now+300,nbf:now-5,email:subject+"@example.com",email_verified:true});
  const input=h+"."+p;
  const signature=await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5",pair.privateKey,new TextEncoder().encode(input));
  return input+"."+Buffer.from(signature).toString("base64url");
}
function d1(db){
  return {
    prepare(sql){return{
      async first(){return db.prepare(sql).get()||null},
      async all(){return{results:db.prepare(sql).all()}},
      async run(){const result=db.prepare(sql).run();return{meta:{changes:Number(result.changes||0)}}},
      bind(...params){return{
        sql,params,
        async run(){const result=db.prepare(sql).run(...params);return{meta:{changes:Number(result.changes||0)}}},
        async first(){return db.prepare(sql).get(...params)||null},
        async all(){return{results:db.prepare(sql).all(...params)}}
      }}
    }},
    async batch(items){
      db.exec("BEGIN");
      try{
        const results=items.map(item=>db.prepare(item.sql).run(...item.params));
        db.exec("COMMIT");
        return results.map(result=>({success:true,meta:{changes:Number(result.changes||0)}}));
      }catch(error){db.exec("ROLLBACK");throw error;}
    }
  };
}
const migrations=["0001_knowledge.sql","0002_commercial_workspace.sql","0003_trade_evidence.sql","0004_workspace_zone_guardrails.sql","0005_knowledge_review_cas.sql","0006_workspace_zone_reviewers.sql","0007_workspace_crm_rfq.sql"];
function setupDb(){
  const db=new DatabaseSync(":memory:");
  for(const file of migrations)db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
  db.prepare("INSERT INTO pw_workspaces(id,display_name,owner_subject) VALUES('w1','Workspace One','user-a')").run();
  db.prepare("INSERT INTO pw_workspace_members(workspace_id,member_subject,identity_provider,role,status) VALUES('w1','user-a','cloudflare_access','owner','active')").run();
  db.prepare("INSERT INTO pw_workspace_zones(workspace_id,zone_key,display_name) VALUES('w1','zone-a','Zone A'),('w1','zone-b','Zone B')").run();
  db.prepare("INSERT INTO pw_workspace_zone_members(workspace_id,zone_key,member_subject,identity_provider,role,status) VALUES('w1','zone-a','user-a','cloudflare_access','owner','active')").run();
  db.prepare("INSERT INTO pw_workspace_members(workspace_id,member_subject,identity_provider,role,status) VALUES('w1','reviewer-B','cloudflare_access','analyst','active')").run();
  db.prepare("INSERT INTO pw_workspace_zone_reviewers(workspace_id,zone_key,identity_provider,member_subject,role,status,granted_by) VALUES('w1','zone-a','cloudflare_access','reviewer-B','reviewer','active','user-a')").run();
  return {db,adapter:d1(db)};
}
const makeEnv=adapter=>({
  ALLOWED_ORIGINS:origin,ACCESS_ISSUER:issuer,ACCESS_AUD:audience,KNOWLEDGE_DB:adapter,
  PI_APP_NETWORK:"testnet",PI_APP_ID:"portway-testnet-app",PI_APP_ORIGIN:origin,
  KNOWLEDGE_ADMIN_TOKEN:"admin-secret-not-for-client",KNOWLEDGE_ADMIN_ID:"ingester-A",
  MCP_READ_TOKEN:"mcp-read-token", MEMORY_KV:{get:async()=>null},
  AI_MODEL:"test-model",AI:{run:async()=>({response:"Neutral research response.",usage:{prompt_tokens:1,completion_tokens:2,total_tokens:3}})}
});
const request=(path,token,method="GET",body=null,extra={})=>new Request(origin+path,{
  method,headers:{Origin:origin,...(token?{"Cf-Access-Jwt-Assertion":token}:{}),...(body!==null?{"Content-Type":"application/json"}:{}),...extra},
  body:body===null?undefined:JSON.stringify(body)
});

test("Storage diagnostics counts only currently audited RAG-eligible records", async () => {
  let capturedSql = "";
  const env = {
    ALLOWED_ORIGINS: origin,
    MCP_READ_TOKEN: "mcp-read-token",
    KNOWLEDGE_DB: {
      prepare(sql) {
        capturedSql = sql;
        return { first: async () => ({ total: 3 }) };
      }
    },
    MEMORY_KV: { get: async () => null }
  };
  const response = await worker.fetch(request("/api/diagnostics/storage", null, "GET", null, {
    Authorization: "Bearer mcp-read-token"
  }), env, {});
  assert.equal(response.status, 200);
  assert.equal((await response.json()).rag_eligible, 3);
  assert.match(capturedSql, /rag_enabled = 1/);
  assert.match(capturedSql, /review_due_at GLOB/);
  assert.match(capturedSql, /julianday\(review_due_at\) > julianday\('now'\)/);
  assert.match(capturedSql, /EXISTS \(SELECT 1 FROM portway_knowledge_review_events/);
  assert.match(capturedSql, /e\.record_version = portway_knowledge\.review_version/);
});

test("Worker enforces Pi network/origin, workspace-zone RAG, advice boundary and review lifecycle",async()=>{
  const {db,adapter}=setupDb();
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async url=>{
    if(String(url)===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[jwk]});
    if(String(url)==="https://api.minepi.com/v2/me")return Response.json({uid:"pi-user-1",username:"portway-user"});
    throw new Error("Unexpected upstream URL: "+url);
  };
  try{
    const env=makeEnv(adapter);
    const token=await accessToken();
    const reviewerToken=await accessToken("reviewer-B");

    const config=await worker.fetch(request("/api/pi/config"),env,{});
    assert.equal(config.status,200);
    assert.deepEqual(await config.json(),{network:"testnet",sandbox:true});
    const missingPiConfig=await worker.fetch(request("/api/pi/config"),{...env,PI_APP_NETWORK:undefined},{});
    assert.equal(missingPiConfig.status,503);

    const wrongOrigin=await worker.fetch(new Request("https://portway-other.pinet.com/api/pi/config",{headers:{Origin:"https://portway-other.pinet.com"}}),env,{});
    assert.equal(wrongOrigin.status,403);

    const verified=await worker.fetch(request("/api/pi/verify",null,"POST",null,{Authorization:"Bearer "+"x".repeat(32)}),env,{});
    assert.equal(verified.status,200);
    assert.equal((await verified.json()).network,"testnet");

    const zones=await worker.fetch(request("/api/workspace/zones?workspace_id=w1",token),env,{});
    assert.equal(zones.status,200);
    assert.deepEqual((await zones.json()).zones.map(zone=>zone.zone_key),["zone-a"]);

    const createZone=await worker.fetch(request("/api/workspace/zones",token,"POST",{workspace_id:"w1",zone_key:"zone-c",display_name:"Zone C"}),env,{});
    assert.equal(createZone.status,201);
    const createdZone=await createZone.json();
    assert.equal(createdZone.zone_key,"zone-c");
    const zoneList=await worker.fetch(request("/api/workspace/zones?workspace_id=w1",token),env,{});
    assert.deepEqual((await zoneList.json()).zones.map(zone=>zone.zone_key),["zone-a","zone-c"]);
    const duplicateZone=await worker.fetch(request("/api/workspace/zones",token,"POST",{workspace_id:"w1",zone_key:"zone-c",display_name:"Duplicate"}),env,{});
    assert.equal(duplicateZone.status,409);
    const nonMember=await worker.fetch(request("/api/workspace/zones",await accessToken("user-b"),"POST",{workspace_id:"w1",zone_key:"zone-d",display_name:"Unauthorized"}),env,{});
    assert.equal(nonMember.status,403);

    const blocked=await worker.fetch(request("/api/research-assist",token,"POST",{
      workspace_id:"w1",zone_key:"zone-a",question:"Tôi có nên đầu tư vào RWA này?",evidence:[]
    }),env,{});
    assert.equal(blocked.status,403);
    assert.equal((await blocked.json()).policy,"rwa_advice");

    const neutral=await worker.fetch(request("/api/research-assist",token,"POST",{
      workspace_id:"w1",zone_key:"zone-a",question:"Tổng quan dữ liệu logistics Cái Mép và nguồn công khai cần kiểm tra",evidence:[]
    }),env,{});
    assert.equal(neutral.status,200);
    assert.equal((await neutral.json()).answer,"Neutral research response.");

    const directApproval=await worker.fetch(request("/api/admin/knowledge/upsert",null,"POST",{
      record:{id:"k1",workspace_id:"w1",zone_key:"zone-a",title:"Cai Mep record",body:"Evidence about logistics Cai Mep",source_url:"https://example.com/source",approval_status:"approved"}
    },{Authorization:"Bearer admin-secret-not-for-client"}),env,{});
    assert.equal(directApproval.status,403);

    const submitted=await worker.fetch(request("/api/admin/knowledge/upsert",null,"POST",{
      record:{id:"k1",workspace_id:"w1",zone_key:"zone-a",title:"Cai Mep record",body:"Evidence about logistics Cai Mep",source_url:"https://example.com/source",approval_status:"needs_review",review_due_at:"2099-12-31T23:59:59Z"}
    },{Authorization:"Bearer admin-secret-not-for-client"}),env,{});
    assert.equal(submitted.status,200);
    const stored=db.prepare("SELECT approval_status,rag_enabled,created_by FROM portway_knowledge WHERE id='k1'").get();
    assert.deepEqual({...stored},{approval_status:"needs_review",rag_enabled:0,created_by:"ingester-A"});

    // Reviewer-B is assigned only to w1/zone-a. Cross-zone and cross-workspace requests must fail closed.
    db.prepare("INSERT INTO pw_workspaces(id,display_name,owner_subject) VALUES('w2','Workspace Two','owner-w2')").run();
    db.prepare("INSERT INTO pw_workspace_zones(workspace_id,zone_key,display_name) VALUES('w2','zone-a','Zone A')").run();
    db.prepare("INSERT INTO portway_knowledge(id,title,body,workspace_id,zone_key,created_by,approval_status) VALUES('k-zone-b','Zone B record','Evidence','w1','zone-b','ingester-A','needs_review')").run();
    db.prepare("INSERT INTO portway_knowledge(id,title,body,workspace_id,zone_key,created_by,approval_status) VALUES('k-workspace-b','Workspace B record','Evidence','w2','zone-a','ingester-A','needs_review')").run();

    const crossZoneReview=await worker.fetch(request("/api/admin/knowledge/review",reviewerToken,"POST",{
      id:"k-zone-b",workspace_id:"w1",zone_key:"zone-b",action:"approve",rag_enabled:true,reason:"Cross-zone attempt",expected_version:1,transition_id:"cross-zone-denied"
    }),env,{});
    assert.equal(crossZoneReview.status,403);
    const crossWorkspaceReview=await worker.fetch(request("/api/admin/knowledge/review",reviewerToken,"POST",{
      id:"k-workspace-b",workspace_id:"w2",zone_key:"zone-a",action:"approve",rag_enabled:true,reason:"Cross-workspace attempt",expected_version:1,transition_id:"cross-workspace-denied"
    }),env,{});
    assert.equal(crossWorkspaceReview.status,403);
    const ownerWithoutReviewerGrant=await worker.fetch(request("/api/admin/knowledge/review",token,"POST",{
      id:"k1",workspace_id:"w1",zone_key:"zone-a",action:"approve",rag_enabled:true,reason:"Owner without reviewer grant",expected_version:1,transition_id:"owner-not-reviewer"
    }),env,{});
    assert.equal(ownerWithoutReviewerGrant.status,403);
    const legacyGlobalToken=await worker.fetch(request("/api/admin/knowledge/review",null,"POST",{
      id:"k1",workspace_id:"w1",zone_key:"zone-a",action:"approve",rag_enabled:true,reason:"Legacy token denied",expected_version:1,transition_id:"legacy-token-denied"
    },{Authorization:"Bearer legacy-reviewer-token"}),env,{});
    assert.equal(legacyGlobalToken.status,401);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM portway_knowledge_review_events WHERE knowledge_id IN ('k1','k-zone-b','k-workspace-b')").get().n,0);

    const missingReviewVersion=await worker.fetch(request("/api/admin/knowledge/review",reviewerToken,"POST",{
      id:"k1",workspace_id:"w1",zone_key:"zone-a",action:"approve",rag_enabled:true,reason:"Missing version",transition_id:"missing-version"
    }),env,{});
    assert.equal(missingReviewVersion.status,400);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM portway_knowledge_review_events WHERE knowledge_id='k1'").get().n,0);

    const approved=await worker.fetch(request("/api/admin/knowledge/review",reviewerToken,"POST",{
      id:"k1",workspace_id:"w1",zone_key:"zone-a",action:"approve",rag_enabled:true,reason:"Checked source",expected_version:1,transition_id:"pw-k1-v1"
    }),env,{});
    assert.equal(approved.status,200);
    assert.equal((await approved.json()).rag_enabled,true);
    const beforeResubmit=db.prepare("SELECT reviewed_by,reviewed_at FROM portway_knowledge WHERE id='k1'").get();
    const resubmitted=await worker.fetch(request("/api/admin/knowledge/upsert",null,"POST",{
      record:{id:"k1",workspace_id:"w1",zone_key:"zone-a",title:"Cai Mep updated record",body:"Updated evidence about logistics Cai Mep",source_url:"https://example.com/source",approval_status:"needs_review",review_due_at:"2099-12-31T23:59:59Z"}
    },{Authorization:"Bearer admin-secret-not-for-client"}),env,{});
    assert.equal(resubmitted.status,200);
    const afterResubmit=db.prepare("SELECT approval_status,rag_enabled,reviewed_by,reviewed_at FROM portway_knowledge WHERE id='k1'").get();
    assert.equal(afterResubmit.approval_status,"needs_review");
    assert.equal(afterResubmit.rag_enabled,0);
    assert.equal(afterResubmit.reviewed_by,beforeResubmit.reviewed_by);
    assert.equal(afterResubmit.reviewed_at,beforeResubmit.reviewed_at);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM portway_knowledge_review_events WHERE knowledge_id='k1'").get().n,1);
    const reapproved=await worker.fetch(request("/api/admin/knowledge/review",reviewerToken,"POST",{
      id:"k1",workspace_id:"w1",zone_key:"zone-a",action:"approve",rag_enabled:true,reason:"Rechecked updated source",expected_version:3,transition_id:"pw-k1-v2"
    }),env,{});
    assert.equal(reapproved.status,200);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM portway_knowledge_review_events WHERE knowledge_id='k1'").get().n,2);
    const auditRows=db.prepare("SELECT from_status,to_status,record_version,review_version,reviewer_id,workspace_id,zone_key,action,transition_id FROM portway_knowledge_review_events WHERE knowledge_id='k1' ORDER BY record_version").all();
    assert.deepEqual(auditRows.map(row=>({from_status:row.from_status,to_status:row.to_status,record_version:row.record_version,review_version:row.review_version,reviewer_id:row.reviewer_id,workspace_id:row.workspace_id,zone_key:row.zone_key,action:row.action,transition_id:row.transition_id})),[
      {from_status:"needs_review",to_status:"approved",record_version:2,review_version:2,reviewer_id:"reviewer-B",workspace_id:"w1",zone_key:"zone-a",action:"approved",transition_id:"pw-k1-v1"},
      {from_status:"needs_review",to_status:"approved",record_version:4,review_version:4,reviewer_id:"reviewer-B",workspace_id:"w1",zone_key:"zone-a",action:"approved",transition_id:"pw-k1-v2"}
    ]);

    const searchA=await worker.fetch(request("/api/knowledge/search",token,"POST",{
      workspace_id:"w1",zone_key:"zone-a",query:"Cai Mep"
    }),env,{});
    assert.equal(searchA.status,200);
    assert.equal((await searchA.json()).count,1);

    const mcp=await worker.fetch(request("/api/mcp?workspace_id=w1&zone_key=zone-a",token,"POST",{
      jsonrpc:"2.0",id:7,method:"tools/call",params:{name:"search_knowledge",arguments:{query:"Cai Mep"}}
    },{Authorization:"Bearer mcp-read-token"}),env,{});
    assert.equal(mcp.status,200);
    const mcpPayload=await mcp.json();
    assert.match(mcpPayload.result.content[0].text,/Cai Mep updated record/);
    const mcpForeignZone=await worker.fetch(request("/api/mcp?workspace_id=w1&zone_key=zone-b",token,"POST",{
      jsonrpc:"2.0",id:8,method:"tools/call",params:{name:"search_knowledge",arguments:{query:"Cai Mep"}}
    },{Authorization:"Bearer mcp-read-token"}),env,{});
    assert.equal(mcpForeignZone.status,404);

    const searchB=await worker.fetch(request("/api/knowledge/search",token,"POST",{
      workspace_id:"w1",zone_key:"zone-b",query:"Cai Mep"
    }),env,{});
    assert.equal(searchB.status,404);

    const mainEnv={...env,PI_APP_NETWORK:"mainnet",PI_APP_ID:"portway-mainnet-app",PI_APP_ORIGIN:origin};
    const mainConfig=await worker.fetch(request("/api/pi/config"),mainEnv,{});
    assert.deepEqual(await mainConfig.json(),{network:"mainnet",sandbox:false});

    const memoryData=new Map();
    const memoryEnv={...env,MEMORY_KV:{
      async get(key,format){const value=memoryData.get(key);return format==="json"&&value?JSON.parse(value):value??null;},
      async put(key,value,options){assert.equal(options.expirationTtl,2592000);memoryData.set(key,value);},
      async delete(key){memoryData.delete(key);}
    }};
    const saved=await worker.fetch(request("/api/memory",token,"POST",{
      action:"save",consent:true,workspace_id:"w1",zone_key:"zone-a",preferences:{language:"vi"}
    },{Authorization:"Bearer "+"x".repeat(32)}),memoryEnv,{});
    assert.equal(saved.status,200);
    assert.ok(memoryData.has("portway:preferences:v3:w1:zone-a:user-a"));
    const readOtherZone=await worker.fetch(request("/api/memory",token,"POST",{
      action:"read",consent:true,workspace_id:"w1",zone_key:"zone-b"
    },{Authorization:"Bearer "+"x".repeat(32)}),memoryEnv,{});
    assert.equal(readOtherZone.status,404);
    const readOwnZone=await worker.fetch(request("/api/memory",token,"POST",{
      action:"read",consent:true,workspace_id:"w1",zone_key:"zone-a"
    },{Authorization:"Bearer "+"x".repeat(32)}),memoryEnv,{});
    assert.deepEqual((await readOwnZone.json()).preferences,{language:"vi"});
  }finally{
    globalThis.fetch=originalFetch;
    db.close();
  }
});

test("PORTWAY readiness verifies every workspace, review, CRM/RFQ table and required admin/MCP configuration", async () => {
  const {db,adapter}=setupDb();
  try {
    const env=makeEnv(adapter);
    const response=await worker.fetch(request("/api/status",null),env,{});
    assert.equal(response.status,200);
    const status=await response.json();
    assert.equal(status.ready,true);
    assert.equal(status.checks.d1_core_schema,true);
    assert.equal(status.checks.d1_review_audit_schema,true);
    assert.equal(status.checks.d1_crm_rfq_schema,true);
    assert.equal(status.checks.knowledge_ingest_configured,true);
    assert.equal(status.checks.knowledge_review_configured,true);
    assert.equal(status.checks.mcp_read_configured,true);
    assert.equal(status.checks.memory_kv_read,true);
  } finally { db.close(); }
});

test("PORTWAY readiness fails closed when a CRM table or reviewer grant schema is missing", async () => {
  const {db,adapter}=setupDb();
  try {
    const brokenDb={prepare(sql){if(sql.includes("pw_lead_opportunities"))throw new Error("missing CRM table");return adapter.prepare(sql);}};
    const env=makeEnv(brokenDb);
    const response=await worker.fetch(request("/api/status",null),env,{});
    const status=await response.json();
    assert.equal(status.ready,false);
    assert.equal(status.d1_crm_rfq_schema_ready,false);
    assert.equal(status.checks.d1_core_schema,true);
    const noReviewerGrantDb={prepare(sql){if(sql.includes("pw_workspace_zone_reviewers"))throw new Error("missing reviewer grant table");return adapter.prepare(sql);}};
    const noReviewer=await worker.fetch(request("/api/status",null),{...env,KNOWLEDGE_DB:noReviewerGrantDb},{});
    const missing=await noReviewer.json();
    assert.equal(missing.ready,false);
    assert.equal(missing.d1_core_schema_ready,false);
  } finally { db.close(); }
});

test("Worker rejects oversized JSON bodies before AI inference or knowledge lookup", async () => {
  const {db,adapter}=setupDb();
  try {
    const token=await accessToken();
    let aiCalls=0;
    const env={...makeEnv(adapter),AI:{run:async()=>{aiCalls+=1;return{response:"unexpected"};}}};
    const largeQuestion=JSON.stringify({workspace_id:"w1",zone_key:"zone-a",question:"x".repeat(50*1024)});
    const aiRequest=new Request(origin+"/api/research-assist",{
      method:"POST",
      headers:{Origin:origin,"Content-Type":"application/json","Cf-Access-Jwt-Assertion":token},
      body:largeQuestion
    });
    const aiResponse=await worker.fetch(aiRequest,env,{});
    assert.equal(aiResponse.status,413);
    assert.equal(aiCalls,0);

    const largeQuery=JSON.stringify({workspace_id:"w1",zone_key:"zone-a",query:"x".repeat(50*1024)});
    const ragRequest=new Request(origin+"/api/knowledge/search",{
      method:"POST",
      headers:{Origin:origin,"Content-Type":"application/json","Cf-Access-Jwt-Assertion":token},
      body:largeQuery
    });
    const ragResponse=await worker.fetch(ragRequest,env,{});
    assert.equal(ragResponse.status,413);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM portway_knowledge").get().n,0);
  } finally { db.close(); }
});

test("Worker Memory rejects bodies above 2 KiB before Workspace lookup or KV access", async () => {
  const {db,adapter}=setupDb();
  const originalFetch=globalThis.fetch;
  let kvReads=0;
  let kvWrites=0;
  globalThis.fetch=async url=>{
    if(String(url)===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[jwk]});
    throw new Error("Unexpected upstream URL: "+url);
  };
  try {
    const token=await accessToken();
    const env={...makeEnv(adapter),MEMORY_KV:{
      get:async()=>{kvReads+=1;return null;},
      put:async()=>{kvWrites+=1;},
      delete:async()=>{}
    }};
    const body=JSON.stringify({action:"save",consent:true,workspace_id:"w1",zone_key:"zone-a",preferences:{language:"x".repeat(3000)}});
    const req=new Request(origin+"/api/memory",{
      method:"POST",
      headers:{Origin:origin,"Content-Type":"application/json","Cf-Access-Jwt-Assertion":token},
      body
    });
    const response=await worker.fetch(req,env,{});
    assert.equal(response.status,413);
    assert.equal(kvReads,0);
    assert.equal(kvWrites,0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_workspace_zone_members WHERE workspace_id='w1' AND zone_key='zone-a'").get().n,1);
  } finally {
    globalThis.fetch=originalFetch;
    db.close();
  }
});

test("AI and RAG endpoints reject requests without Cloudflare Access identity", async () => {
  const {db,adapter}=setupDb();
  try {
    let aiCalls=0;
    const env={...makeEnv(adapter),AI:{run:async()=>{aiCalls+=1;return{response:"unexpected"};}}};
    const aiResponse=await worker.fetch(request("/api/research-assist",null,"POST",{
      workspace_id:"w1",zone_key:"zone-a",question:"Tổng quan logistics Cái Mép"
    }),env,{});
    assert.equal(aiResponse.status,401);
    assert.equal(aiCalls,0);
    const ragResponse=await worker.fetch(request("/api/knowledge/search",null,"POST",{
      workspace_id:"w1",zone_key:"zone-a",query:"Cai Mep"
    }),env,{});
    assert.equal(ragResponse.status,401);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM portway_knowledge").get().n,0);
  } finally { db.close(); }
});
