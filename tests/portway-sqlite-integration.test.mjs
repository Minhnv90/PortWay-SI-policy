import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolve } from "node:path";
import { normalizeZoneKey, resolveWorkspaceZone, piEnvironment, classifyAdviceRequest } from "../modules/portway-guardrails.mjs";
import { handleTradeEvidence } from "../modules/trade-evidence.mjs";
import { transitionKnowledgeReview } from "../modules/knowledge-review.mjs";
import { handleKnowledge } from "../worker.js";

const root = new URL("../", import.meta.url);
function seedKnowledgeZone(db, workspaceId="w1", zoneKey="zone-a") {
  db.prepare("INSERT INTO pw_workspaces(id,display_name,owner_subject) VALUES(?,?,?)").run(workspaceId,"Workspace", "owner");
  db.prepare("INSERT INTO pw_workspace_zones(workspace_id,zone_key,display_name) VALUES(?,?,?)").run(workspaceId,zoneKey,"Zone");
}
function seedReviewer(db, workspaceId, zoneKey, subject, provider="cloudflare_access") {
  db.prepare("INSERT OR IGNORE INTO pw_workspace_members(workspace_id,member_subject,identity_provider,role,status) VALUES(?,?,?,'analyst','active')")
    .run(workspaceId,subject,provider);
  db.prepare("INSERT OR IGNORE INTO pw_workspace_zone_reviewers(workspace_id,zone_key,identity_provider,member_subject,role,status,granted_by) VALUES(?,?,?,?,'reviewer','active','owner')")
    .run(workspaceId,zoneKey,provider,subject);
}
const migrationPaths = ["0001_knowledge.sql","0002_commercial_workspace.sql","0003_trade_evidence.sql","0004_workspace_zone_guardrails.sql","0005_knowledge_review_cas.sql","0006_workspace_zone_reviewers.sql"];

test("all PORTWAY migrations execute in order on real SQLite and preserve legacy RAG-off defaults", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file, import.meta.url), "utf8"));
    const legacy = db.prepare("SELECT workspace_id, zone_key, approval_status, rag_enabled FROM portway_knowledge").all();
    assert.deepEqual(legacy, []);
    const columns = db.prepare("PRAGMA table_info(portway_knowledge)").all().map(row=>row.name);
    for (const column of ["workspace_id","zone_key","rag_enabled","approved_by","approved_at","reviewed_by","reviewed_at"]) assert.ok(columns.includes(column));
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


