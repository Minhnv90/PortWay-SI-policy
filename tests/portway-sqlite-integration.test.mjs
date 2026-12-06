import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolve } from "node:path";
import { normalizeZoneKey, resolveWorkspaceZone, piEnvironment, classifyAdviceRequest } from "../modules/portway-guardrails.mjs";
import { handleTradeEvidence } from "../modules/trade-evidence.mjs";
import { transitionKnowledgeReview as transitionKnowledgeReviewRaw } from "../modules/knowledge-review.mjs";
let reviewTestCounter=0;
const transitionKnowledgeReview=(env,input)=>transitionKnowledgeReviewRaw(env,{expected_version:1,transition_id:"test_transition_"+(++reviewTestCounter),...input});

const root = new URL("../", import.meta.url);
function seedKnowledgeZone(db, workspaceId="w1", zoneKey="zone-a") {
  db.prepare("INSERT INTO pw_workspaces(id,display_name,owner_subject) VALUES(?,?,?)").run(workspaceId,"Workspace", "owner");
  db.prepare("INSERT INTO pw_workspace_zones(workspace_id,zone_key,display_name) VALUES(?,?,?)").run(workspaceId,zoneKey,"Zone");
}
const migrationPaths = ["0001_knowledge.sql","0002_commercial_workspace.sql","0003_trade_evidence.sql","0004_workspace_zone_guardrails.sql","0005_ipdr_review_cas.sql"];

test("all PORTWAY migrations execute in order on real SQLite and preserve legacy RAG-off defaults", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file, import.meta.url), "utf8"));
    const legacy = db.prepare("SELECT workspace_id, zone_key, approval_status, rag_enabled FROM portway_knowledge").all();
    assert.deepEqual(legacy, []);
    const columns = db.prepare("PRAGMA table_info(portway_knowledge)").all().map(row=>row.name);
    for (const column of ["workspace_id","zone_key","rag_enabled","approved_by","approved_at","reviewed_by","reviewed_at","version","last_transition_id"]) assert.ok(columns.includes(column));
    const eventColumns = db.prepare("PRAGMA table_info(pw_knowledge_review_events)").all().map(row=>row.name);
    assert.ok(eventColumns.includes("transition_id"));
    assert.ok(eventColumns.includes("record_version"));
    assert.ok(eventColumns.includes("rag_enabled"));
    const zoneTables = ["pw_organizations","pw_lead_opportunities","pw_partner_reviews","pw_route_studies","pw_route_options","pw_shipment_batches","pw_shipment_metrics","pw_trade_cases","pw_trade_evidence","pw_trade_audit_events"];
    for (const table of zoneTables) assert.ok(db.prepare("PRAGMA table_info("+table+")").all().some(row=>row.name==="zone_key"));
  } finally { db.close(); }
});

test("legacy knowledge cannot enter a workspace RAG scope without explicit reassignment and approval", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file, import.meta.url), "utf8"));
    db.prepare("INSERT INTO portway_knowledge(id,title,body) VALUES(?,?,?)").run("legacy-1","Legacy","Not scoped");
    const rows = db.prepare("SELECT id FROM portway_knowledge WHERE workspace_id=? AND zone_key=? AND approval_status='approved' AND rag_enabled=1").all("workspace-a","zone-a");
    assert.equal(rows.length,0);
  } finally { db.close(); }
});

test("SQLite zone membership rejects cross-zone access even within the same workspace", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file, import.meta.url), "utf8"));
    db.prepare("INSERT INTO pw_workspaces(id,display_name,owner_subject) VALUES('w1','Workspace','owner')").run();
    db.prepare("INSERT INTO pw_workspace_members(workspace_id,member_subject,identity_provider,role,status) VALUES('w1','user-a','cloudflare_access','owner','active')").run();
    db.prepare("INSERT INTO pw_workspace_zones(workspace_id,zone_key,display_name) VALUES('w1','zone-a','Zone A'),('w1','zone-b','Zone B')").run();
    db.prepare("INSERT INTO pw_workspace_zone_members(workspace_id,zone_key,member_subject,identity_provider,role,status) VALUES('w1','zone-a','user-a','cloudflare_access','owner','active')").run();
    const adapter={prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args)||null}}}}};
    const principal={provider:"cloudflare_access",subject:"user-a"};
    assert.ok(await resolveWorkspaceZone({KNOWLEDGE_DB:adapter},principal,"w1","zone-a"));
    assert.equal(await resolveWorkspaceZone({KNOWLEDGE_DB:adapter},principal,"w1","zone-b"),null);
    db.prepare("UPDATE pw_workspace_members SET status='revoked' WHERE workspace_id='w1' AND member_subject='user-a'").run();
    assert.equal(await resolveWorkspaceZone({KNOWLEDGE_DB:adapter},principal,"w1","zone-a"),null);
  } finally { db.close(); }
});

