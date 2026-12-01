const MAX_JWT_LENGTH = 16_384;
const JWKS_TTL_MS = 5 * 60 * 1000;
const jwksCache = new Map();

const decodeBase64Url = value => {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Malformed base64url");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
};
const decodeJson = value => {
  const bytes = decodeBase64Url(value);
  return JSON.parse(new TextDecoder().decode(bytes));
};
const validDomain = value => typeof value === "string" &&
  /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.cloudflareaccess\.com$/i.test(value) &&
  !value.includes("..");

async function loadJwks(domain, fetcher, now) {
  const cached = jwksCache.get(domain);
  if (cached && cached.expiresAt > now) return cached.keys;
  const response = await fetcher("https://" + domain + "/cdn-cgi/access/certs", {
    method: "GET",
    headers: { Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error("Access JWKS unavailable");
  const body = await response.json();
  if (!Array.isArray(body?.keys) || body.keys.length === 0 || body.keys.length > 32) throw new Error("Invalid Access JWKS");
  const keys = new Map();
  for (const jwk of body.keys) {
    if (jwk?.kty === "RSA" && typeof jwk.kid === "string" && jwk.kid.length <= 256 &&
        jwk.alg === "RS256" && jwk.use === "sig" && jwk.n && jwk.e) keys.set(jwk.kid, jwk);
  }
  if (!keys.size) throw new Error("No usable Access signing keys");
  jwksCache.set(domain, { keys, expiresAt: now + JWKS_TTL_MS });
  return keys;
}

/**
 * Verify Cloudflare Access identity exclusively from Cf-Access-Jwt-Assertion.
 * Fail closed on all configuration, network, parsing and cryptographic errors.
 */
export async function verifyCloudflareAccess(request, env, options = {}) {
  const issuer = String(env?.ACCESS_ISSUER || "").trim().replace(/\/$/, "").toLowerCase();
  const audience = String(env?.ACCESS_AUD || "").trim();
  const prefix = "https://";
  const domain = issuer.startsWith(prefix) ? issuer.slice(prefix.length) : "";
  if (!validDomain(domain) || !audience || audience.length > 512) return { kind: "misconfigured" };

  const token = request?.headers?.get("Cf-Access-Jwt-Assertion") || "";
  if (!token || token.length > MAX_JWT_LENGTH) return { kind: "missing" };

  try {
    const parts = token.split(".");
    if (parts.length !== 3 || parts.some(part => !part)) return { kind: "rejected" };
    const header = decodeJson(parts[0]);
    const claims = decodeJson(parts[1]);
    if (header?.alg !== "RS256" || typeof header.kid !== "string" || !header.kid || header.kid.length > 256) return { kind: "rejected" };
    if (!claims || typeof claims !== "object" || Array.isArray(claims)) return { kind: "rejected" };

    const nowMs = options.now ?? Date.now();
    const now = Math.floor(nowMs / 1000);
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== issuer || !aud.includes(audience) ||
        !Number.isFinite(claims.exp) || claims.exp <= now ||
        (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now)) ||
        typeof claims.sub !== "string" || !claims.sub.trim() || claims.sub.length > 256) return { kind: "rejected" };

    const fetcher = options.fetch ?? fetch;
    let keys = await loadJwks(domain, fetcher, nowMs);
    let jwk = keys.get(header.kid);
    if (!jwk) {
      jwksCache.delete(domain);
      keys = await loadJwks(domain, fetcher, nowMs);
      jwk = keys.get(header.kid);
    }
    if (!jwk) return { kind: "rejected" };

    const key = await crypto.subtle.importKey(
      "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
    );
    const signature = decodeBase64Url(parts[2]);
    const signingInput = new TextEncoder().encode(parts[0] + "." + parts[1]);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, signingInput);
    if (!valid) return { kind: "rejected" };

    const email = typeof claims.email === "string" && claims.email.length <= 320 ? claims.email : "";
    return {
      kind: "verified",
      principal: {
        provider: "cloudflare_access",
        subject: claims.sub,
        email,
        emailVerified: claims.email_verified === true
      }
    };
  } catch {
    return { kind: "unavailable" };
  }
}
