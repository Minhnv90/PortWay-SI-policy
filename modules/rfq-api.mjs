import { verifyCloudflareAccess } from "./cloudflare-access.mjs";
import { resolveWorkspaceZone } from "./portway-guardrails.mjs";
import { roleAllows } from "./workspace-auth.mjs";

const noStore = { "Cache-Control": "no-store" };
const json = (body, status, headers) => Response.json(body, { status, headers: { ...headers, ...noStore } });
const clean = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";
const newId = () => crypto.randomUUID();
const amount = value => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
const fail = (message, status, headers) => json({ error: message }, status, headers);
const roles = Object.freeze({ read: "viewer", create: "sales", approve: "admin" });

async function parseBody(request, maxBytes = 24000) {
  if ((request.headers.get("Content-Type") || "").split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return { error: "JSON request required.", status: 415 };
  }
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
    const body = JSON.parse(raw);
    return body && typeof body === "object" && !Array.isArray(body)
      ? { body } : { error: "JSON object required.", status: 400 };
  } catch {
    return { error: "Invalid JSON.", status: 400 };
  }
}

export async function handleRfq(request, env, url, headers) {
  const path = url.pathname;
  const root = path === "/api/rfqs";
  const match = path.match(/^\/api\/rfqs\/([^/]+)(?:\/(approve|quotes))?$/);
  if (!root && !match) return null;
  const h = { ...headers, ...noStore };
  if (!["GET", "POST"].includes(request.method)) return fail("Method not allowed.", 405, h);

  const auth = await verifyCloudflareAccess(request, env);
  if (auth.kind === "missing" || auth.kind === "rejected") return fail("Cloudflare Access authentication required.", 401, h);
  if (auth.kind !== "verified") return fail("Enterprise identity verification unavailable.", 503, h);
  const db = env?.KNOWLEDGE_DB;
  if (!db) return fail("Workspace database unavailable.", 503, h);

  let body = null;
  if (request.method === "POST") {
    const parsed = await parseBody(request);
    if (parsed.error) return fail(parsed.error, parsed.status, h);
    body = parsed.body;
  }
  const workspaceId = clean(request.method === "POST" ? body.workspace_id : url.searchParams.get("workspace_id"), 128);
  const zoneKey = clean(request.method === "POST" ? body.zone_key : url.searchParams.get("zone_key"), 64);
  if (!workspaceId || !zoneKey) return fail("workspace_id and zone_key are required.", 400, h);

  let zone;
  try {
    zone = await resolveWorkspaceZone(env, auth.principal, workspaceId, zoneKey);
  } catch {
    return fail("Workspace zone authorization unavailable.", 503, h);
  }
  if (!zone) return fail("Active workspace zone membership required.", 403, h);

  const action = match?.[2] || null;
  const operation = root ? (request.method === "GET" ? "read" : "create")
    : action === "approve" ? "approve"
      : action === "quotes" ? (request.method === "GET" ? "read" : "create") : "read";
  if (!roleAllows(zone.role, roles[operation])) return fail("Insufficient workspace zone role.", 403, h);

  try {
    if (root && request.method === "GET") {
      const status = clean(url.searchParams.get("status"), 40);
      const result = await db.prepare(
        "SELECT id, reference_code, title, origin, destination, status, requested_pickup_at, response_due_at, created_at, updated_at FROM pw_rfqs WHERE workspace_id = ? AND zone_key = ? AND (? = '' OR status = ?) ORDER BY created_at DESC LIMIT 200"
      ).bind(workspaceId, zoneKey, status, status).all();
      return json({ rfqs: result.results || [] }, 200, h);
    }

    if (root && request.method === "POST") {
      const title = clean(body.title, 200);
      const origin = clean(body.origin, 200);
      const destination = clean(body.destination, 200);
      const items = Array.isArray(body.items) ? body.items : [];
      if (!title || !origin || !destination) return fail("title, origin and destination are required.", 400, h);
      if (items.length < 1 || items.length > 30) return fail("RFQ requires 1–30 line items.", 400, h);
      const normalized = items.map(item => ({
        service: clean(item?.service_category, 100),
        scope: clean(item?.scope_description, 1000),
        quantity: amount(item?.quantity),
        unit: clean(item?.quantity_unit, 40),
        required: clean(item?.required_by, 100),
        special: clean(item?.special_requirements, 1000)
      }));
      if (normalized.some(item => !item.service)) return fail("Each item requires service_category.", 400, h);

      const organizationId = clean(body.organization_id, 128);
      if (organizationId && !await db.prepare(
        "SELECT id FROM pw_organizations WHERE workspace_id = ? AND zone_key = ? AND id = ? LIMIT 1"
      ).bind(workspaceId, zoneKey, organizationId).first()) {
        return fail("Organization not found in this workspace zone.", 404, h);
      }
      const routeStudyId = clean(body.route_study_id, 128);
      if (routeStudyId && !await db.prepare(
        "SELECT id FROM pw_route_studies WHERE workspace_id = ? AND zone_key = ? AND id = ? LIMIT 1"
      ).bind(workspaceId, zoneKey, routeStudyId).first()) {
        return fail("Route study not found in this workspace zone.", 404, h);
      }

      const rfqId = newId();
      const referenceCode = clean(body.reference_code, 40) || "RFQ-" + rfqId.slice(0, 8).toUpperCase();
      const statements = [
        db.prepare(
          "INSERT INTO pw_rfqs (id, workspace_id, zone_key, route_study_id, organization_id, reference_code, title, cargo_description, origin, destination, equipment, quantity, quantity_unit, requested_pickup_at, response_due_at, status, created_by_subject) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)"
        ).bind(rfqId, workspaceId, zoneKey, routeStudyId || null, organizationId || null, referenceCode, title, clean(body.cargo_description, 1000), origin, destination, clean(body.equipment, 100), amount(body.quantity), clean(body.quantity_unit, 40), clean(body.requested_pickup_at, 40), clean(body.response_due_at, 40), auth.principal.subject),
        ...normalized.map(item => db.prepare(
          "INSERT INTO pw_rfq_items (id, workspace_id, zone_key, rfq_id, service_category, scope_description, quantity, quantity_unit, required_by, special_requirements) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(newId(), workspaceId, zoneKey, rfqId, item.service, item.scope, item.quantity, item.unit, item.required, item.special)),
        db.prepare(
          "INSERT INTO pw_audit_events (id, workspace_id, zone_key, actor_subject, action, object_type, object_id, outcome, details_json) VALUES (?, ?, ?, ?, 'rfq.create', 'rfq', ?, 'success', '{}')"
        ).bind(newId(), workspaceId, zoneKey, auth.principal.subject, rfqId)
      ];
      await db.batch(statements);
      return json({ rfq: { id: rfqId, reference_code: referenceCode, title, origin, destination, status: "draft", item_count: normalized.length, zone_key: zoneKey }, next_step: "Owner/admin review is required before external sending." }, 201, h);
    }

    const rfqId = decodeURIComponent(match[1]);
    const rfq = await db.prepare(
      "SELECT id, reference_code, title, origin, destination, status, requested_pickup_at, response_due_at FROM pw_rfqs WHERE workspace_id = ? AND zone_key = ? AND id = ? LIMIT 1"
    ).bind(workspaceId, zoneKey, rfqId).first();
    if (!rfq) return fail("RFQ not found in this workspace zone.", 404, h);

    if (action === "approve" && request.method === "POST") {
      if (!["draft", "ready_for_review"].includes(rfq.status)) return fail("Only draft or review-ready RFQs can be approved.", 409, h);
      const result = await db.batch([
        db.prepare(
          "UPDATE pw_rfqs SET status = 'approved_to_send', approved_by_subject = ?, approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE workspace_id = ? AND zone_key = ? AND id = ? AND status IN ('draft','ready_for_review')"
        ).bind(auth.principal.subject, workspaceId, zoneKey, rfqId),
        db.prepare(
          "INSERT INTO pw_audit_events (id, workspace_id, zone_key, actor_subject, action, object_type, object_id, outcome, details_json) SELECT ?, ?, ?, ?, 'rfq.approve', 'rfq', ?, 'success', '{}' WHERE changes() = 1"
        ).bind(newId(), workspaceId, zoneKey, auth.principal.subject, rfqId)
      ]);
      if (Number(result?.[0]?.meta?.changes ?? 0) !== 1) return fail("RFQ approval state changed; refresh before retrying.", 409, h);
      return json({ approved: true, rfq_id: rfqId, status: "approved_to_send", note: "Approval recorded only; no email or external dispatch was sent." }, 200, h);
    }

    if (action === "quotes") {
      if (request.method === "GET") {
        const result = await db.prepare(
          "SELECT id, provider_organization_id, provider_name, quote_reference, status, currency, subtotal, tax_amount, total_amount, transit_days_min, transit_days_max, validity_until, inclusions, exclusions, assumptions, received_at FROM pw_quotes WHERE workspace_id = ? AND zone_key = ? AND rfq_id = ? ORDER BY received_at DESC LIMIT 100"
        ).bind(workspaceId, zoneKey, rfqId).all();
        return json({ quotes: result.results || [] }, 200, h);
      }
      const providerId = clean(body.provider_organization_id, 128);
      const providerName = clean(body.provider_name, 200);
      const currency = (clean(body.currency, 3) || "VND").toUpperCase();
      const subtotal = amount(body.subtotal);
      const tax = amount(body.tax_amount);
      const total = amount(body.total_amount);
      if (!providerId && !providerName) return fail("provider_organization_id or provider_name is required.", 400, h);
      if (!/^[A-Z]{3}$/.test(currency)) return fail("currency must be a 3-letter code.", 400, h);
      if ([body.subtotal, body.tax_amount, body.total_amount].some(value => value !== undefined && value !== null && amount(value) === null)) {
        return fail("Quote amounts must be non-negative numbers.", 400, h);
      }
      if (providerId && !await db.prepare(
        "SELECT id FROM pw_organizations WHERE workspace_id = ? AND zone_key = ? AND id = ? LIMIT 1"
      ).bind(workspaceId, zoneKey, providerId).first()) {
        return fail("Provider organization not found in this workspace zone.", 404, h);
      }
      const quoteId = newId();
      await db.batch([
        db.prepare(
          "INSERT INTO pw_quotes (id, workspace_id, zone_key, rfq_id, provider_organization_id, provider_name, quote_reference, status, currency, subtotal, tax_amount, total_amount, transit_days_min, transit_days_max, validity_until, inclusions, exclusions, assumptions, source_document_ref) VALUES (?, ?, ?, ?, ?, ?, ?, 'received', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(quoteId, workspaceId, zoneKey, rfqId, providerId || null, providerName, clean(body.quote_reference, 80), currency, subtotal, tax, total, amount(body.transit_days_min), amount(body.transit_days_max), clean(body.validity_until, 40), clean(body.inclusions, 1500), clean(body.exclusions, 1500), clean(body.assumptions, 1500), clean(body.source_document_ref, 300)),
        db.prepare(
          "INSERT INTO pw_audit_events (id, workspace_id, zone_key, actor_subject, action, object_type, object_id, outcome, details_json) VALUES (?, ?, ?, ?, 'quote.create', 'quote', ?, 'success', '{}')"
        ).bind(newId(), workspaceId, zoneKey, auth.principal.subject, quoteId)
      ]);
      return json({ quote: { id: quoteId, rfq_id: rfqId, status: "received", currency, total_amount: total, zone_key: zoneKey } }, 201, h);
    }

    if (request.method === "GET") {
      const items = await db.prepare(
        "SELECT id, service_category, scope_description, quantity, quantity_unit, required_by, special_requirements FROM pw_rfq_items WHERE workspace_id = ? AND zone_key = ? AND rfq_id = ? ORDER BY created_at LIMIT 30"
      ).bind(workspaceId, zoneKey, rfqId).all();
      return json({ rfq, items: items.results || [] }, 200, h);
    }
    return fail("Method not allowed.", 405, h);
  } catch {
    return fail("RFQ/quote operation failed. Verify ordered staging migrations through 0007.", 503, h);
  }
}
