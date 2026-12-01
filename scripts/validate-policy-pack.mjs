#!/usr/bin/env node
// Validate the Vietnam policy pack and generate a review-only D1 SQL batch.
// Usage: node scripts/validate-policy-pack.mjs <pack.json> [--sql-out <file>]
import fs from "node:fs";

const file = process.argv[2];
if (!file) { console.error("Usage: node scripts/validate-policy-pack.mjs <pack.json> [--sql-out <file>]"); process.exit(2); }
const raw = fs.readFileSync(file, "utf8");
let pack;
try { pack = JSON.parse(raw); } catch (e) { console.error("INVALID JSON:", e.message); process.exit(1); }
const errors = [];
const expected = ["vn-law-23-2026-qh16","vn-decree-386-2026","vn-circular-165-2026-btc","vn-decision-1965-2026","vn-data-policy-health-scope-note"];
if (pack.pack_id !== "vn_policy_watch_2026-12-01_v1") errors.push("Unexpected pack_id");
if (pack.rag_enabled !== false) errors.push("rag_enabled must remain false");
if (pack.approval_status !== "needs_review") errors.push("approval_status must remain needs_review");
if (!Array.isArray(pack.records)) errors.push("records must be an array");
else {
  const ids = pack.records.map(r => r.id);
  if (new Set(ids).size !== ids.length) errors.push("Duplicate record IDs");
  for (const id of expected) if (!ids.includes(id)) errors.push("Missing expected record: "+id);
  for (const r of pack.records) {
    for (const key of ["id","instrument","title","issuer","issued","url","status","verified","inference","unknown","tags_portway","tags_health"]) {
      if (r[key] === undefined || r[key] === null || r[key] === "") errors.push(r.id+": missing "+key);
    }
    if (!/^https:\/\//.test(r.url || "")) errors.push(r.id+": source URL must be HTTPS");
    if (!["VERIFIED","INFERENCE","UNKNOWN"].includes(r.status)) errors.push(r.id+": invalid status");
    if (!Array.isArray(r.verified) || !Array.isArray(r.inference) || !Array.isArray(r.unknown)) errors.push(r.id+": evidence arrays required");
    if (r.id === "vn-data-policy-health-scope-note" && r.status !== "INFERENCE") errors.push("Health data guardrail must be INFERENCE");
  }
}
if (errors.length) { console.error("VALIDATION FAILED\n- "+errors.join("\n- ")); process.exit(1); }
console.log("PASS: pack structure; 5 unique IDs; HTTPS sources; review-only; RAG disabled.");
const sqlEscape = s => String(s ?? "").replaceAll("'","''");
const rows = pack.records.map(r => {
  const evidenceStatus = r.status === "VERIFIED" ? "verified_primary" : (r.status === "INFERENCE" ? "inference" : "unknown");
  const body = [
    "Instrument: "+r.instrument,
    "Issuer: "+r.issuer,
    "Source URL: "+r.url,
    "Status: "+r.status,
    "Verified: "+(r.verified||[]).join(" | "),
    "Inference: "+(r.inference||[]).join(" | "),
    "Unknowns: "+(r.unknown||[]).join(" | "),
    "PORTWAY tags: "+(r.tags_portway||[]).join(", "),
    "HEALTH tags: "+(r.tags_health||[]).join(", "),
    "Review required; not approved for RAG."
  ].join("\n");
  return "("+[r.id,r.title,"vietnam_policy","Vietnam","",r.instrument+" — "+(r.inference||[]).join(" "),r.title,body,r.instrument,r.issuer,r.url,"official_government",r.issued,r.effective||"", "2026-12-01","2026-12-01","","policy_watch","","",evidenceStatus,"Metadata verified; full-text review pending.", "",(r.unknown||[]).join(" | "),"","needs_review","2027-01-01",(r.tags_portway||[]).concat(r.tags_health||[]).join(",")].map(sqlEscape).map(v=>"'"+v+"'").join(",")+")";
});
const sql = "-- REVIEW-ONLY IMPORT. Inspect before executing. Transaction provides atomicity.\nBEGIN IMMEDIATE;\nINSERT INTO portway_knowledge (id,title,category,geography,entities,claim,summary,body,source_title,source_organization,source_url,source_type,published_at,effective_at,retrieved_at,last_checked_at,legal_status,project_stage,designed_capacity,actual_throughput,evidence_status,confidence_rationale,counter_evidence,unknowns,reviewer,approval_status,review_due_at,tags) VALUES\n"+rows.join(",\n")+"\nON CONFLICT(id) DO UPDATE SET title=excluded.title, category=excluded.category, geography=excluded.geography, entities=excluded.entities, claim=excluded.claim, summary=excluded.summary, body=excluded.body, source_title=excluded.source_title, source_organization=excluded.source_organization, source_url=excluded.source_url, source_type=excluded.source_type, published_at=excluded.published_at, effective_at=excluded.effective_at, retrieved_at=excluded.retrieved_at, last_checked_at=excluded.last_checked_at, legal_status=excluded.legal_status, evidence_status=excluded.evidence_status, confidence_rationale=excluded.confidence_rationale, unknowns=excluded.unknowns, approval_status='needs_review', reviewer='', review_due_at=excluded.review_due_at, tags=excluded.tags;\nCOMMIT;\n";
const outIdx = process.argv.indexOf("--sql-out");
if (outIdx >= 0 && process.argv[outIdx+1]) fs.writeFileSync(process.argv[outIdx+1], sql);
else console.log("SQL batch generated in stdout (no file written).");
console.log("Rows prepared: "+rows.length+"; approval_status forced needs_review; RAG eligibility remains blocked.");
