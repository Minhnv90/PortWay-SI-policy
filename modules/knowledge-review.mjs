import { normalizeZoneKey } from "./portway-guardrails.mjs";
const clean = (value, max = 1000) => typeof value === "string" ? value.trim().slice(0, max) : "";

const eventMatches = (event, input) =>
  event.knowledge_id === input.id &&
  event.workspace_id === input.workspace_id &&
  event.reviewer_id === input.reviewer_id &&
  Number(event.review_version) === input.expected_version + 1 &&
  event.zone_key === input.zone_key &&
  event.transition_id === input.transition_id &&
  Number(event.record_version) === input.expected_version + 1 &&
  event.from_status === input.from_status &&
  event.to_status === input.to_status &&
  event.actor_id === input.reviewer_id &&
  event.action === input.event_action &&
  event.reason === input.reason &&
  Number(event.rag_enabled) === input.rag_enabled;

export async function transitionKnowledgeReview(env, input) {
  if (!env?.KNOWLEDGE_DB) return { kind: "unavailable" };
  const id = clean(input?.id, 120);
  const workspace_id = clean(input?.workspace_id, 128);
  const zone_key = normalizeZoneKey(input?.zone_key);
  const reviewer_id = clean(input?.reviewer_id, 256);
  const reviewer_provider = clean(input?.reviewer_provider, 64);
  const action = clean(input?.action, 20);
  const reason = clean(input?.reason, 1000);
  const expected_version = input?.expected_version;
  // Validate the original identifier before any bounded normalization. Truncating
  // first would let an overlong identifier alias a valid 128-character identifier.
  const transition_id = typeof input?.transition_id === "string" ? input.transition_id.trim() : "";
  if (!id || !workspace_id || !zone_key || !reviewer_id || reviewer_provider !== "cloudflare_access" ||
      !["approve", "reject", "revoke"].includes(action) ||
      !Number.isSafeInteger(expected_version) || expected_version < 1 ||
      expected_version >= Number.MAX_SAFE_INTEGER ||
      transition_id.length < 1 || transition_id.length > 128 ||
      !/^[A-Za-z0-9_-]+$/.test(transition_id)) return { kind: "invalid" };

  const from_status = { approve: "needs_review", reject: "needs_review", revoke: "approved" }[action];
  const to_status = { approve: "approved", reject: "rejected", revoke: "revoked" }[action];
  const event_action = { approve: "approved", reject: "rejected", revoke: "revoked" }[action];
  const rag_enabled = action === "approve" && input.rag_enabled === true ? 1 : 0;
  const eventInput = { id, workspace_id, zone_key, reviewer_id, transition_id, expected_version,
    from_status, to_status, event_action, reason, rag_enabled };

  const replay = async () => env.KNOWLEDGE_DB.prepare(
    "SELECT knowledge_id, workspace_id, zone_key, transition_id, record_version, review_version, reviewer_id, from_status, to_status, actor_id, action, reason, rag_enabled FROM pw_knowledge_review_events WHERE transition_id = ?"
  ).bind(transition_id).first();

  try {
    // Default-deny: the verified identity must be an active Workspace member
    // and hold an explicit reviewer grant for this exact active Zone.
    const authorization = await env.KNOWLEDGE_DB.prepare(
      "SELECT 1 AS allowed FROM pw_workspace_members wm " +
      "INNER JOIN pw_workspace_zones z ON z.workspace_id = wm.workspace_id " +
      "INNER JOIN pw_workspace_zone_reviewers zr ON zr.workspace_id = wm.workspace_id " +
      "AND zr.zone_key = z.zone_key AND zr.identity_provider = wm.identity_provider " +
      "AND zr.member_subject = wm.member_subject " +
      "WHERE wm.workspace_id = ? AND wm.identity_provider = ? AND wm.member_subject = ? " +
      "AND wm.status = 'active' AND z.zone_key = ? AND z.status = 'active' " +
      "AND zr.role = 'reviewer' AND zr.status = 'active' LIMIT 1"
    ).bind(workspace_id, reviewer_provider, reviewer_id, zone_key).first();
    if (!authorization) return { kind: "forbidden" };

    const prior = await replay();
    if (prior) return eventMatches(prior, eventInput)
      ? { kind: "reviewed", id, action, approval_status: to_status, rag_enabled: Boolean(rag_enabled), reviewer_id, record_version: prior.record_version, idempotent_replay: true }
      : { kind: "conflict" };

    const existing = await env.KNOWLEDGE_DB.prepare(
      "SELECT id, created_by, approval_status, review_version FROM portway_knowledge WHERE id = ? AND workspace_id = ? AND zone_key = ? LIMIT 1"
    ).bind(id, workspace_id, zone_key).first();
    if (!existing) return { kind: "not_found" };
    if (existing.created_by && existing.created_by === reviewer_id) return { kind: "self_approval" };
    if (Number(existing.review_version) !== expected_version || existing.approval_status !== from_status) return { kind: "conflict" };

    const now = clean(input.reviewed_at, 40) || new Date().toISOString();
    const eventId = crypto.randomUUID();
    const update = env.KNOWLEDGE_DB.prepare(
      "UPDATE portway_knowledge SET approval_status = ?, rag_enabled = ?, approved_by = ?, approved_at = ?, review_action = ?, reviewed_by = ?, reviewed_at = ?, review_reason = ?, review_version = review_version + 1, last_review_transition_id = ?, modified_at = CURRENT_TIMESTAMP WHERE id = ? AND workspace_id = ? AND zone_key = ? AND approval_status = ? AND review_version = ? AND EXISTS (SELECT 1 FROM pw_workspace_members wm INNER JOIN pw_workspace_zones z ON z.workspace_id = wm.workspace_id INNER JOIN pw_workspace_zone_reviewers zr ON zr.workspace_id = wm.workspace_id AND zr.zone_key = z.zone_key AND zr.identity_provider = wm.identity_provider AND zr.member_subject = wm.member_subject WHERE wm.workspace_id = ? AND wm.identity_provider = ? AND wm.member_subject = ? AND wm.status = 'active' AND z.zone_key = ? AND z.status = 'active' AND zr.role = 'reviewer' AND zr.status = 'active')"
    ).bind(to_status, rag_enabled, action === "approve" ? reviewer_id : null,
      action === "approve" ? now : null, action, reviewer_id, now, reason, transition_id,
      id, workspace_id, zone_key, from_status, expected_version,
      workspace_id, reviewer_provider, reviewer_id, zone_key);
    const insert = env.KNOWLEDGE_DB.prepare(
      "INSERT INTO pw_knowledge_review_events (id, knowledge_id, workspace_id, zone_key, actor_id, reviewer_id, review_version, action, reason, from_status, to_status, record_version, transition_id, rag_enabled) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM portway_knowledge WHERE id = ? AND workspace_id = ? AND zone_key = ? AND review_version = ? AND last_review_transition_id = ? AND approval_status = ?)"
    ).bind(eventId, id, workspace_id, zone_key, reviewer_id, reviewer_id, expected_version + 1,
      event_action, reason, from_status, to_status, expected_version + 1, transition_id, rag_enabled,
      id, workspace_id, zone_key, expected_version + 1, transition_id, to_status);
    const guard = env.KNOWLEDGE_DB.prepare(
      "INSERT INTO pw_knowledge_review_batch_guard (guard_id) VALUES (?)"
    ).bind(transition_id);

    const results = await env.KNOWLEDGE_DB.batch([update, insert, guard]);
    const changed = Number(results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0);
    const audited = Number(results?.[1]?.meta?.changes ?? results?.[1]?.changes ?? 0);
    if (changed !== 1 || audited !== 1) return { kind: "conflict" };
    return { kind: "reviewed", id, action, approval_status: to_status,
      rag_enabled: Boolean(rag_enabled), reviewer_id, record_version: expected_version + 1,
      idempotent_replay: false };
  } catch {
    // A duplicate transition ID or failed audit guard rolls back the whole D1 batch.
    try {
      const prior = await replay();
      if (prior) return eventMatches(prior, eventInput)
        ? { kind: "reviewed", id, action, approval_status: to_status, rag_enabled: Boolean(rag_enabled), reviewer_id, record_version: prior.record_version, idempotent_replay: true }
        : { kind: "conflict" };
      const current = await env.KNOWLEDGE_DB.prepare(
        "SELECT review_version, approval_status FROM portway_knowledge WHERE id = ? AND workspace_id = ? AND zone_key = ? LIMIT 1"
      ).bind(id, workspace_id, zone_key).first();
      if (current && (Number(current.review_version) !== expected_version || current.approval_status !== from_status)) return { kind: "conflict" };
    } catch { /* Keep the failure closed. */ }
    return { kind: "unavailable" };
  }
}
