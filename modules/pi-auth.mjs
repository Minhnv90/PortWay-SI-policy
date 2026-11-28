const PI_IDENTITY_URL = "https://api.minepi.com/v2/me";

export async function verifyPiIdentity(request, fetchIdentity = fetch) {
  const authorization = request.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ") || authorization.length < 20) return { kind: "missing" };
  try {
    const upstream = await fetchIdentity(PI_IDENTITY_URL, {
      headers: { Authorization: authorization, Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
      // Workers throws on redirect:"error". Manual never follows an upstream redirect
      // or forwards the caller's bearer to a destination from a Location header.
      redirect: "manual",
    });
    // Pi documents HTTP 401 from /v2/me as an explicit invalid-token response.
    if (upstream.status === 401) return { kind: "rejected" };
    if (!upstream.ok) return { kind: "unavailable" };
    const data = await upstream.json().catch(() => null);
    const user = data?.user || data;
    if (typeof user?.uid !== "string" || !user.uid || user.uid.length > 256) return { kind: "invalid" };
    return { kind: "verified", user: { uid: user.uid, username: typeof user.username === "string" ? user.username : "" } };
  } catch {
    return { kind: "unavailable" };
  }
}
