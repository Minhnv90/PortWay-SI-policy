import { verifyCloudflareAccess } from "./cloudflare-access.mjs";
import { resolveWorkspaceZone } from "./portway-guardrails.mjs";
import { roleAllows } from "./workspace-auth.mjs";

const noStore = { "Cache-Control": "no-store" };
const json = (body, status, headers) => Response.json(body, { status, headers: { ...headers, ...noStore } });
const clean = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";
const id = () => crypto.randomUUID();

async function readJson(request, maxBytes = 8192) {
  const type = (request.headers.get("Content-Type") || "").split(";", 1)[0].trim().toLowerCase();
  if (type !== "application/json") return { error: "JSON request required.", status: 415 };
  const declaredLength = request.headers.get("Content-Length");
  if (declaredLength && /^\\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    return { error: "Request too large.", status: 413 };
  }
  const reader = request.body?.getReader();
  if (!reader) return { error: "Invalid JSON request.", status: 400 };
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
    const body = JSON.parse(raw);
    return body && typeof body === "object" && !Array.isArray(body)
      ? { body } : { error: "JSON object required.", status: 400 };
  } catch {
    return { error: "Invalid JSON request.", status: 400 };
  }
}

export async function handleWorkspaceCrm(request, env, url, headers) {
  const path = url.pathname;
  const isOrganizations = path === "/api/organizations";
  const isLeads = path === "/api/leads";
  if (!isOrganizations && !isLeads) return null;
  const h = { ...headers, ...noStore };
  if (request.method !== "GET" && request.method !== "POST") return json({ error: "Method not allowed." }, 405, h);

  const auth = await verifyCloudflareAccess(request, env);
  if (auth.kind === "missing" || auth.kind === "rejected") return json({ error: "Cloudflare Access authentication required." }, 401, h);
  if (auth.kind !== "verified") return json({ error: "Enterprise identity verification unavailable." }, 503, h);
  if (!env?.KNOWLEDGE_DB) return json({ error: "Workspace database unavailable." }, 503, h);

  let workspaceId;
  let zoneKey;
  let input = null;
  if (request.method === "POST") {
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status, h);
    input = parsed.body;
    workspaceId = clean(input.workspace_id, 128);
    zoneKey = clean(input.zone_key, 64);
  } else {
    workspaceId = clean(url.searchParams.get("workspace_id"), 128);
    zoneKey = clean(url.searchParams.get("zone_key"), 64);
  }
  if (!workspaceId || !zoneKey) return json({ error: "workspace_id and zone_key are required." }, 400, h);

  let zone;
  try {
    zone = await resolveWorkspaceZone(env, auth.principal, workspaceId, zoneKey);
  } catch {
    return json({ error: "Workspace zone authorization unavailable." }, 503, h);
  }
  if (!zone) return json({ error: "Active workspace zone membership required." }, 403, h);
  if (!roleAllows(zone.role, request.method === "GET" ? "viewer" : "sales")) {
    return json({ error: "Insufficient workspace zone role." }, 403, h);
  }

  const db = env.KNOWLEDGE_DB;
  try {
    if (isOrganizations && request.method === "GET") {
      const result = await db.prepare(
        "SELECT id, legal_name, trading_name, enterprise_id, website, public_business_email, public_switchboard, registered_address, operating_areas, service_categories, source_url, source_checked_at, verification_status, notes, created_at, updated_at FROM pw_organizations WHERE workspace_id = ? AND zone_key = ? ORDER BY legal_name LIMIT 200"
      ).bind(workspaceId, zoneKey).all();
      return json({ organizations: result.results || [] }, 200, h);
    }
    if (isLeads && request.method === "GET") {
      const result = await db.prepare(
        "SELECT l.id, l.organization_id, o.legal_name AS organization_name, l.target_service, l.target_lane, l.fit_score, l.fit_rationale, l.buying_signal, l.status, l.next_action, l.owner_member_subject, l.last_contacted_at, l.opt_out_at, l.created_at, l.updated_at FROM pw_lead_opportunities l INNER JOIN pw_organizations o ON o.workspace_id = l.workspace_id AND o.zone_key = l.zone_key AND o.id = l.organization_id WHERE l.workspace_id = ? AND l.zone_key = ? ORDER BY l.fit_score DESC, l.updated_at DESC LIMIT 200"
      ).bind(workspaceId, zoneKey).all();
      return json({ leads: result.results || [] }, 200, h);
    }

    if (isOrganizations) {
      const legalName = clean(input.legal_name, 200);
      if (!legalName) return json({ error: "legal_name is required." }, 400, h);
      const organizationId = id();
      await db.batch([
        db.prepare(
          "INSERT INTO pw_organizations (id, workspace_id, zone_key, legal_name, trading_name, enterprise_id, website, public_business_email, public_switchboard, registered_address, operating_areas, service_categories, source_url, source_checked_at, verification_status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(
          organizationId, workspaceId, zoneKey, legalName, clean(input.trading_name, 200),
          clean(input.enterprise_id, 40), clean(input.website, 300),
          clean(input.public_business_email, 320), clean(input.public_switchboard, 80),
          clean(input.registered_address, 300), clean(input.operating_areas, 500),
          clean(input.service_categories, 500), clean(input.source_url, 1000),
          clean(input.source_checked_at, 40), "unverified", clean(input.notes, 2000)
        ),
        db.prepare(
          "INSERT INTO pw_audit_events (id, workspace_id, zone_key, actor_subject, action, object_type, object_id, outcome, details_json) VALUES (?, ?, ?, ?, 'organization.create', 'organization', ?, 'success', '{}')"
        ).bind(id(), workspaceId, zoneKey, auth.principal.subject, organizationId)
      ]);
      return json({ organization: { id: organizationId, legal_name: legalName, verification_status: "unverified", zone_key: zoneKey } }, 201, h);
    }

    const organizationId = clean(input.organization_id, 128);
    const targetService = clean(input.target_service, 300);
    if (!organizationId || !targetService) return json({ error: "organization_id and target_service are required." }, 400, h);
    const organization = await db.prepare(
      "SELECT id FROM pw_organizations WHERE workspace_id = ? AND zone_key = ? AND id = ? LIMIT 1"
    ).bind(workspaceId, zoneKey, organizationId).first();
    if (!organization) return json({ error: "Organization not found in this workspace zone." }, 404, h);
    const fitScore = Number.isInteger(input.fit_score) ? Math.max(0, Math.min(100, input.fit_score)) : 0;
    const leadId = id();
    await db.batch([
      db.prepare(
        "INSERT INTO pw_lead_opportunities (id, workspace_id, zone_key, organization_id, target_service, target_lane, fit_score, fit_rationale, buying_signal, status, next_action, owner_member_subject) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'discovered', ?, ?)"
      ).bind(leadId, workspaceId, zoneKey, organizationId, targetService, clean(input.target_lane, 300), fitScore, clean(input.fit_rationale, 2000), clean(input.buying_signal, 1000), clean(input.next_action, 1000), auth.principal.subject),
      db.prepare(
        "INSERT INTO pw_audit_events (id, workspace_id, zone_key, actor_subject, action, object_type, object_id, outcome, details_json) VALUES (?, ?, ?, ?, 'lead.create', 'lead', ?, 'success', '{}')"
      ).bind(id(), workspaceId, zoneKey, auth.principal.subject, leadId)
    ]);
    return json({ lead: { id: leadId, organization_id: organizationId, target_service: targetService, fit_score: fitScore, status: "discovered", zone_key: zoneKey } }, 201, h);
  } catch {
    return json({ error: "Workspace CRM operation failed. Verify the ordered staging migrations through 0007." }, 503, h);
  }
}
