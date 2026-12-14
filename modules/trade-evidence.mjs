import { verifyCloudflareAccess } from "./cloudflare-access.mjs";
import { roleAllows } from "./workspace-auth.mjs";
import { resolveWorkspaceZone } from "./portway-guardrails.mjs";

const CASE_TYPES = new Set(["shipment", "warehouse", "receivable"]);
const CASE_STATUSES = new Set(["draft", "evidence_pending", "under_review", "ready_to_share", "closed", "disputed"]);
const EVIDENCE_STATUSES = new Set(["not_checked", "source_declared", "counterparty_confirmed", "independent_check_recorded", "missing", "rejected", "expired"]);
const SENSITIVITY = new Set(["internal", "confidential", "restricted"]);
const MAX_BODY_BYTES = 8192;
const json = (body, status, headers) => Response.json(body, { status, headers: { ...headers, "Cache-Control": "no-store" } });
const clean = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";
const isHttps = value => !value || (() => { try { return new URL(value).protocol === "https:"; } catch { return false; } })();

async function readJson(request) {
  if ((request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase() !== "application/json") return { error: "JSON request required.", status: 415 };
  const maxBytes = MAX_BODY_BYTES;
  const declaredLength = request.headers.get("Content-Length");
  if (declaredLength && /^\\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    return { error: "Request too large.", status: 413 };
  }
  const reader = request.body?.getReader();
  if (!reader) return { error: "Invalid JSON.", status: 400 };
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        try { await reader.cancel(); } catch {}
        return { error: "Request too large.", status: 413 };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "JSON object required.", status: 400 };
    return { value };
  } catch {
    return { error: "Invalid JSON.", status: 400 };
  }
}

export function caseInput(input) {
  const caseType = clean(input.case_type, 30);
  const caseReference = clean(input.case_reference, 80);
  const location = clean(input.location, 160);
  const notes = clean(input.notes, 1200);
  if (!CASE_TYPES.has(caseType)) return { error: "Invalid case_type." };
  if (!caseReference || !/^[\p{L}\p{N}._/-]{2,80}$/u.test(caseReference)) return { error: "case_reference must be 2–80 letters, numbers or . _ / -." };
  return { value: { caseType, caseReference, location, notes } };
}

export function evidenceInput(input, role) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Evidence item must be an object." };
  const evidenceType = clean(input.evidence_type, 80);
  const issuer = clean(input.issuer, 160);
  const sourceReference = clean(input.source_reference, 160);
  const sourceUrl = clean(input.source_url, 1000);
  const issueDate = clean(input.issue_date, 40);
  const receivedAt = clean(input.received_at, 40);
  const fileName = clean(input.file_name, 180);
  const fileSha256 = clean(input.file_sha256, 64).toLowerCase();
  const mediaType = clean(input.media_type, 100);
  const verificationStatus = clean(input.verification_status || "source_declared", 40);
  const verificationMethod = clean(input.verification_method, 240);
  const verifierLabel = clean(input.verifier_label, 160);
  const verificationNote = clean(input.verification_note, 1000);
  const verifiedAt = clean(input.verified_at, 40);
  const sensitivity = clean(input.sensitivity || "confidential", 30);
  const expiryDate = clean(input.expiry_date, 40);
  const notes = clean(input.notes, 1200);
  if (!evidenceType) return { error: "evidence_type is required." };
  if (!EVIDENCE_STATUSES.has(verificationStatus)) return { error: "Invalid verification_status." };
  if (!SENSITIVITY.has(sensitivity)) return { error: "Invalid sensitivity." };
  if (!isHttps(sourceUrl)) return { error: "source_url must use HTTPS." };
  if (fileSha256 && !/^[a-f0-9]{64}$/.test(fileSha256)) return { error: "file_sha256 must be a 64-character SHA-256 hex digest." };
  if (verificationStatus === "independent_check_recorded" &&
      (!roleAllows(role, "analyst") || !verificationMethod || !verifierLabel || !verifiedAt || !verificationNote)) {
    return { error: "Recording an independent check requires analyst/admin/owner role and verifier, method, date and note." };
  }
  if (verificationStatus === "counterparty_confirmed" && (!verificationMethod || !verifiedAt || !verificationNote)) {
    return { error: "Counterparty confirmation requires method, date and note." };
  }
  return { value: { evidenceType, issuer, sourceReference, sourceUrl, issueDate, receivedAt, fileName, fileSha256, mediaType, verificationStatus, verificationMethod, verifierLabel, verificationNote, verifiedAt, sensitivity, expiryDate, notes } };
}

