import { normalizeZoneKey } from "./portway-guardrails.mjs";
const clean = (value, max = 1000) => typeof value === "string" ? value.trim().slice(0,max) : "";

export async function transitionKnowledgeReview(env, input) {
  if (!env?.KNOWLEDGE_DB) return { kind: "unavailable" };
  const id=clean(input?.id,120), workspaceId=clean(input?.workspace_id,128), zoneKey=normalizeZoneKey(input?.zone_key);
  const reviewerId=clean(input?.reviewer_id,256), action=clean(input?.action,20), reason=clean(input?.reason,1000);
  if (!id || !workspaceId || !zoneKey || !reviewerId || !["approve","reject","revoke"].includes(action)) return { kind:"invalid" };
  const existing=await env.KNOWLEDGE_DB.prepare(
    "SELECT id,created_by,approval_status FROM portway_knowledge WHERE id=? AND workspace_id=? AND zone_key=? LIMIT 1"
  ).bind(id,workspaceId,zoneKey).first();
  if(!existing)return{kind:"not_found"};
  if(existing.created_by && existing.created_by===reviewerId)return{kind:"self_approval"};
  const fromStatus = { approve: "needs_review", reject: "needs_review", revoke: "approved" }[action];
  const status = { approve: "approved", reject: "rejected", revoke: "revoked" }[action];
  if (existing.approval_status !== fromStatus) return { kind: "conflict" };
  const approved = action === "approve";
  const ragEnabled=approved && input.rag_enabled===true ? 1 : 0;
  const eventAction=action==="approve"?"approved":action==="reject"?"rejected":"revoked";
  const now=clean(input.reviewed_at,40)||new Date().toISOString();
  const statements=[
    env.KNOWLEDGE_DB.prepare(
      "UPDATE portway_knowledge SET approval_status=?,rag_enabled=?,approved_by=?,approved_at=?,review_action=?,reviewed_by=?,reviewed_at=?,review_reason=?,modified_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND zone_key=? AND approval_status=?"
    ).bind(status,ragEnabled,approved?reviewerId:null,approved?now:null,action,reviewerId,now,reason,id,workspaceId,zoneKey,existing.approval_status),
    env.KNOWLEDGE_DB.prepare(
      "INSERT INTO pw_knowledge_review_events (id,knowledge_id,workspace_id,zone_key,actor_id,action,reason) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM portway_knowledge WHERE id=? AND workspace_id=? AND zone_key=? AND reviewed_by=? AND reviewed_at=? AND review_action=?)"
    ).bind(crypto.randomUUID(),id,workspaceId,zoneKey,reviewerId,eventAction,reason,id,workspaceId,zoneKey,reviewerId,now,action)
  ];
  const results=await env.KNOWLEDGE_DB.batch(statements);
  const changed=Number(results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0);
  const audited=Number(results?.[1]?.meta?.changes ?? results?.[1]?.changes ?? 0);
  if(changed!==1 || audited!==1)return{kind:"conflict"};
  return{kind:"reviewed",id,action,approval_status:status,rag_enabled:Boolean(ragEnabled),reviewer_id:reviewerId,reviewed_at:now};
}
