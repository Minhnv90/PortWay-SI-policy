import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { handleKnowledge } from "../worker.js";

const ORIGIN = "https://portway-reviewer.test";
const ISSUER = "https://portway-test.cloudflareaccess.com";
const AUDIENCE = "portway-reviewer-test-audience";
const encoder = new TextEncoder();
const b64url = bytes => Buffer.from(bytes).toString("base64url");
const json64 = value => b64url(encoder.encode(JSON.stringify(value)));

let keyPair;
let publicJwk;
test("setup synthetic ephemeral Cloudflare Access signing key", async () => {
  keyPair = await crypto.subtle.generateKey({
    name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
    publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256"
  }, true, ["sign","verify"]);
  publicJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  Object.assign(publicJwk, { kid: "portway-reviewer-test-key", alg: "RS256", use: "sig" });
});

async function signedAccessToken(subject) {
  const header = json64({ alg: "RS256", typ: "JWT", kid: "portway-reviewer-test-key" });
  const payload = json64({
    iss: ISSUER, aud: [AUDIENCE], sub: subject,
    exp: Math.floor(Date.now()/1000) + 600,
    email: subject + "@synthetic.invalid", email_verified: true
  });
  const input = header + "." + payload;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", keyPair.privateKey, encoder.encode(input));
  return input + "." + b64url(signature);
}

function applyMigrations(db) {
  for (const file of [
    "migrations/0001_knowledge.sql",
    "migrations/0002_commercial_workspace.sql",
    "migrations/0003_trade_evidence.sql",
    "migrations/0004_workspace_zone_guardrails.sql",
    "migrations/0005_knowledge_review_cas.sql",
    "migrations/0006_workspace_zone_reviewers.sql"
  ]) db.exec(readFileSync(file, "utf8"));
}

function sqliteD1(db) {
  return {
    prepare(sql) {
      return { bind(...params) {
        return {
          sql, params,
          async first() { return db.prepare(sql).get(...params) ?? null; },
          async run() { const result=db.prepare(sql).run(...params); return {meta:{changes:Number(result.changes)}}; },
          async all() { return {results:db.prepare(sql).all(...params)}; }
        };
      }};
    },
    async batch(items) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const results=items.map(item=>db.prepare(item.sql).run(...item.params));
        db.exec("COMMIT");
        return results.map(result=>({success:true,meta:{changes:Number(result.changes)}}));
      } catch(error) { db.exec("ROLLBACK"); throw error; }
    }
  };
}

function makeFixture() {
  const db = new DatabaseSync(":memory:");
  applyMigrations(db);
  db.exec(`
    INSERT INTO pw_workspaces(id,display_name,owner_subject) VALUES
      ('WS_A','Workspace A','owner-A'), ('WS_B','Workspace B','owner-B');
    INSERT INTO pw_workspace_members(workspace_id,member_subject,identity_provider,role,status)
      VALUES ('WS_A','reviewer-A','cloudflare_access','analyst','active');
    INSERT INTO pw_workspace_zones(workspace_id,zone_key,display_name) VALUES
      ('WS_A','Zone_1','Zone 1'), ('WS_A','Zone_2','Zone 2'), ('WS_B','Zone_1','Zone 1');
    INSERT INTO pw_workspace_zone_reviewers(workspace_id,zone_key,identity_provider,member_subject,role,status,granted_by)
      VALUES ('WS_A','Zone_1','cloudflare_access','reviewer-A','reviewer','active','owner-A');
    INSERT INTO portway_knowledge(id,workspace_id,zone_key,title,body,source_url,approval_status,created_by)
      VALUES
        ('STG-B-001','WS_B','Zone_1','Workspace B item','Synthetic evidence','https://example.invalid/b','needs_review','admin-A'),
        ('STG-A-002','WS_A','Zone_2','Workspace A Zone 2 item','Synthetic evidence','https://example.invalid/a2','needs_review','admin-A'),
        ('STG-A-001','WS_A','Zone_1','Workspace A Zone 1 item','Synthetic evidence','https://example.invalid/a1','needs_review','admin-A');
  `);
  return db;
}

