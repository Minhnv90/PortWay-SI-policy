import { normalizeZoneKey } from "./portway-guardrails.mjs";
const clean = (value, max = 1000) => typeof value === "string" ? value.trim().slice(0,max) : "";
const TRANSITION_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export async function transitionKnowledgeReview(env, input) {
  if (!env?.KNOWLEDGE_DB) return { kind: "unavailable" };
  const id=clean(input?.id,120), workspaceId=clean(input?.workspace_id,128), zoneKey=normalizeZoneKey(input?.zone_key);
  const reviewerId=clean(input?.reviewer_id,256), action=clean(input?.action,20), reason=clean(input?.reason,1000);
  const expectedVersion=input?.expected_version;
  const transitionId=typeof input?.transition_id==="string" ? input.transition_id.trim() : "";
  if (!id || !workspaceId || !zoneKey || !reviewerId || !["approve","reject","revoke"].includes(action) ||
      !Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || !TRANSITION_PATTERN.test(transitionId)) return { kind:"invalid" };

  const approved = action === "approve";
  const ragEnabled=approved && input.rag_enabled===true ? 1 : 0;
  // Resolve an exact replay before checking the current version. The audit row
  // persists every immutable transition field, including the RAG decision.
  const prior=await env.KNOWLEDGE_DB.prepare(
    "SELECT knowledge_id,workspace_id,zone_key,actor_id,action,reason,record_version,rag_enabled FROM pw_knowledge_review_events WHERE transition_id=? LIMIT 1"
  ).bind(transitionId).first();
  if(prior) {
    const matches=prior.knowledge_id===id && prior.workspace_id===workspaceId && prior.zone_key===zoneKey &&
      prior.actor_id===reviewerId && prior.action===(action==="approve"?"approved":action==="reject"?"rejected":"revoked") &&
      prior.reason===reason && Number(prior.record_version)===expectedVersion+1 &&
      Number(prior.rag_enabled)===ragEnabled;
    return matches ? {kind:"reviewed",id,action,approval_status:action==="approve"?"approved":action==="reject"?"rejected":"revoked",record_version:expectedVersion+1,rag_enabled:Boolean(ragEnabled),idempotent_replay:true}
      : {kind:"conflict"};
  }

  const existing=await env.KNOWLEDGE_DB.prepare(
    "SELECT id,created_by,approval_status,version,last_transition_id FROM portway_knowledge WHERE id=? AND workspace_id=? AND zone_key=? LIMIT 1"
  ).bind(id,workspaceId,zoneKey).first();
  if(!existing)return{kind:"not_found"};
  if(existing.created_by && existing.created_by===reviewerId)return{kind:"self_approval"};
  if(Number(existing.version)!==expectedVersion)return{kind:"conflict"};
  const fromStatus = { approve: "needs_review", reject: "needs_review", revoke: "approved" }[action];
  const status = { approve: "approved", reject: "rejected", revoke: "revoked" }[action];
  if (existing.approval_status !== fromStatus) return { kind: "conflict" };
  const eventAction=action==="approve"?"approved":action==="reject"?"rejected":"revoked";
  const now=clean(input.reviewed_at,40)||new Date().toISOString();
  const nextVersion=expectedVersion+1;
  const statements=[
    env.KNOWLEDGE_DB.prepare(
      "UPDATE portway_knowledge SET approval_status=?,rag_enabled=?,approved_by=?,approved_at=?,review_action=?,reviewed_by=?,reviewed_at=?,review_reason=?,version=?,last_transition_id=?,modified_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND zone_key=? AND approval_status=? AND version=?"
    ).bind(status,ragEnabled,approved?reviewerId:null,approved?now:null,action,reviewerId,now,reason,nextVersion,transitionId,id,workspaceId,zoneKey,existing.approval_status,expectedVersion),
    env.KNOWLEDGE_DB.prepare(
      "INSERT INTO pw_knowledge_review_events (id,knowledge_id,workspace_id,zone_key,actor_id,action,reason,transition_id,record_version,rag_enabled) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM portway_knowledge WHERE id=? AND workspace_id=? AND zone_key=? AND reviewed_by=? AND reviewed_at=? AND review_action=? AND version=? AND last_transition_id=?)"
    ).bind(crypto.randomUUID(),id,workspaceId,zoneKey,reviewerId,eventAction,reason,transitionId,nextVersion,ragEnabled,id,workspaceId,zoneKey,reviewerId,now,action,nextVersion,transitionId)
  ];
  const results=await env.KNOWLEDGE_DB.batch(statements);
  const changed=Number(results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0);
  const audited=Number(results?.[1]?.meta?.changes ?? results?.[1]?.changes ?? 0);
  if(changed!==1 || audited!==1)return{kind:"conflict"};
  return{kind:"reviewed",id,action,approval_status:status,record_version:nextVersion,rag_enabled:Boolean(ragEnabled),reviewer_id:reviewerId,reviewed_at:now,idempotent_replay:false};
}