test("zone keys trim outer whitespace, preserve case, and reject invalid or overlong values", () => {
  assert.equal(normalizeZoneKey("  Zone_A-1  "),"Zone_A-1");
  assert.equal(normalizeZoneKey("zone-a"),"zone-a");
  assert.equal(normalizeZoneKey("ZONE-A"),"ZONE-A");
  assert.equal(normalizeZoneKey("x".repeat(64)),"x".repeat(64));
  for (const value of ["", " ../zone", "a/b", "Zone A", "x".repeat(65), null, 1]) {
    assert.equal(normalizeZoneKey(value), null);
  }
});

test("Pi Testnet and Mainnet configuration is server-selected and origin-bound", () => {
  assert.equal(piEnvironment({PI_APP_NETWORK:"testnet",PI_APP_ID:"test-app",PI_APP_ORIGIN:"https://test.example"},"https://test.example").sandbox,true);
  assert.equal(piEnvironment({PI_APP_NETWORK:"mainnet",PI_APP_ID:"main-app",PI_APP_ORIGIN:"https://main.example"},"https://main.example").sandbox,false);
  assert.equal(piEnvironment({PI_APP_NETWORK:"testnet",PI_APP_ID:"test-app",PI_APP_ORIGIN:"https://test.example"},"https://main.example").kind,"origin_mismatch");
  assert.equal(piEnvironment({PI_APP_NETWORK:"testnet",PI_APP_ORIGIN:"https://test.example"},"https://test.example").kind,"misconfigured");
  assert.equal(piEnvironment({PI_APP_NETWORK:"testnet",PI_APP_ID:"test-app",PI_APP_ORIGIN:"https://test.example"},"https://test.example").network,"testnet");
});

test("investment, legal and RWA advice prompts are blocked while neutral research remains available", () => {
  assert.equal(classifyAdviceRequest("Tôi có nên mua token này để đầu tư không?").blocked,true);
  assert.equal(classifyAdviceRequest("Hãy tư vấn pháp lý cho hợp đồng này").category,"legal_advice");
  assert.equal(classifyAdviceRequest("Can you advise me on this contract?").category,"legal_advice");
  assert.equal(classifyAdviceRequest("What token should I buy?").category,"investment_advice");
  assert.equal(classifyAdviceRequest("What RWA should I buy?").category,"rwa_advice");
  assert.equal(classifyAdviceRequest("Tôi có nên đầu tư vào RWA này?").category,"rwa_advice");
  assert.equal(classifyAdviceRequest("Giải thích khái niệm RWA và các nguồn quy định công khai").blocked,false);
  assert.equal(classifyAdviceRequest("Tổng quan thị trường đầu tư logistics Việt Nam, nêu nguồn và rủi ro dữ liệu").blocked,false);
});

