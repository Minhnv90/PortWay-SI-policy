import { verifyCloudflareAccess } from "./cloudflare-access.mjs";
import { resolveWorkspaceMembership, roleAllows } from "./workspace-auth.mjs";

const noStore = { "Cache-Control": "no-store" };
const json = (body, status, headers) => Response.json(body, { status, headers: { ...headers, ...noStore } });
const clean = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";
const id = () => crypto.randomUUID();

async function readJson(request, maxBytes = 8192) {
  const type = (request.headers.get("Content-Type") || "").split(";", 1)[0].trim().toLowerCase();
  if (type !== "application/json") return { error: "JSON request required.", status: 415 };
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) return { error: "Request too large.", status: 413 };
  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "JSON object required.", status: 400 };
    return { body };
  } catch {
    return { error: "Invalid JSON request.", status: 400 };
  }
}

async function audit(db, workspaceId, subject, action, objectType, objectId) {
  await db.prepare(
    "INSERT INTO pw_audit_events (id, workspace_id, actor_subject, action, object_type, object_id, outcome, details_json) VALUES (?, ?, ?, ?, ?, ?, 'success', '{}')"
  ).bind(id(), workspaceId, subject, action, objectType, objectId).run();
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

  let workspaceId = clean(url.searchParams.get("workspace_id"), 128);
  let input = null;
  if (request.method === "POST") {
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status, h);
    input = parsed.body;
    workspaceId = clean(input.workspace_id, 128);
  }
  if (!workspaceId) return json({ error: "workspace_id is required." }, 400, h);

  let membership;
  try {
    membership = await resolveWorkspaceMembership(env, auth.principal, workspaceId);
  } catch {
    return json({ error: "Workspace authorization unavailable." }, 503, h);
  }
  if (!membership) return json({ error: "Workspace membership required." }, 403, h);

  const minimumRole = request.method === "GET" ? "viewer" : "sales";
  if (!roleAllows(membership.role, minimumRole)) return json({ error: "Insufficient workspace role." }, 403, h);

  try {
    if (isOrganizations && request.method === "GET") {
      const result = await env.KNOWLEDGE_DB.prepare(
        "SELECT id, legal_name, trading_name, enterprise_id, website, public_business_email, public_switchboard, registered_address, operating_areas, service_categories, source_url, source_checked_at, verification_status, notes, created_at, updated_at FROM pw_organizations WHERE workspace_id = ? ORDER BY legal_name LIMIT 200"
      ).bind(workspaceId).all();
      return json({ organizations: result.results || [] }, 200, h);
    }
    if (isLeads && request.method === "GET") {
      const result = await env.KNOWLEDGE_DB.prepare(
        "SELECT l.id, l.organization_id, o.legal_name AS organization_name, l.target_service, l.target_lane, l.fit_score, l.fit_rationale, l.buying_signal, l.status, l.next_action, l.owner_member_subject, l.last_contacted_at, l.opt_out_at, l.created_at, l.updated_at FROM pw_lead_opportunities l INNER JOIN pw_organizations o ON o.workspace_id = l.workspace_id AND o.id = l.organization_id WHERE l.workspace_id = ? ORDER BY l.fit_score DESC, l.updated_at DESC LIMIT 200"
      ).bind(workspaceId).all();
      return json({ leads: result.results || [] }, 200, h);
    }

    if (isOrganizations) {
      const legalName = clean(input.legal_name, 200);
      if (!legalName) return json({ error: "legal_name is required." }, 400, h);
      const organizationId = id();
      const values = [
        organizationId, workspaceId, legalName, clean(input.trading_name, 200),
        clean(input.enterprise_id, 40), clean(input.website, 300),
        clean(input.public_business_email, 320), clean(input.public_switchboard, 80),
        clean(input.registered_address, 300), clean(input.operating_areas, 500),
        clean(input.service_categories, 500), clean(input.source_url, 1000),
        clean(input.source_checked_at, 40), "unverified", clean(input.notes, 2000)
      ];
      await env.KNOWLEDGE_DB.batch([
        env.KNOWLEDGE_DB.prepare(
          "INSERT INTO pw_organizations (id, workspace_id, legal_name, trading_name, enterprise_id, website, public_business_email, public_switchboard, registered_address, operating_areas, service_categories, source_url, source_checked_at, verification_status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(...values),
        env.KNOWLEDGE_DB.prepare(
          "INSERT INTO pw_audit_events (id, workspace_id, actor_subject, action, object_type, object_id, outcome, details_json) VALUES (?, ?, ?, 'organization.create', 'organization', ?, 'success', '{}')"
        ).bind(id(), workspaceId, auth.principal.subject, organizationId)
      ]);
      return json({ organization: { id: organizationId, legal_name: legalName, verification_status: "unverified" } }, 201, h);
    }

    const organizationId = clean(input.organization_id, 128);
    const targetService = clean(input.target_service, 300);
    if (!organizationId || !targetService) return json({ error: "organization_id and target_service are required." }, 400, h);
    const organization = await env.KNOWLEDGE_DB.prepare(
      "SELECT id FROM pw_organizations WHERE workspace_id = ? AND id = ? LIMIT 1"
    ).bind(workspaceId, organizationId).first();
    if (!organization) return json({ error: "Organization not found in this workspace." }, 404, h);
    const fitScore = Number.isInteger(input.fit_score) ? Math.max(0, Math.min(100, input.fit_score)) : 0;
    const leadId = id();
    await env.KNOWLEDGE_DB.batch([
      env.KNOWLEDGE_DB.prepare(
        "INSERT INTO pw_lead_opportunities (id, workspace_id, organization_id, target_service, target_lane, fit_score, fit_rationale, buying_signal, status, next_action, owner_member_subject) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'discovered', ?, ?)"
      ).bind(leadId, workspaceId, organizationId, targetService, clean(input.target_lane, 300), fitScore, clean(input.fit_rationale, 2000), clean(input.buying_signal, 1000), clean(input.next_action, 1000), auth.principal.subject),
      env.KNOWLEDGE_DB.prepare(
        "INSERT INTO pw_audit_events (id, workspace_id, actor_subject, action, object_type, object_id, outcome, details_json) VALUES (?, ?, ?, 'lead.create', 'lead', ?, 'success', '{}')"
      ).bind(id(), workspaceId, auth.principal.subject, leadId)
    ]);
    return json({ lead: { id: leadId, organization_id: organizationId, target_service: targetService, fit_score: fitScore, status: "discovered" } }, 201, h);
  } catch {
    return json({ error: "Workspace CRM operation failed. Check staging migration 0002 and 0003." }, 503, h);
  }
}
