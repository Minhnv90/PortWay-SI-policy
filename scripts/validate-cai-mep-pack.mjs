#!/usr/bin/env node
// Validate PORTWAY CAMIL/Cai Mep review packs and emit an atomic D1 import batch.
// Usage: node scripts/validate-cai-mep-pack.mjs <pack.json> [--sql-out file.sql]
import fs from "node:fs";

const input = process.argv[2];
if (!input) { console.error("Usage: node scripts/validate-cai-mep-pack.mjs <pack.json> [--sql-out file.sql]"); process.exit(2); }
let pack;
try { pack = JSON.parse(fs.readFileSync(input, "utf8")); }
catch (error) { console.error("INVALID JSON:", error.message); process.exit(1); }

const errors = [];
const required = ["id","title","category","geography","entities","claim","summary","body","source_title","source_organization","source_url","source_type","published_at","retrieved_at","last_checked_at","legal_status","project_stage","evidence_status","confidence_rationale","counter_evidence","unknowns","approval_status","review_due_at","tags"];
if (pack.status !== "DRAFT_NEEDS_REVIEW") errors.push("status must be DRAFT_NEEDS_REVIEW");
if (pack.rag_enabled !== false) errors.push("rag_enabled must be false");
if (!Array.isArray(pack.records) || pack.records.length === 0) errors.push("records must be a non-empty array");
else {
  const ids = new Set();
  for (const [index, record] of pack.records.entries()) {
    const prefix = "records["+index+"]";
    if (ids.has(record.id)) errors.push(prefix+": duplicate id "+record.id);
    ids.add(record.id);
    for (const key of required) if (record[key] === undefined || record[key] === null || String(record[key]).trim() === "") errors.push(prefix+": missing "+key);
    if (!/^https:\/\//i.test(record.source_url || "")) errors.push(prefix+": source_url must be HTTPS");
    if (record.approval_status !== "needs_review") errors.push(prefix+": approval_status must be needs_review");
    if (!["verified_primary","corroborated","inference","unknown"].includes(record.evidence_status)) errors.push(prefix+": invalid evidence_status");
    if (!/^20\d\d-\d\d-\d\d$/.test(record.published_at || "")) errors.push(prefix+": invalid published_at");
    if (record.effective_at && !/^20\\d\\d-\\d\\d-\\d\\d$/.test(record.effective_at)) errors.push(prefix+": invalid effective_at");
    if (!/^20\d\d-\d\d-\d\d$/.test(record.retrieved_at || "")) errors.push(prefix+": invalid retrieved_at");
  }
}
if (errors.length) { console.error("VALIDATION FAILED\n- "+errors.join("\n- ")); process.exit(1); }

const columns = ["id","title","category","geography","entities","claim","summary","body","source_title","source_organization","source_url","source_type","published_at","effective_at","retrieved_at","last_checked_at","legal_status","project_stage","designed_capacity","actual_throughput","evidence_status","confidence_rationale","counter_evidence","unknowns","reviewer","approval_status","review_due_at","tags"];
const esc = value => String(value ?? "").replaceAll("'","''");
const tuples = pack.records.map(record => "("+columns.map(key => "'"+esc(key === "reviewer" ? "" : key === "approval_status" ? "needs_review" : record[key])+"'").join(", ")+")");
const sql = "-- REVIEW ONLY: inspect source documents and approve records separately.\nBEGIN IMMEDIATE;\nINSERT INTO portway_knowledge ("+columns.join(", ")+") VALUES\n"+tuples.join(",\n")+"\nON CONFLICT(id) DO UPDATE SET "+columns.filter(key => key !== "id" && key !== "created_at" && key !== "modified_at").map(key => key+"=excluded."+key).join(", ")+";\nCOMMIT;\n";
const out = process.argv.indexOf("--sql-out");
if (out >= 0 && process.argv[out+1]) fs.writeFileSync(process.argv[out+1], sql);
else process.stdout.write(sql);
console.error("PASS: "+pack.records.length+" records; HTTPS sources; schema checked; all forced to needs_review; RAG remains disabled.");
