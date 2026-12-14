export async function readBoundedRequestBytes(request, maxBytes) {
  const declaredLength = request.headers.get("Content-Length");
  if (declaredLength && /^\\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    return { ok: false, status: 413, error: "Request too large." };
  }
  const reader = request.body?.getReader();
  if (!reader) return { ok: true, bytes: new Uint8Array(0) };
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        try { await reader.cancel(); } catch {}
        return { ok: false, status: 413, error: "Request too large." };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, bytes };
  } catch {
    try { await reader.cancel(); } catch {}
    return { ok: false, status: 400, error: "Unable to read request body." };
  }
}

export async function readBoundedJson(request, maxBytes) {
  const result = await readBoundedRequestBytes(request, maxBytes);
  if (!result.ok) return result;
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(result.bytes));
    return { ok: true, value };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON request." };
  }
}
