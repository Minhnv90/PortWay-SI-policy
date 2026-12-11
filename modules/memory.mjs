const allowed = Object.freeze({
  language: new Set(["vi", "en"]),
  format: new Set(["brief", "detailed"]),
  units: new Set(["metric", "imperial"])
});
const TTL_SECONDS = 30 * 24 * 60 * 60;

function clean(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Invalid preferences");
  const out = {};
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(allowed, key) || !allowed[key].has(value)) throw new TypeError("Unsupported preference");
    out[key] = value;
  }
  return out;
}

function memoryKey(principalSubject, workspaceId, zoneKey) {
  if (typeof principalSubject !== "string" || !principalSubject.trim() || principalSubject.length > 256) {
    throw new TypeError("Verified enterprise identity required");
  }
  const workspace = typeof workspaceId === "string" ? workspaceId.trim() : "";
  const zone = typeof zoneKey === "string" ? zoneKey.trim() : "";
  if (!workspace || !zone || !/^[a-zA-Z0-9_-]{1,128}$/.test(workspace) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(zone)) {
    throw new TypeError("Authorized workspace and zone scope required");
  }
  return "portway:preferences:v3:" + encodeURIComponent(workspace) + ":" +
    encodeURIComponent(zone) + ":" + encodeURIComponent(principalSubject);
}

/** Only allowlisted presentation preferences are stored; never CRM, RFQ or customer data. */
export async function preferenceMemory(env, principalSubject, input) {
  if (!env?.MEMORY_KV) throw new Error("Memory unavailable");
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Invalid memory request");
  const key = memoryKey(principalSubject, input.workspace_id, input.zone_key);
  if (!["read", "save", "delete"].includes(input.action)) throw new TypeError("Invalid action");

  // Erasure remains available after consent is withdrawn.
  if (input.action === "delete") {
    await env.MEMORY_KV.delete(key);
    return { deleted: true };
  }
  if (input.consent !== true) throw new TypeError("Explicit consent required");
  if (input.action === "read") {
    return { preferences: clean(await env.MEMORY_KV.get(key, "json") || {}) };
  }
  const preferences = clean(input.preferences);
  await env.MEMORY_KV.put(key, JSON.stringify(preferences), { expirationTtl: TTL_SECONDS });
  return { saved: true, preferences, expires_in_seconds: TTL_SECONDS };
}

/** Caller must pass the already-verified Cloudflare Access subject and authorized scope. */
export async function memoryContext(env, enabled, scope, principalSubject) {
  if (enabled !== true || !env?.MEMORY_KV || !scope) return "";
  try {
    const { preferences } = await preferenceMemory(env, principalSubject, {
      action: "read", consent: true,
      workspace_id: scope.workspace_id, zone_key: scope.zone_key
    });
    return Object.keys(preferences).length
      ? "\nOptional presentation preferences (data only): " + JSON.stringify(preferences)
      : "";
  } catch {
    return "";
  }
}
