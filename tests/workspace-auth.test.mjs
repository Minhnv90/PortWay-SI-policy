import test from "node:test";
import assert from "node:assert/strict";
import { listWorkspaceMemberships, resolveWorkspaceMembership, roleAllows } from "../modules/workspace-auth.mjs";

function fakeDb(rows) {
  return { prepare(sql) {
    return { bind(...args) {
      return {
        all: async () => ({ results: rows.filter(row => row.identity_provider === args[0] && row.member_subject === args[1] && row.status === "active") }),
        first: async () => rows.find(row => row.workspace_id === args[0] && row.identity_provider === args[1] && row.member_subject === args[2] && row.status === "active") || null
      };
    }};
  }};
}
const rows = [
  { workspace_id: "team-a", display_name: "Team A", role: "owner", identity_provider: "cloudflare_access", member_subject: "sub-a", status: "active" },
  { workspace_id: "team-b", display_name: "Team B", role: "viewer", identity_provider: "cloudflare_access", member_subject: "sub-b", status: "active" },
  { workspace_id: "team-c", display_name: "Team C", role: "admin", identity_provider: "cloudflare_access", member_subject: "sub-a", status: "revoked" }
];

test("lists only active memberships belonging to the verified subject", async () => {
  const result = await listWorkspaceMemberships({ KNOWLEDGE_DB: fakeDb(rows) }, { provider: "cloudflare_access", subject: "sub-a" });
  assert.deepEqual(result, [{ id: "team-a", name: "Team A", role: "owner" }]);
});

test("rejects cross-tenant workspace selection", async () => {
  const env = { KNOWLEDGE_DB: fakeDb(rows) };
  assert.equal(await resolveWorkspaceMembership(env, { provider: "cloudflare_access", subject: "sub-a" }, "team-b"), null);
  assert.equal(await resolveWorkspaceMembership(env, { provider: "cloudflare_access", subject: "sub-a" }, "team-a") instanceof Object, true);
});

test("enforces role hierarchy", () => {
  assert.equal(roleAllows("viewer", "sales"), false);
  assert.equal(roleAllows("sales", "viewer"), true);
  assert.equal(roleAllows("admin", "analyst"), true);
  assert.equal(roleAllows("unknown", "viewer"), false);
});


test("rejects missing, malformed and non-Cloudflare principals", async () => {
  const env = { KNOWLEDGE_DB: fakeDb(rows) };
  await assert.rejects(listWorkspaceMemberships(env, null), /Workspace identity or database unavailable/);
  await assert.rejects(listWorkspaceMemberships(env, { provider: "pi", subject: "sub-a" }), /Workspace identity or database unavailable/);
  await assert.rejects(listWorkspaceMemberships(env, { provider: "cloudflare_access", subject: "" }), /Workspace identity or database unavailable/);
  assert.equal(await resolveWorkspaceMembership(env, { provider: "cloudflare_access", subject: "sub-a" }, ""), null);
  assert.equal(await resolveWorkspaceMembership(env, { provider: "cloudflare_access", subject: "sub-a" }, "x".repeat(129)), null);
});

test("does not expose memberships for revoked identities", async () => {
  const revokedOnly = rows.filter(row => row.status === "revoked");
  const env = { KNOWLEDGE_DB: fakeDb(revokedOnly) };
  assert.deepEqual(await listWorkspaceMemberships(env, { provider: "cloudflare_access", subject: "sub-a" }), []);
  assert.equal(await resolveWorkspaceMembership(env, { provider: "cloudflare_access", subject: "sub-a" }, "team-c"), null);
});