test("knowledge review lifecycle is atomic, audited, self-review protected and RAG gated", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file, import.meta.url), "utf8"));
    seedKnowledgeZone(db);
    for (const reviewer of ["reviewer-B","reviewer-C","reviewer-D"]) seedReviewer(db,"w1","zone-a",reviewer);
    const adapter=sqliteD1(db);
    db.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,approval_status,created_by) VALUES(?,?,?,?,?,?,?,?)")
      .run("k1","w1","zone-a","Knowledge","Evidence body","https://example.com/source","needs_review","admin-A");
    const approved=await transitionKnowledgeReview({KNOWLEDGE_DB:adapter},{id:"k1",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-B",reviewer_provider:"cloudflare_access",action:"approve",rag_enabled:true,reason:"Primary source checked",expected_version:1,transition_id:"int-k1-v1",reviewed_at:"2026-12-04T01:00:00.000Z"});
    assert.equal(approved.kind,"reviewed");
    assert.equal(approved.approval_status,"approved");
    assert.equal(approved.rag_enabled,true);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM portway_knowledge WHERE workspace_id='w1' AND zone_key='zone-a' AND approval_status='approved' AND rag_enabled=1").get().n,1);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events WHERE knowledge_id='k1'").get().n,1);
    const firstAudit = db.prepare("SELECT reviewer_id,workspace_id,zone_key,review_version,action FROM pw_knowledge_review_events WHERE knowledge_id='k1' ORDER BY rowid LIMIT 1").get();
    assert.deepEqual({...firstAudit},{reviewer_id:"reviewer-B",reviewer_provider:"cloudflare_access",workspace_id:"w1",zone_key:"zone-a",review_version:2,action:"approved"});
    const revoked=await transitionKnowledgeReview({KNOWLEDGE_DB:adapter},{id:"k1",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-C",reviewer_provider:"cloudflare_access",action:"revoke",reason:"Source invalidated",expected_version:2,transition_id:"int-k1-v2",reviewed_at:"2026-12-04T01:10:00.000Z"});
    assert.equal(revoked.kind,"reviewed");
    assert.equal(revoked.rag_enabled,false);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM portway_knowledge WHERE approval_status='approved' AND rag_enabled=1").get().n,0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events WHERE knowledge_id='k1'").get().n,2);
    assert.equal(db.prepare("SELECT approval_status FROM portway_knowledge WHERE id='k1'").get().approval_status,"revoked");
    const actions=db.prepare("SELECT action FROM pw_knowledge_review_events WHERE knowledge_id='k1' ORDER BY rowid").all().map(row=>row.action);
    assert.deepEqual(actions,["approved","revoked"]);
    db.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,approval_status,created_by) VALUES(?,?,?,?,?,?,?,?)")
      .run("k-reject","w1","zone-a","Reject case","Evidence body","https://example.com/source","needs_review","admin-A");
    const rejected=await transitionKnowledgeReview({KNOWLEDGE_DB:adapter},{id:"k-reject",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-D",reviewer_provider:"cloudflare_access",action:"reject",reason:"Source incomplete",expected_version:1,transition_id:"int-kreject-v1",reviewed_at:"2026-12-04T01:20:00.000Z"});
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
    for (const reviewer of ["reviewer-A","reviewer-B","reviewer-C"]) seedReviewer(db1,"w1","zone-a",reviewer);
    db1.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,approval_status,created_by) VALUES(?,?,?,?,?,?,?,?)")
      .run("self","w1","zone-a","Self","Body","https://example.com","needs_review","reviewer-A");
    const self=await transitionKnowledgeReview({KNOWLEDGE_DB:sqliteD1(db1)},{id:"self",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-A",reviewer_provider:"cloudflare_access",action:"approve",rag_enabled:true,expected_version:1,transition_id:"int-self-v1"});
    assert.equal(self.kind,"self_approval");
    db1.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,approval_status,created_by) VALUES(?,?,?,?,?,?,?,?)")
      .run("race","w1","zone-a","Race","Body","https://example.com","needs_review","admin-A");
    db2=new DatabaseSync(path);
    db2.exec("PRAGMA busy_timeout=5000;");
    const attempts=await Promise.all([
      transitionKnowledgeReview({KNOWLEDGE_DB:sqliteD1(db1)},{id:"race",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-B",reviewer_provider:"cloudflare_access",action:"approve",rag_enabled:true,expected_version:1,transition_id:"int-race-b",reviewed_at:"2026-12-04T02:00:00.000Z"}),
      transitionKnowledgeReview({KNOWLEDGE_DB:sqliteD1(db2)},{id:"race",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-C",reviewer_provider:"cloudflare_access",action:"approve",rag_enabled:true,expected_version:1,transition_id:"int-race-c",reviewed_at:"2026-12-04T02:00:01.000Z"})
    ]);
    assert.deepEqual(attempts.map(item=>item.kind).sort(),["conflict","reviewed"]);
    assert.equal(db1.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events WHERE knowledge_id='race'").get().n,1);
  } finally {
    db2?.close();
    db1.close();
    rmSync(directory,{recursive:true,force:true});
  }
});


function knowledgeRequest(record) {
  return new Request("https://worker.example/api/admin/knowledge/upsert", {
    method:"POST", headers:{Authorization:"Bearer admin-token","Content-Type":"application/json"},
    body:JSON.stringify({record})
  });
}
function knowledgeEnv(db) {
  return { KNOWLEDGE_DB:sqliteD1(db), KNOWLEDGE_ADMIN_TOKEN:"admin-token", KNOWLEDGE_ADMIN_ID:"admin-A" };
}
async function upsertKnowledge(db, record) {
  return handleKnowledge(knowledgeRequest(record),knowledgeEnv(db),{},new URL("https://worker.example/api/admin/knowledge/upsert"));
}
function seedTwoWorkspaceZones(db) {
  seedKnowledgeZone(db,"w1","zone-a");
  db.prepare("INSERT INTO pw_workspaces(id,display_name,owner_subject) VALUES('w2','Workspace 2','owner-w2')").run();
  db.prepare("INSERT INTO pw_workspace_zones(workspace_id,zone_key,display_name) VALUES('w2','zone-a','Zone A'),('w1','zone-b','Zone B')").run();
  seedReviewer(db,"w1","zone-a","reviewer-B");
}
const knowledgeRecord = (id, workspace_id="w1", zone_key="zone-a", body="Original body") => ({
  id, workspace_id, zone_key, title:"Knowledge", body, source_url:"https://example.com/source"
});

test("T1.01 rejects an ID overwrite across workspaces with 409 and preserves the original record", async () => {
  const db=new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
    seedTwoWorkspaceZones(db);
    assert.equal((await upsertKnowledge(db,knowledgeRecord("K001"))).status,200);
    assert.equal((await upsertKnowledge(db,knowledgeRecord("K001","w2","zone-a","Attacker overwrite"))).status,409);
    assert.deepEqual({...db.prepare("SELECT workspace_id,zone_key,body,review_version FROM portway_knowledge WHERE id='K001'").get()},
      {workspace_id:"w1",zone_key:"zone-a",body:"Original body",review_version:1});
  } finally { db.close(); }
});

test("T1.02 rejects moving an existing ID across zones with 409 and preserves the original record", async () => {
  const db=new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
    seedTwoWorkspaceZones(db);
    assert.equal((await upsertKnowledge(db,knowledgeRecord("K002"))).status,200);
    assert.equal((await upsertKnowledge(db,knowledgeRecord("K002","w1","zone-b","Moved content"))).status,409);
    assert.deepEqual({...db.prepare("SELECT workspace_id,zone_key,body,review_version FROM portway_knowledge WHERE id='K002'").get()},
      {workspace_id:"w1",zone_key:"zone-a",body:"Original body",review_version:1});
  } finally { db.close(); }
});

test("T1.03 allows same-workspace same-zone updates and increments review_version", async () => {
  const db=new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
    seedTwoWorkspaceZones(db);
    assert.equal((await upsertKnowledge(db,knowledgeRecord("K001"))).status,200);
    assert.equal((await upsertKnowledge(db,knowledgeRecord("K001","w1","zone-a","Updated body"))).status,200);
    assert.deepEqual({...db.prepare("SELECT body,review_version,approval_status,rag_enabled FROM portway_knowledge WHERE id='K001'").get()},
      {body:"Updated body",review_version:2,approval_status:"needs_review",rag_enabled:0});
  } finally { db.close(); }
});

test("T2.01/T2.03 rejects stale reviewer approval after admin content update and keeps RAG disabled", async () => {
  const db=new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
    seedTwoWorkspaceZones(db);
    assert.equal((await upsertKnowledge(db,knowledgeRecord("K001"))).status,200);
    const reviewerRead=db.prepare("SELECT review_version FROM portway_knowledge WHERE id='K001'").get();
    assert.equal(reviewerRead.review_version,1);
    assert.equal((await upsertKnowledge(db,knowledgeRecord("K001","w1","zone-a","Admin updated v2"))).status,200);
    const stale=await transitionKnowledgeReview(knowledgeEnv(db),{
      id:"K001",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer-B",reviewer_provider:"cloudflare_access",action:"approve",
      rag_enabled:true,reason:"Stale approval attempt",expected_version:reviewerRead.review_version,transition_id:"stale-K001-v1"
    });
    assert.equal(stale.kind,"conflict");
    assert.equal(db.prepare("SELECT review_version FROM portway_knowledge WHERE id='K001'").get().review_version,2);
    assert.equal(db.prepare("SELECT rag_enabled FROM portway_knowledge WHERE id='K001'").get().rag_enabled,0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events WHERE knowledge_id='K001' AND action='approved'").get().n,0);
  } finally { db.close(); }
});

test("upsert preserves original created_by provenance on same-scope updates", async () => {
  const db=new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
    seedTwoWorkspaceZones(db);
    db.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,created_by) VALUES(?,?,?,?,?,?,?)")
      .run("creator-proof","w1","zone-a","Original","Original body","https://example.com/source","original-author");
    const response=await upsertKnowledge(db,knowledgeRecord("creator-proof","w1","zone-a","Updated body"));
    assert.equal(response.status,200);
    assert.equal(db.prepare("SELECT created_by FROM portway_knowledge WHERE id='creator-proof'").get().created_by,"original-author");
  } finally { db.close(); }
});