export async function handleTradeEvidence(request, env, headers, dependencies = {}) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/trade/")) return null;
  const h = { ...headers, "Cache-Control": "no-store" };
  if (!["GET", "POST", "PATCH"].includes(request.method)) return json({ error: "Method not allowed." }, 405, h);
  const identity = await (dependencies.verifyAccess || verifyCloudflareAccess)(request, env);
  if (identity.kind === "missing" || identity.kind === "rejected") return json({ error: "Cloudflare Access authentication required." }, 401, h);
  if (identity.kind !== "verified") return json({ error: "Enterprise identity verification unavailable." }, 503, h);
  if (!env.KNOWLEDGE_DB) return json({ error: "Trade evidence database unavailable." }, 503, h);

  const workspaceId = clean(url.searchParams.get("workspace_id") || "", 128);
  const queryZone = clean(url.searchParams.get("zone_key") || "", 64);
  let input = null;
  if (request.method !== "GET") {
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status, h);
    input = parsed.value;
  }
  const bodyWorkspace = clean(input?.workspace_id, 128);
  const bodyZone = clean(input?.zone_key, 64);
  if (workspaceId && bodyWorkspace && workspaceId !== bodyWorkspace) return json({ error: "Conflicting workspace_id values." }, 400, h);
  if (queryZone && bodyZone && queryZone !== bodyZone) return json({ error: "Conflicting zone_key values." }, 400, h);
  const requestedWorkspace = workspaceId || bodyWorkspace;
  const requestedZone = queryZone || bodyZone;
  if (!requestedWorkspace || !requestedZone) return json({ error: "workspace_id and zone_key are required." }, 400, h);
  let membership;
  try { membership = await (dependencies.resolveZone || resolveWorkspaceZone)(env, identity.principal, requestedWorkspace, requestedZone); }
  catch { return json({ error: "Workspace/zone authorization service unavailable." }, 503, h); }
  if (!membership) return json({ error: "Workspace or zone not found or access denied." }, 404, h);

  const caseCollection = url.pathname === "/api/trade/cases";
  const evidenceMatch = url.pathname.match(/^\/api\/trade\/cases\/([A-Za-z0-9-]{1,64})\/evidence$/);
  const caseMatch = url.pathname.match(/^\/api\/trade\/cases\/([A-Za-z0-9-]{1,64})$/);
  if (!caseCollection && !evidenceMatch && !caseMatch) return json({ error: "Trade endpoint not found." }, 404, h);

  try {
    if (caseCollection && request.method === "GET") {
      const result = await env.KNOWLEDGE_DB.prepare(
        "SELECT id, case_type, case_reference, location, status, notes, created_at, updated_at FROM pw_trade_cases WHERE workspace_id = ? AND zone_key = ? ORDER BY updated_at DESC LIMIT 100"
      ).bind(membership.workspace_id, membership.zone_key).all();
      return json({ cases: result.results || [] }, 200, h);
    }

    if (caseCollection && request.method === "POST") {
      if (!roleAllows(membership.role, "sales")) return json({ error: "Insufficient workspace role." }, 403, h);
      const parsed = caseInput(input);
      if (parsed.error) return json({ error: parsed.error }, 400, h);
      if (input.evidence_items !== undefined && !Array.isArray(input.evidence_items)) return json({ error: "evidence_items must be an array." }, 400, h);
      const evidenceItems = Array.isArray(input.evidence_items) ? input.evidence_items : [];
      if (evidenceItems.length > 25) return json({ error: "A case may contain at most 25 evidence checklist items." }, 400, h);
      const validatedEvidence = [];
      for (const item of evidenceItems) {
        const checked = evidenceInput(item, membership.role);
        if (checked.error) return json({ error: checked.error }, 400, h);
        validatedEvidence.push(checked.value);
      }
      const id = crypto.randomUUID();
      const v = parsed.value;
      const statements = [
        env.KNOWLEDGE_DB.prepare("INSERT INTO pw_trade_cases (id, workspace_id, zone_key, case_type, case_reference, location, status, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)")
          .bind(id, membership.workspace_id, membership.zone_key, v.caseType, v.caseReference, v.location, v.notes, identity.principal.subject),
        env.KNOWLEDGE_DB.prepare("INSERT INTO pw_trade_audit_events (id, workspace_id, zone_key, actor_subject, action, object_type, object_id, metadata_json) VALUES (?, ?, ?, ?, 'case.created', 'trade_case', ?, ?)")
          .bind(crypto.randomUUID(), membership.workspace_id, membership.zone_key, identity.principal.subject, id, JSON.stringify({ case_type: v.caseType, evidence_count: validatedEvidence.length }))
      ];
      for (const item of validatedEvidence) {
        const evidenceId = crypto.randomUUID();
        statements.push(
          env.KNOWLEDGE_DB.prepare("INSERT INTO pw_trade_evidence (id, workspace_id, zone_key, case_id, evidence_type, issuer, source_reference, source_url, issue_date, received_at, file_name, file_sha256, media_type, verification_status, verification_method, verifier_label, verification_note, verified_at, sensitivity, expiry_date, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(evidenceId, membership.workspace_id, membership.zone_key, id, item.evidenceType, item.issuer, item.sourceReference, item.sourceUrl, item.issueDate, item.receivedAt, item.fileName, item.fileSha256, item.mediaType, item.verificationStatus, item.verificationMethod, item.verifierLabel, item.verificationNote, item.verifiedAt, item.sensitivity, item.expiryDate, item.notes, identity.principal.subject),
          env.KNOWLEDGE_DB.prepare("INSERT INTO pw_trade_audit_events (id, workspace_id, zone_key, actor_subject, action, object_type, object_id, metadata_json) VALUES (?, ?, ?, ?, 'evidence.created', 'trade_evidence', ?, ?)")
            .bind(crypto.randomUUID(), membership.workspace_id, membership.zone_key, identity.principal.subject, evidenceId, JSON.stringify({ case_id: id, verification_status: item.verificationStatus }))
        );
      }
      try {
        await env.KNOWLEDGE_DB.batch(statements);
      } catch (error) {
        if (/UNIQUE constraint failed/i.test(String(error?.message || ""))) return json({ error: "A case with this reference already exists in the workspace." }, 409, h);
        throw error;
      }
      return json({ case: { id, ...v, status: "draft" }, evidence_count: validatedEvidence.length }, 201, h);
    }

    if (caseMatch && request.method === "GET") {
      const row = await env.KNOWLEDGE_DB.prepare(
        "SELECT id, case_type, case_reference, location, status, notes, created_at, updated_at FROM pw_trade_cases WHERE workspace_id = ? AND zone_key = ? AND id = ? LIMIT 1"
      ).bind(membership.workspace_id, membership.zone_key, caseMatch[1]).first();
      if (!row) return json({ error: "Case not found." }, 404, h);
      return json({ case: row }, 200, h);
    }

    if (caseMatch && request.method === "PATCH") {
      if (!roleAllows(membership.role, "analyst")) return json({ error: "Analyst/admin/owner role required." }, 403, h);
      const status = clean(input.status, 40);
      const notes = clean(input.notes, 1200);
      if (!CASE_STATUSES.has(status)) return json({ error: "Invalid case status." }, 400, h);
      const exists = await env.KNOWLEDGE_DB.prepare("SELECT id FROM pw_trade_cases WHERE workspace_id = ? AND zone_key = ? AND id = ? LIMIT 1").bind(membership.workspace_id, membership.zone_key, caseMatch[1]).first();
      if (!exists) return json({ error: "Case not found." }, 404, h);
      await env.KNOWLEDGE_DB.batch([
        env.KNOWLEDGE_DB.prepare("UPDATE pw_trade_cases SET status = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE workspace_id = ? AND zone_key = ? AND id = ?")
          .bind(status, notes, membership.workspace_id, membership.zone_key, caseMatch[1]),
        env.KNOWLEDGE_DB.prepare("INSERT INTO pw_trade_audit_events (id, workspace_id, zone_key, actor_subject, action, object_type, object_id, metadata_json) VALUES (?, ?, ?, ?, 'case.updated', 'trade_case', ?, ?)")
          .bind(crypto.randomUUID(), membership.workspace_id, membership.zone_key, identity.principal.subject, caseMatch[1], JSON.stringify({ status }))
      ]);
      return json({ updated: true, id: caseMatch[1], status }, 200, h);
    }

    if (evidenceMatch && request.method === "GET") {
      const exists = await env.KNOWLEDGE_DB.prepare("SELECT id FROM pw_trade_cases WHERE workspace_id = ? AND zone_key = ? AND id = ? LIMIT 1").bind(membership.workspace_id, membership.zone_key, evidenceMatch[1]).first();
      if (!exists) return json({ error: "Case not found." }, 404, h);
      const result = await env.KNOWLEDGE_DB.prepare(
        "SELECT id, case_id, evidence_type, issuer, source_reference, source_url, issue_date, received_at, file_name, file_sha256, media_type, verification_status, verification_method, verifier_label, verification_note, verified_at, sensitivity, expiry_date, notes, created_at FROM pw_trade_evidence WHERE workspace_id = ? AND zone_key = ? AND case_id = ? ORDER BY created_at DESC LIMIT 200"
      ).bind(membership.workspace_id, membership.zone_key, evidenceMatch[1]).all();
      return json({ evidence: result.results || [] }, 200, h);
    }

    if (evidenceMatch && request.method === "POST") {
      if (!roleAllows(membership.role, "sales")) return json({ error: "Insufficient workspace role." }, 403, h);
      const exists = await env.KNOWLEDGE_DB.prepare("SELECT id FROM pw_trade_cases WHERE workspace_id = ? AND zone_key = ? AND id = ? LIMIT 1").bind(membership.workspace_id, membership.zone_key, evidenceMatch[1]).first();
      if (!exists) return json({ error: "Case not found." }, 404, h);
      const parsed = evidenceInput(input, membership.role);
      if (parsed.error) return json({ error: parsed.error }, 400, h);
      const id = crypto.randomUUID();
      const v = parsed.value;
      await env.KNOWLEDGE_DB.batch([
        env.KNOWLEDGE_DB.prepare("INSERT INTO pw_trade_evidence (id, workspace_id, zone_key, case_id, evidence_type, issuer, source_reference, source_url, issue_date, received_at, file_name, file_sha256, media_type, verification_status, verification_method, verifier_label, verification_note, verified_at, sensitivity, expiry_date, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(id, membership.workspace_id, membership.zone_key, evidenceMatch[1], v.evidenceType, v.issuer, v.sourceReference, v.sourceUrl, v.issueDate, v.receivedAt, v.fileName, v.fileSha256, v.mediaType, v.verificationStatus, v.verificationMethod, v.verifierLabel, v.verificationNote, v.verifiedAt, v.sensitivity, v.expiryDate, v.notes, identity.principal.subject),
        env.KNOWLEDGE_DB.prepare("INSERT INTO pw_trade_audit_events (id, workspace_id, zone_key, actor_subject, action, object_type, object_id, metadata_json) VALUES (?, ?, ?, ?, 'evidence.created', 'trade_evidence', ?, ?)")
          .bind(crypto.randomUUID(), membership.workspace_id, membership.zone_key, identity.principal.subject, id, JSON.stringify({ case_id: evidenceMatch[1], verification_status: v.verificationStatus }))
      ]);
      return json({ evidence: { id, case_id: evidenceMatch[1], ...v } }, 201, h);
    }
    return json({ error: "Method not allowed for this endpoint." }, 405, h);
  } catch {
    return json({ error: "Trade evidence operation failed. Check the reviewed staging migration." }, 503, h);
  }
}
