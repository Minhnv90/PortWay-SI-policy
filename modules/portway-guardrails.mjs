const ZONE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const VALID_ROLES = new Set(["owner","admin","analyst","sales","viewer"]);

export function normalizeZoneKey(value) {
  if (typeof value !== "string") return null;
  const zone = value.trim().toLowerCase();
  return ZONE_PATTERN.test(zone) ? zone : null;
}

export async function resolveWorkspaceZone(env, principal, workspaceId, zoneKey) {
  const zone = normalizeZoneKey(zoneKey);
  if (!zone || typeof workspaceId !== "string" || !workspaceId || workspaceId.length > 128 ||
      !env?.KNOWLEDGE_DB || !principal?.subject || principal.provider !== "cloudflare_access") return null;
  const row = await env.KNOWLEDGE_DB.prepare(
    "SELECT z.workspace_id, z.zone_key, z.display_name, m.role " +
    "FROM pw_workspace_zones z INNER JOIN pw_workspace_zone_members m " +
    "ON m.workspace_id=z.workspace_id AND m.zone_key=z.zone_key " +
    "INNER JOIN pw_workspace_members wm ON wm.workspace_id=m.workspace_id AND wm.identity_provider=m.identity_provider AND wm.member_subject=m.member_subject " +
    "WHERE z.workspace_id=? AND z.zone_key=? AND z.status='active' " +
    "AND m.identity_provider=? AND m.member_subject=? AND m.status='active' AND wm.status='active' AND wm.role=m.role LIMIT 1"
  ).bind(workspaceId, zone, principal.provider, principal.subject).first();
  if (!row || !VALID_ROLES.has(row.role)) return null;
  return { workspace_id: row.workspace_id, zone_key: row.zone_key, name: row.display_name, role: row.role };
}

export function piEnvironment(env, origin) {
  const network = env?.PI_APP_NETWORK;
  const appId = env?.PI_APP_ID;
  const allowedOrigin = env?.PI_APP_ORIGIN;
  if (!["testnet","mainnet"].includes(network) || typeof appId !== "string" || !appId.trim() ||
      typeof allowedOrigin !== "string" || !allowedOrigin.trim()) return { kind: "misconfigured" };
  let actual;
  try { actual = new URL(origin || "").origin; } catch { return { kind: "origin_mismatch" }; }
  let expected;
  try { expected = new URL(allowedOrigin).origin; } catch { return { kind: "misconfigured" }; }
  if (actual !== expected) return { kind: "origin_mismatch" };
  return { kind: "configured", network, appId, sandbox: network === "testnet" };
}

const ADVICE_PATTERNS = [
  /(?:tư vấn|có nên|nên|recommend|should i|what should i|buy or sell|mua hay bán|có nên mua|có nên bán).{0,90}(?:đầu tư|mua|bán|token|coin|crypto|cổ phiếu|trái phiếu|roi|lợi nhuận|invest)/iu,
  /(?:buy|sell|invest|investment advice).{0,90}(?:token|stock|bond|coin|crypto|rwa|asset)/iu,
  /(?:which|what).{0,50}(?:token|stock|bond|coin|crypto|rwa|asset).{0,50}(?:buy|sell|invest|recommend|should)/iu
];
const LEGAL_ADVICE = /(?:tư vấn|hãy|có nên|nên|recommend|should i|advise|advice|draft|write|review|interpret|is it legal|can i).{0,70}(?:pháp lý|luật|kiện|hợp đồng|giấy phép|legal|law|contract|license)/iu;
const RWA_ADVICE = /(?:tư vấn|hãy|có nên|nên|recommend|should i|advise|advice|buy|sell|invest).{0,70}(?:rwa|token hóa|tài sản số|tokenized asset)|(?:which|what).{0,50}(?:rwa|tokenized asset).{0,50}(?:buy|sell|invest|recommend|should)/iu;
export function classifyAdviceRequest(question) {
  const value = typeof question === "string" ? question.trim() : "";
  if (!value) return { blocked: false, category: null };
  if (LEGAL_ADVICE.test(value)) return { blocked: true, category: "legal_advice" };
  if (RWA_ADVICE.test(value)) return { blocked: true, category: "rwa_advice" };
  if (ADVICE_PATTERNS.some(pattern => pattern.test(value))) return { blocked: true, category: "investment_advice" };
  return { blocked: false, category: null };
}
