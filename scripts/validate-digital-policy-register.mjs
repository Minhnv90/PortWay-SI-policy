#!/usr/bin/env node
import fs from "node:fs";

const file = process.argv[2];
if (!file) { console.error("Usage: node scripts/validate-digital-policy-register.mjs <register.json>"); process.exit(2); }
let data;
try { data = JSON.parse(fs.readFileSync(file, "utf8")); }
catch (error) { console.error("Invalid JSON:", error.message); process.exit(1); }

const errors = [];
const required = ["id","authority","instrument_type","title","promulgated_at","legal_status","source_type","source_url","review_status","rag_enabled","article_refs","unknowns"];
const allowedSourceTypes = new Set(["primary_instrument","consolidated_text","official_explainer"]);
const allowedReview = new Set(["needs_review","approved","rejected"]);
const dateOK = value => typeof value === "string" && /^\\d{4}-\\d{2}-\\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
if (data.schema_version !== "1.0") errors.push("schema_version must be 1.0");
if (data.approval_status !== "needs_review") errors.push("register approval_status must remain needs_review");
if (data.review_status !== "needs_review") errors.push("register review_status must remain needs_review");
if (data.rag_enabled !== false) errors.push("register rag_enabled must remain false");
if (!Array.isArray(data.records) || data.records.length === 0) errors.push("records must be a non-empty array");
const ids = new Set();
for (const record of (Array.isArray(data.records) ? data.records : [])) {
  for (const key of required) if (record[key] === undefined || record[key] === null && key !== "instrument_id") errors.push((record.id || "record")+": missing "+key);
  if (ids.has(record.id)) errors.push("duplicate record id: "+record.id);
  ids.add(record.id);
  if (!allowedSourceTypes.has(record.source_type)) errors.push(record.id+": invalid source_type");
  if (!allowedReview.has(record.review_status) || record.review_status !== "needs_review") errors.push(record.id+": records must remain needs_review");
  if (record.rag_enabled !== false) errors.push(record.id+": rag_enabled must remain false");
  if (!/^https:\/\//.test(record.source_url || "")) errors.push(record.id+": source_url must be HTTPS");
  if (!dateOK(record.promulgated_at)) errors.push(record.id+": promulgated_at must be ISO date");
  if (record.effective_at !== null && !dateOK(record.effective_at)) errors.push(record.id+": effective_at must be ISO date or null");
  if (!Array.isArray(record.article_refs) || !Array.isArray(record.unknowns)) errors.push(record.id+": article_refs and unknowns must be arrays");
  if (record.source_hash !== null && !/^[a-f0-9]{64}$/i.test(record.source_hash)) errors.push(record.id+": source_hash must be SHA-256 hex or null");
  if (record.source_type === "official_explainer" && record.legal_status !== "commentary_not_legal_instrument" && record.legal_status !== "official_explanation_not_legal_instrument") errors.push(record.id+": explainer cannot be classified as a legal instrument");
  if (record.source_type === "consolidated_text" && record.legal_status !== "consolidated_text_not_independent_instrument") errors.push(record.id+": consolidated text must not be treated as an independent instrument");
  if (record.article_refs.length && record.article_review_status === "pending_full_text_review" && !record.claim_scope) errors.push(record.id+": article refs pending review require claim_scope");
}
if (errors.length) { console.error("VALIDATION FAILED\\n- "+errors.join("\\n- ")); process.exit(1); }
console.log("PASS: "+data.records.length+" unique policy records; metadata shape valid; all records needs_review; all RAG disabled.");
