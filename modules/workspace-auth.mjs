const VALID_ROLES = new Set(["owner", "admin", "analyst", "sales", "viewer"]);
const ROLE_RANK = Object.freeze({ viewer: 1, sales: 2, analyst: 3, admin: 4, owner: 5 });

export async function listWorkspaceMemberships(env, principal) {
  if (!env?.KNOWLEDGE_DB || !principal?.subject || principal.provider !== "cloudflare_access") {
    throw new Error("Workspace identity or database unavailable");
  }
  const result = await env.KNOWLEDGE_DB.prepare(
    "SELECT w.id AS workspace_id, w.display_name, m.role " +
    "FROM pw_workspace_members m INNER JOIN pw_workspaces w ON w.id = m.workspace_id " +
    "WHERE m.identity_provider = ? AND m.member_subject = ? AND m.status = 'active' " +
    "ORDER BY w.display_name LIMIT 100"
  ).bind(principal.provider, principal.subject).all();
  return (result.results || []).filter(row =>
    typeof row.workspace_id === "string" && typeof row.display_name === "string" && VALID_ROLES.has(row.role)
  ).map(row => ({ id: row.workspace_id, name: row.display_name, role: row.role }));
}

/** Resolve a requested workspace only after matching the verified principal to active membership. */
export async function resolveWorkspaceMembership(env, principal, workspaceId) {
  if (typeof workspaceId !== "string" || !workspaceId || workspaceId.length > 128) return null;
  if (!env?.KNOWLEDGE_DB || !principal?.subject || principal.provider !== "cloudflare_access") {
    throw new Error("Workspace identity or database unavailable");
  }
  const row = await env.KNOWLEDGE_DB.prepare(
    "SELECT w.id AS workspace_id, w.display_name, m.role " +
    "FROM pw_workspace_members m INNER JOIN pw_workspaces w ON w.id = m.workspace_id " +
    "WHERE m.workspace_id = ? AND m.identity_provider = ? AND m.member_subject = ? AND m.status = 'active' LIMIT 1"
  ).bind(workspaceId, principal.provider, principal.subject).first();
  if (!row || !VALID_ROLES.has(row.role)) return null;
  return { id: row.workspace_id, name: row.display_name, role: row.role };
}

export function roleAllows(role, minimumRole) {
  return Number.isInteger(ROLE_RANK[role]) && Number.isInteger(ROLE_RANK[minimumRole]) &&
    ROLE_RANK[role] >= ROLE_RANK[minimumRole];
}

export function validWorkspaceRole(role) {
  return VALID_ROLES.has(role);
}
