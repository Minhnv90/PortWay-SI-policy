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
    "WHERE z.workspace_id=? AND z.zone_key=? AND z.status='active' " +
    "AND m.identity_provider=? AND m.member_subject=? AND m.status='active' LIMIT 1"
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
  /(?:n[eê]n|c[oó] n[eê]n|mua|b[aá]n|r[oó]t v[oó]n|xu[oố]ng ti[eề]n|ph[aâ]n b[oổ]|t[ií]n d[uụ]ng|l[aã]i su[aấ]t|roi|đ[aầ]u t[uư])/iu,
  /(?:tư v[aấ]n|h[aã]y|c[oó] n[eê]n|n[eê]n|recommend|should i|buy|sell|invest|investment advice)/iu
];
const LEGAL_ADVICE = /(?:tư v[aấ]n|h[aã]y|c[oó] n[eê]n|n[eê]n|recommend|should i).{0,50}(?:ph[aá]p l[yý]|lu[aậ]t|ki[eệ]n|h[oợ]p đ[oồ]ng|gi[aấ]y ph[eé]p)/iu;
const RWA_ADVICE = /(?:tư v[aấ]n|h[aã]y|c[oó] n[eê]n|n[eê]n|recommend|should i).{0,70}(?:rwa|token h[oó]a|t[aà]i s[aả]n s[oố])/iu;

export function classifyAdviceRequest(question) {
  const value = typeof question === "string" ? question.trim() : "";
  if (!value) return { blocked: false, category: null };
  if (LEGAL_ADVICE.test(value)) return { blocked: true, category: "legal_advice" };
  if (RWA_ADVICE.test(value)) return { blocked: true, category: "rwa_advice" };
  if (ADVICE_PATTERNS.some(pattern => pattern.test(value))) return { blocked: true, category: "investment_advice" };
  return { blocked: false, category: null };
}