async function postReview(db, token, record) {
  const request = new Request("https://worker.example/api/admin/knowledge/review", {
    method: "POST",
    headers: {
      Origin: ORIGIN,
      "Content-Type": "application/json",
      ...(token ? { "Cf-Access-Jwt-Assertion": token } : {})
    },
    body: JSON.stringify({
      id: record.id, workspace_id: record.workspace_id, zone_key: record.zone_key,
      action: "approve", reason: "Synthetic tenant-scope authorization test",
      rag_enabled: true, expected_version: 1, transition_id: record.transition_id
    })
  });
  return handleKnowledge(request, {
    ALLOWED_ORIGINS: ORIGIN,
    ACCESS_ISSUER: ISSUER,
    ACCESS_AUD: AUDIENCE,
    KNOWLEDGE_DB: sqliteD1(db)
  }, {}, new URL(request.url));
}

test("Reviewer A cannot approve another Workspace's record (HTTP 403)", async () => {
  const db = makeFixture();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async url => {
      assert.equal(String(url), ISSUER + "/cdn-cgi/access/certs");
      return Response.json({ keys: [publicJwk] });
    };
    const response = await postReview(db, await signedAccessToken("reviewer-A"), {
      id: "STG-B-001", workspace_id: "WS_B", zone_key: "Zone_1", transition_id: "cross-workspace-001"
    });
    assert.equal(response.status, 403);
    assert.equal(db.prepare("SELECT approval_status FROM portway_knowledge WHERE id='STG-B-001'").get().approval_status, "needs_review");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events").get().n, 0);
  } finally { globalThis.fetch = originalFetch; db.close(); }
});

test("Reviewer A cannot approve another Zone in the same Workspace (HTTP 403)", async () => {
  const db = makeFixture();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async url => {
      assert.equal(String(url), ISSUER + "/cdn-cgi/access/certs");
      return Response.json({ keys: [publicJwk] });
    };
    const response = await postReview(db, await signedAccessToken("reviewer-A"), {
      id: "STG-A-002", workspace_id: "WS_A", zone_key: "Zone_2", transition_id: "cross-zone-001"
    });
    assert.equal(response.status, 403);
    assert.equal(db.prepare("SELECT approval_status FROM portway_knowledge WHERE id='STG-A-002'").get().approval_status, "needs_review");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events").get().n, 0);
  } finally { globalThis.fetch = originalFetch; db.close(); }
});

test("Reviewer A with exact active Workspace and Zone grant can approve (HTTP 200) and audit all required identity fields", async () => {
  const db = makeFixture();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async url => {
      assert.equal(String(url), ISSUER + "/cdn-cgi/access/certs");
      return Response.json({ keys: [publicJwk] });
    };
    const response = await postReview(db, await signedAccessToken("reviewer-A"), {
      id: "STG-A-001", workspace_id: "WS_A", zone_key: "Zone_1", transition_id: "correct-scope-001"
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.reviewer_id, "reviewer-A");
    assert.equal(body.approval_status, "approved");
    assert.equal(body.rag_enabled, true);
    const audit = db.prepare("SELECT reviewer_id,workspace_id,zone_key,review_version,action,actor_id FROM pw_knowledge_review_events WHERE knowledge_id='STG-A-001'").get();
    assert.deepEqual({...audit}, {
      reviewer_id: "reviewer-A", workspace_id: "WS_A", zone_key: "Zone_1",
      review_version: 2, action: "approved", actor_id: "reviewer-A"
    });
  } finally { globalThis.fetch = originalFetch; db.close(); }
});

test("missing Cloudflare Access JWT is rejected before any reviewer lookup (HTTP 401)", async () => {
  const db = makeFixture();
  try {
    const response = await postReview(db, null, {
      id: "STG-A-001", workspace_id: "WS_A", zone_key: "Zone_1", transition_id: "missing-access-001"
    });
    assert.equal(response.status, 401);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pw_knowledge_review_events").get().n, 0);
  } finally { db.close(); }
});