function sqliteD1(db) {
  return {
    prepare(sql) {
      return {
        sql, params: [],
        bind(...params) {
          return {
            sql, params,
            async run() { return { meta: db.prepare(sql).run(...params) }; },
            async first() { return db.prepare(sql).get(...params) ?? null; },
            async all() { return { results: db.prepare(sql).all(...params) }; }
          };
        }
      };
    },
    async batch(items) {
      db.exec("BEGIN");
      try {
        const results = items.map(item => db.prepare(item.sql).run(...item.params));
        db.exec("COMMIT");
        return results.map(result => ({ success: true, meta: { changes: Number(result.changes || 0) } }));
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  };
}

test("trade evidence Worker SQL executes on SQLite and cannot cross zones", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file, import.meta.url), "utf8"));
    db.prepare("INSERT INTO pw_workspaces(id,display_name,owner_subject) VALUES('w-trade','Trade workspace','owner-a')").run();
    db.prepare("INSERT INTO pw_workspace_members(workspace_id,member_subject,identity_provider,role,status) VALUES('w-trade','user-a','cloudflare_access','owner','active')").run();
    db.prepare("INSERT INTO pw_workspace_zones(workspace_id,zone_key,display_name) VALUES('w-trade','zone-a','Zone A'),('w-trade','zone-b','Zone B')").run();
    db.prepare("INSERT INTO pw_workspace_zone_members(workspace_id,zone_key,member_subject,identity_provider,role,status) VALUES('w-trade','zone-a','user-a','cloudflare_access','owner','active')").run();
    const adapter = sqliteD1(db);
    const env = { KNOWLEDGE_DB: adapter };
    const deps = { verifyAccess: async()=>({kind:"verified",principal:{provider:"cloudflare_access",subject:"user-a"}}) };
    const create = new Request("https://worker.example/api/trade/cases", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        workspace_id:"w-trade", zone_key:"zone-a", case_type:"shipment", case_reference:"SHIP-001",
        evidence_items:[{evidence_type:"bill_of_lading",source_url:"https://example.com/bl"}]
      })
    });
    const created = await handleTradeEvidence(create,env,{},deps);
    assert.equal(created.status,201);
    const createdBody=await created.json();
    assert.equal(createdBody.evidence_count,1);
    const allowed = await handleTradeEvidence(new Request("https://worker.example/api/trade/cases?workspace_id=w-trade&zone_key=zone-a"),env,{},deps);
    assert.equal(allowed.status,200);
    assert.equal((await allowed.json()).cases.length,1);
    const denied = await handleTradeEvidence(new Request("https://worker.example/api/trade/cases?workspace_id=w-trade&zone_key=zone-b"),env,{},deps);
    assert.equal(denied.status,404);
    const evidence = db.prepare("SELECT workspace_id,zone_key,case_id FROM pw_trade_evidence").get();
    assert.deepEqual({...evidence},{workspace_id:"w-trade",zone_key:"zone-a",case_id:createdBody.case.id});
    const evidenceId=db.prepare("SELECT id FROM pw_trade_evidence").get().id;
    assert.throws(()=>db.prepare("UPDATE pw_trade_evidence SET zone_key='zone-b' WHERE id=?").run(evidenceId),/workspace\/zone mismatch/);
    assert.throws(()=>db.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url) VALUES('bad-zone','w-trade','zone-unknown','Bad','Body','https://example.com')").run(),/unknown workspace zone/);
    const audit = db.prepare("SELECT workspace_id,zone_key,COUNT(*) AS n FROM pw_trade_audit_events GROUP BY workspace_id,zone_key").get();
    assert.deepEqual({...audit},{workspace_id:"w-trade",zone_key:"zone-a",n:2});
    assert.throws(()=>db.prepare("INSERT INTO pw_trade_audit_events(id,workspace_id,zone_key,actor_subject,action,object_type,object_id) VALUES('bad-audit','w-trade','zone-unknown','user-a','test','trade_case','x')").run(),/unknown workspace zone/);
    assert.throws(()=>db.prepare("UPDATE pw_trade_audit_events SET metadata_json='tampered'").run(),/trade audit is append-only/);
    assert.throws(()=>db.prepare("DELETE FROM pw_trade_audit_events").run(),/trade audit is append-only/);
  } finally { db.close(); }
});



