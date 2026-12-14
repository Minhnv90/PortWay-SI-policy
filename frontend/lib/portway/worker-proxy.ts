import { readBoundedRequestBytes } from "./bounded-request.mjs";

const MAX_PROXY_BODY = 16_384;

function workerOrigin() {
  const raw = process.env.PORTWAY_API_ORIGIN || "";
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    return url.origin;
  } catch { return null; }
}

/** Same-origin server proxy. Only the Cloudflare Access assertion is forwarded; browser auth headers/cookies are never trusted. */
export async function proxyPortwayWorker(request: Request): Promise<Response> {
  const origin = workerOrigin();
  if (!origin) return Response.json({ error: "PORTWAY_API_ORIGIN is not configured as an HTTPS origin." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const incoming = new URL(request.url);
  const target = new URL(incoming.pathname + incoming.search, origin);
  const headers = new Headers({ Accept: "application/json", Origin: incoming.origin });
  const contentType = request.headers.get("Content-Type");
  if (contentType) headers.set("Content-Type", contentType);
  const accessAssertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (accessAssertion) headers.set("Cf-Access-Jwt-Assertion", accessAssertion);
  let body: ArrayBuffer | undefined;
  if (!["GET", "HEAD"].includes(request.method)) {
    const bounded = await readBoundedRequestBytes(request, MAX_PROXY_BODY);
    if (!bounded.ok) return Response.json({ error: bounded.error }, { status: bounded.status, headers: { "Cache-Control": "no-store" } });
    body = bounded.bytes.buffer;
  }
  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: "manual",
      cache: "no-store",
      signal: request.signal,
    });
    const responseHeaders = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    const upstreamType = upstream.headers.get("Content-Type");
    if (upstreamType) responseHeaders.set("Content-Type", upstreamType);
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return Response.json({ error: "PORTWAY API is unavailable." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
