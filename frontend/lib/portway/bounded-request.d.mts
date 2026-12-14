export type BoundedBytesResult =
  | { ok: true; bytes: Uint8Array<ArrayBuffer> }
  | { ok: false; status: 400 | 413; error: string };

export type BoundedJsonResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; status: 400 | 413; error: string };

export function readBoundedRequestBytes(request: Request, maxBytes: number): Promise<BoundedBytesResult>;
export function readBoundedJson<T = unknown>(request: Request, maxBytes: number): Promise<BoundedJsonResult<T>>;