test("knowledge review rejects missing or stale version and missing transition identity", async () => {
  const db=new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file, import.meta.url), "utf8"));
    seedKnowledgeZone(db);
    const adapter=sqliteD1(db);
    db.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,approval_status,created_by) VALUES(?,?,?,?,?,?,?,?)")
      .run("strict","w1","zone-a","Strict","Body","https://example.com","needs_review","author");
    const missing=await transitionKnowledgeReviewRaw({KNOWLEDGE_DB:adapter},{id:"strict",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer",action:"approve",rag_enabled:true,reason:"checked"});
    assert.equal(missing.kind,"invalid");
    const stale=await transitionKnowledgeReviewRaw({KNOWLEDGE_DB:adapter},{id:"strict",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer",action:"approve",expected_version:2,transition_id:"stale_1",rag_enabled:true,reason:"checked"});
    assert.equal(stale.kind,"conflict");
    const overlong=await transitionKnowledgeReviewRaw({KNOWLEDGE_DB:adapter},{id:"strict",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer",action:"approve",expected_version:1,transition_id:"x".repeat(129),rag_enabled:true,reason:"checked"});
    assert.equal(overlong.kind,"invalid");
    const oneChar=await transitionKnowledgeReviewRaw({KNOWLEDGE_DB:adapter},{id:"strict",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer",action:"approve",expected_version:1,transition_id:"x",rag_enabled:true,reason:"checked"});
    assert.equal(oneChar.kind,"reviewed");
    assert.equal(oneChar.record_version,2);
    assert.equal(db.prepare("SELECT version FROM portway_knowledge WHERE id='strict'").get().version,1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events").get().n,0);
  } finally { db.close(); }
});

test("knowledge review lifecycle is atomic, audited, self-review protected and RAG gated", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file, import.meta.url), "utf8"));
    seedKnowledgeZone(db);
    const adapter=sqliteD1(db);
    db.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,approval_status,created_by) VALUES(?,?,?,?,?,?,?,?)")
      .run("k1","w1","zone-a","Knowledge","Evidence body","https://example.com/source","needs_review","admin-A");
    const approvalRequest={id:"k1",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-B",action:"approve",rag_enabled:true,reason:"Primary source checked",expected_version:1,transition_id:"approve_k1_v1",reviewed_at:"2026-12-04T01:00:00.000Z"};
    const approved=await transitionKnowledgeReviewRaw({KNOWLEDGE_DB:adapter},approvalRequest);
    assert.equal(approved.kind,"reviewed");
    assert.equal(approved.approval_status,"approved");
    assert.equal(approved.rag_enabled,true);
    assert.equal(approved.record_version,2);
    assert.equal(db.prepare("SELECT version FROM portway_knowledge WHERE id=?").get("k1").version,2);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM portway_knowledge WHERE workspace_id='w1' AND zone_key='zone-a' AND approval_status='approved' AND rag_enabled=1").get().n,1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events WHERE knowledge_id='k1'").get().n,1);
    assert.equal(db.prepare("SELECT rag_enabled FROM pw_knowledge_review_events WHERE transition_id='approve_k1_v1'").get().rag_enabled,1);
    const exactReplay=await transitionKnowledgeReviewRaw({KNOWLEDGE_DB:adapter},approvalRequest);
    assert.equal(exactReplay.kind,"reviewed");
    assert.equal(exactReplay.idempotent_replay,true);
    const changedRagReplay=await transitionKnowledgeReviewRaw({KNOWLEDGE_DB:adapter},{...approvalRequest,rag_enabled:false});
    assert.equal(changedRagReplay.kind,"conflict");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events WHERE knowledge_id='k1'").get().n,1);
    const revoked=await transitionKnowledgeReview({KNOWLEDGE_DB:adapter},{id:"k1",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-C",action:"revoke",expected_version:2,transition_id:"revoke_k1_v2",reason:"Source invalidated",reviewed_at:"2026-12-04T01:10:00.000Z"});
    assert.equal(revoked.kind,"reviewed");
    assert.equal(revoked.rag_enabled,false);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM portway_knowledge WHERE approval_status='approved' AND rag_enabled=1").get().n,0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events WHERE knowledge_id='k1'").get().n,2);
    assert.equal(db.prepare("SELECT approval_status FROM portway_knowledge WHERE id='k1'").get().approval_status,"revoked");
    const actions=db.prepare("SELECT action FROM pw_knowledge_review_events WHERE knowledge_id='k1' ORDER BY rowid").all().map(row=>row.action);
    assert.deepEqual(actions,["approved","revoked"]);
    db.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,approval_status,created_by) VALUES(?,?,?,?,?,?,?,?)")
      .run("k-reject","w1","zone-a","Reject case","Evidence body","https://example.com/source","needs_review","admin-A");
    const rejected=await transitionKnowledgeReview({KNOWLEDGE_DB:adapter},{id:"k-reject",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-D",action:"reject",reason:"Source incomplete",reviewed_at:"2026-12-04T01:20:00.000Z"});
    assert.equal(rejected.kind,"reviewed");
    assert.equal(rejected.approval_status,"rejected");
    assert.equal(rejected.rag_enabled,false);
    assert.equal(db.prepare("SELECT approval_status FROM portway_knowledge WHERE id='k-reject'").get().approval_status,"rejected");
    assert.equal(db.prepare("SELECT action FROM pw_knowledge_review_events WHERE knowledge_id='k-reject'").get().action,"rejected");
    assert.throws(()=>db.prepare("INSERT INTO pw_knowledge_review_events(id,knowledge_id,workspace_id,zone_key,actor_id,action,reason) VALUES('bad-scope','k1','w1','zone-b','reviewer-X','approved','wrong zone')").run(),/workspace\/zone mismatch/);
    assert.throws(()=>db.prepare("UPDATE pw_knowledge_review_events SET reason='tampered' WHERE knowledge_id='k1'").run(),/append-only/);
    assert.throws(()=>db.prepare("DELETE FROM pw_knowledge_review_events WHERE knowledge_id='k1'").run(),/append-only/);
  } finally { db.close(); }
});

