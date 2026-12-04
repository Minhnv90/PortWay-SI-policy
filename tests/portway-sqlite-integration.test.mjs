import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { normalizeZoneKey, resolveWorkspaceZone, piEnvironment, classifyAdviceRequest } from "../modules/portway-guardrails.mjs";

const root = new URL("../", import.meta.url);
const migrationPaths = ["0001_knowledge.sql","0002_commercial_workspace.sql","0003_trade_evidence.sql","0004_workspace_zone_guardrails.sql"];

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
  } finally { db.close(); }
});

test("zone keys are strictly normalized and malformed values rejected", () => {
  assert.equal(normalizeZoneKey("Zone_A-1"),"zone_a-1");
  for (const value of ["", "../zone","a/b","x".repeat(65),null,1]) assert.equal(normalizeZoneKey(value),null);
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
  assert.equal(classifyAdviceRequest("Tôi có nên đầu tư vào RWA này?").category,"rwa_advice");
  assert.equal(classifyAdviceRequest("Giải thích khái niệm RWA và các nguồn quy định công khai").blocked,false);
});