test("database trigger blocks direct Workspace or Zone ownership changes", () => {
  const db=new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
    seedTwoWorkspaceZones(db);
    db.prepare("INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,created_by) VALUES('guard','w1','zone-a','Guard','Original','original-author')").run();
    assert.throws(()=>db.prepare("UPDATE portway_knowledge SET workspace_id='w2' WHERE id='guard'").run(),/OWNERSHIP_VIOLATION/);
    assert.throws(()=>db.prepare("UPDATE portway_knowledge SET zone_key='zone-b' WHERE id='guard'").run(),/OWNERSHIP_VIOLATION/);
    assert.throws(()=>db.prepare("UPDATE portway_knowledge SET created_by='forged-author' WHERE id='guard'").run(),/OWNERSHIP_VIOLATION/);
    assert.deepEqual({...db.prepare("SELECT workspace_id,zone_key FROM portway_knowledge WHERE id='guard'").get()},
      {workspace_id:"w1",zone_key:"zone-a"});
  } finally { db.close(); }
});


test("Reviewer authorization defaults to deny across Workspace and Zone and audits exact reviewer scope", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of migrationPaths) db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
    seedTwoWorkspaceZones(db);
    seedReviewer(db, "w1", "zone-a", "reviewer-A");
    for (const [id, workspace, zone] of [
      ["review-w1-zone-a", "w1", "zone-a"],
      ["review-w1-zone-b", "w1", "zone-b"],
      ["review-w2-zone-a", "w2", "zone-a"]
    ]) {
      db.prepare("INSERT INTO portway_knowledge(id,title,body,workspace_id,zone_key,created_by,approval_status) VALUES(?,?,?,?,?,?,?)")
        .run(id, "Reviewer scope test", "Synthetic evidence", workspace, zone, "admin-A", "needs_review");
    }
    const env = { KNOWLEDGE_DB: sqliteD1(db) };
    const base = {
      reviewer_id: "reviewer-A", reviewer_provider: "cloudflare_access",
      action: "approve", rag_enabled: true, reason: "Scope-specific review",
      expected_version: 1
    };
    const crossWorkspace = await transitionKnowledgeReview(env, {
      ...base, id: "review-w2-zone-a", workspace_id: "w2", zone_key: "zone-a", transition_id: "cross-workspace"
    });
    assert.equal(crossWorkspace.kind, "forbidden");
    const crossZone = await transitionKnowledgeReview(env, {
      ...base, id: "review-w1-zone-b", workspace_id: "w1", zone_key: "zone-b", transition_id: "cross-zone"
    });
    assert.equal(crossZone.kind, "forbidden");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events").get().n, 0);

    const allowed = await transitionKnowledgeReview(env, {
      ...base, id: "review-w1-zone-a", workspace_id: "w1", zone_key: "zone-a", transition_id: "allowed-zone-a"
    });
    assert.equal(allowed.kind, "reviewed");
    assert.equal(allowed.reviewer_id, "reviewer-A");
    const audit = db.prepare("SELECT reviewer_id,workspace_id,zone_key,review_version,action FROM pw_knowledge_review_events WHERE knowledge_id='review-w1-zone-a'").get();
    assert.deepEqual({ ...audit }, {
      reviewer_id: "reviewer-A", workspace_id: "w1", zone_key: "zone-a", review_version: 2, action: "approved"
    });

    db.prepare("UPDATE pw_workspace_members SET status='suspended' WHERE workspace_id='w1' AND member_subject='reviewer-A'").run();
    const suspended = await transitionKnowledgeReview(env, {
      ...base, id: "review-w1-zone-a", workspace_id: "w1", zone_key: "zone-a",
      action: "revoke", expected_version: 2, transition_id: "after-suspension"
    });
    assert.equal(suspended.kind, "forbidden");
    assert.equal(db.prepare("SELECT approval_status FROM portway_knowledge WHERE id='review-w1-zone-a'").get().approval_status, "approved");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events").get().n, 1);
  } finally {
    db.close();
  }
});