test("knowledge review rejects self-approval and serializes competing reviewers across two SQLite connections", async () => {
  const directory=mkdtempSync(join(tmpdir(),"portway-review-race-"));
  const path=join(directory,"portway.sqlite");
  const db1=new DatabaseSync(path);
  let db2;
  try {
    db1.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
    for (const file of migrationPaths) db1.exec(readFileSync(new URL("../migrations/"+file, import.meta.url), "utf8"));
    seedKnowledgeZone(db1);
    db1.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,approval_status,created_by) VALUES(?,?,?,?,?,?,?,?)")
      .run("self","w1","zone-a","Self","Body","https://example.com","needs_review","reviewer-A");
    const self=await transitionKnowledgeReview({KNOWLEDGE_DB:sqliteD1(db1)},{id:"self",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-A",action:"approve",rag_enabled:true});
    assert.equal(self.kind,"self_approval");
    db1.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,approval_status,created_by) VALUES(?,?,?,?,?,?,?,?)")
      .run("race","w1","zone-a","Race","Body","https://example.com","needs_review","admin-A");
    db2=new DatabaseSync(path);
    db2.exec("PRAGMA busy_timeout=5000;");
    const attempts=await Promise.all([
      transitionKnowledgeReview({KNOWLEDGE_DB:sqliteD1(db1)},{id:"race",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-B",action:"approve",rag_enabled:true,reviewed_at:"2026-12-04T02:00:00.000Z"}),
      transitionKnowledgeReview({KNOWLEDGE_DB:sqliteD1(db2)},{id:"race",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-C",action:"approve",rag_enabled:true,reviewed_at:"2026-12-04T02:00:01.000Z"})
    ]);
    assert.deepEqual(attempts.map(item=>item.kind).sort(),["conflict","reviewed"]);
    assert.equal(db1.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events WHERE knowledge_id='race'").get().n,1);
  } finally {
    db2?.close();
    db1.close();
    rmSync(directory,{recursive:true,force:true});
  }
});


test("100-round two-connection CAS stress: one winner, one conflict, one audit event", async () => {
  const directory=mkdtempSync(join(tmpdir(),"portway-review-stress-"));
  const path=join(directory,"portway.sqlite");
  const db1=new DatabaseSync(path);
  let db2;
  try {
    db1.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=10000;");
    for (const file of migrationPaths) db1.exec(readFileSync(new URL("../migrations/"+file, import.meta.url), "utf8"));
    seedKnowledgeZone(db1);
    db2=new DatabaseSync(path);
    db2.exec("PRAGMA busy_timeout=10000;");
    for (let round=1; round<=100; round++) {
      const id="race-stress-"+round;
      db1.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,approval_status,created_by) VALUES(?,?,?,?,?,?,?,?)")
        .run(id,"w1","zone-a","Race "+round,"Body","https://example.com","needs_review","admin");
      const attempts=await Promise.all([
        transitionKnowledgeReview({KNOWLEDGE_DB:sqliteD1(db1)},{id,workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-B",action:"approve",rag_enabled:true}),
        transitionKnowledgeReview({KNOWLEDGE_DB:sqliteD1(db2)},{id,workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-C",action:"approve",rag_enabled:true})
      ]);
      assert.deepEqual(attempts.map(item=>item.kind).sort(),["conflict","reviewed"],"round "+round);
      assert.equal(db1.prepare("SELECT version FROM portway_knowledge WHERE id=?").get(id).version,2,"version round "+round);
      assert.equal(db1.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events WHERE knowledge_id=?").get(id).n,1,"audit round "+round);
    }
  } finally {
    db2?.close();
    db1.close();
    rmSync(directory,{recursive:true,force:true});
  }
});
