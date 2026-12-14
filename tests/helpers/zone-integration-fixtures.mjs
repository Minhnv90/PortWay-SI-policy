import { webcrypto } from "node:crypto";

export const env = { ACCESS_ISSUER: "https://zone-integration.cloudflareaccess.com", ACCESS_AUD: "zone-integration-audience" };
const pair = await webcrypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1,0,1]), hash: "SHA-256" },
  true, ["sign", "verify"]
);
const jwk = await webcrypto.subtle.exportKey("jwk", pair.publicKey);
Object.assign(jwk, { kid: "zone-integration-key", alg: "RS256", use: "sig" });
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
export async function token(subject = "zone-user") {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "RS256", typ: "JWT", kid: jwk.kid });
  const payload = b64({ iss: env.ACCESS_ISSUER, aud: env.ACCESS_AUD, sub: subject, exp: now + 300, nbf: now - 5 });
  const input = head + "." + payload;
  const signature = await webcrypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(input));
  return input + "." + Buffer.from(signature).toString("base64url");
}
export async function withIdentity(fn) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ keys: [jwk] });
  try { return await fn(); } finally { globalThis.fetch = original; }
}
export const headers = assertion => ({
  Origin: "https://example.test",
  ...(assertion ? { "Cf-Access-Jwt-Assertion": assertion } : {})
});
export function fakeDb({ zoneAllowed = true, role = "owner", organization = true, route = true, rfq = true } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...params) {
          const expected = (sql.match(/\?/g) || []).length;
          if (expected !== params.length) throw new Error("SQL placeholder/bind mismatch: " + expected + " vs " + params.length + " :: " + sql);
          calls.push({ sql, params });
          return {
            async first() {
              if (sql.includes("FROM pw_workspace_zones z INNER JOIN pw_workspace_zone_members")) {
                return zoneAllowed && params[0] === "workspace-a" && params[1] === "zone-a"
                  ? { workspace_id: "workspace-a", zone_key: "zone-a", role } : null;
              }
              if (sql.includes("FROM pw_organizations")) {
                return organization && params.includes("workspace-a") && params.includes("zone-a") && params.includes("org-a")
                  ? { id: "org-a" } : null;
              }
              if (sql.includes("FROM pw_route_studies")) {
                return route && params.includes("workspace-a") && params.includes("zone-a") && params.includes("route-a")
                  ? { id: "route-a" } : null;
              }
              if (sql.includes("FROM pw_rfqs")) {
                return rfq && params.includes("workspace-a") && params.includes("zone-a") && params.includes("rfq-a")
                  ? { id: "rfq-a", reference_code: "RFQ-A", title: "Test shipment", origin: "A", destination: "B", status: "draft" } : null;
              }
              return null;
            },
            async all() {
              if (sql.includes("FROM pw_organizations")) return { results: [{ id: "org-a", legal_name: "Example Logistics" }] };
              if (sql.includes("FROM pw_lead_opportunities")) return { results: [{ id: "lead-a", organization_id: "org-a" }] };
              if (sql.includes("FROM pw_rfqs")) return { results: [{ id: "rfq-a", status: "draft" }] };
              if (sql.includes("FROM pw_quotes")) return { results: [] };
              if (sql.includes("FROM pw_rfq_items")) return { results: [] };
              return { results: [] };
            },
            async run() { return { success: true, meta: { changes: 1 } }; }
          };
        }
      };
    },
    async batch(statements) {
      calls.push({ batch: statements.length });
      return statements.map(() => ({ success: true, meta: { changes: 1 } }));
    }
  };
}
export const request = (path, method, assertion, body) => new Request("https://worker.example" + path, {
  method,
  headers: { ...headers(assertion), ...(body ? { "Content-Type": "application/json" } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {})
});
