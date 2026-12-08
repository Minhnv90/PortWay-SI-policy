import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { transitionKnowledgeReview } from "../modules/knowledge-review.mjs";

function setup() {
  const db = new DatabaseSync(":memory:");
  for (const file of ["0001_knowledge.sql", "0002_commercial_workspace.sql", "0003_trade_evidence.sql", "0004_workspace_zone_guardrails.sql"]) {
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  db.exec(readFileSync(new URL("../migrations/0005_knowledge_review_cas.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0006_workspace_zone_reviewers.sql", import.meta.url), "utf8"));
  db.prepare("INSERT INTO pw_workspaces(id,display_name,owner_subject) VALUES('w1','Workspace','owner')").run();
  db.prepare("INSERT INTO pw_workspace_zones(workspace_id,zone_key,display_name) VALUES('w1','zone-a','Zone A')").run();
  db.prepare("INSERT INTO pw_workspace_members(workspace_id,member_subject,identity_provider,role,status) VALUES('w1','reviewer','cloudflare_access','analyst','active')").run();
  db.prepare("INSERT INTO pw_workspace_zone_reviewers(workspace_id,zone_key,identity_provider,member_subject,role,status,granted_by) VALUES('w1','zone-a','cloudflare_access','reviewer','reviewer','active','owner')").run();
  db.prepare("INSERT INTO portway_knowledge(id,title,body,workspace_id,zone_key,created_by,approval_status) VALUES('k1','Title','Body','w1','zone-a','submitter','needs_review')").run();
  const adapter = {
    prepare(sql) { return { bind(...params) { return {
      sql, params,
      async first() { return db.prepare(sql).get(...params) || null; },
      async run() { const r=db.prepare(sql).run(...params); return {meta:{changes:Number(r.changes||0)}}; }
    }; } }; },
    async batch(items) {
      db.exec("BEGIN");
      try {
        const results=items.map(item=>db.prepare(item.sql).run(...item.params));
        db.exec("COMMIT");
        return results.map(r=>({success:true,meta:{changes:Number(r.changes||0)}}));
      } catch (e) { db.exec("ROLLBACK"); throw e; }
    }
  };
  return {db,env:{KNOWLEDGE_DB:adapter}};
}
const req=(overrides={})=>({id:"k1",workspace_id:"w1",zone_key:"zone-a",reviewer_id:"reviewer",reviewer_provider:"cloudflare_access",
 action:"approve",reason:"Source checked",rag_enabled:true,expected_version:1,transition_id:"tr_001",...overrides});

test("review requires version and transition identity",async()=>{
 const {db,env}=setup();
 try {
  assert.equal((await transitionKnowledgeReview(env,req({expected_version:undefined}))).kind,"invalid");
  assert.equal((await transitionKnowledgeReview(env,req({transition_id:""}))).kind,"invalid");
 } finally { db.close(); }
});

test("CAS rejects stale version without changing record or writing audit",async()=>{
 const {db,env}=setup();
 try {
  const result=await transitionKnowledgeReview(env,req({expected_version:2}));
  assert.equal(result.kind,"conflict");
  assert.equal(db.prepare("SELECT approval_status,review_version FROM portway_knowledge WHERE id='k1'").get().approval_status,"needs_review");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM pw_knowledge_review_events").get().n,0);
 } finally { db.close(); }
});

test("successful transition records complete audit and same request replays idempotently",async()=>{
 const {db,env}=setup();
 try {
  const first=await transitionKnowledgeReview(env,req());
  assert.equal(first.kind,"reviewed"); assert.equal(first.record_version,2); assert.equal(first.idempotent_replay,false);
  const replay=await transitionKnowledgeReview(env,req());
  assert.equal(replay.kind,"reviewed"); assert.equal(replay.idempotent_replay,true);
  const event=db.prepare("SELECT from_status,to_status,record_version,transition_id,rag_enabled,reviewer_id,review_version,workspace_id,zone_key,action FROM pw_knowledge_review_events").get();
  assert.deepEqual({...event},{from_status:"needs_review",to_status:"approved",record_version:2,transition_id:"tr_001",rag_enabled:1,reviewer_id:"reviewer",review_version:2,workspace_id:"w1",zone_key:"zone-a",action:"approved"});
  assert.equal(db.prepare("SELECT COUNT(*) n FROM pw_knowledge_review_events").get().n,1);
 } finally { db.close(); }
});

test("transition ID cannot be replayed with a different action or payload",async()=>{
 const {db,env}=setup();
 try {
  await transitionKnowledgeReview(env,req());
  const result=await transitionKnowledgeReview(env,req({action:"reject",rag_enabled:false}));
  assert.equal(result.kind,"conflict");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM pw_knowledge_review_events").get().n,1);
 } finally { db.close(); }
});

test("concurrent identical requests produce one transition and one audit event",async()=>{
 const {db,env}=setup();
 try {
  const results=await Promise.all([transitionKnowledgeReview(env,req()),transitionKnowledgeReview(env,req())]);
  assert.equal(results.filter(x=>x.kind==="reviewed").length,2);
  assert.equal(results.filter(x=>x.idempotent_replay===false).length,1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM pw_knowledge_review_events").get().n,1);
  assert.equal(db.prepare("SELECT review_version FROM portway_knowledge WHERE id='k1'").get().review_version,2);
 } finally { db.close(); }
});

test("rejects overlong transition IDs instead of truncating them into valid IDs",async()=>{
 const {db,env}=setup();
 try {
  const tooLong="x".repeat(129);
  const result=await transitionKnowledgeReview(env,req({transition_id:tooLong}));
  assert.equal(result.kind,"invalid");
  assert.equal(db.prepare("SELECT approval_status FROM portway_knowledge WHERE id='k1'").get().approval_status,"needs_review");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM pw_knowledge_review_events").get().n,0);
 } finally { db.close(); }
});

test("rejects maximum safe expected_version because increment would be unsafe",async()=>{
 const {db,env}=setup();
 try {
  const result=await transitionKnowledgeReview(env,req({expected_version:Number.MAX_SAFE_INTEGER}));
  assert.equal(result.kind,"invalid");
  assert.equal(db.prepare("SELECT approval_status FROM portway_knowledge WHERE id='k1'").get().approval_status,"needs_review");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM pw_knowledge_review_events").get().n,0);
 } finally { db.close(); }
});
