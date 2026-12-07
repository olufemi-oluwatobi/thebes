// Thin client for the Worker API. Errors carry { code, status } from the server's { error, code }.
export class ApiError extends Error {
  code?: string; status: number; reasons?: string[]; data: Record<string, unknown>;
  constructor(message: string, status: number, code?: string, reasons?: string[], data: Record<string, unknown> = {}) { super(message); this.status = status; this.code = code; this.reasons = reasons; this.data = data; }
}
type Opts = { method?: string; body?: unknown; file?: File | Blob };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function api<T = any>(path: string, { method = 'GET', body, file }: Opts = {}): Promise<T> {
  const init: RequestInit & { headers: Record<string, string> } = { method, credentials: 'same-origin', headers: {} };
  if (file) { init.body = file; init.headers['content-type'] = file.type || 'application/octet-stream'; }
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['content-type'] = 'application/json'; }
  const r = await fetch('/api' + path, init);
  const j = await r.json().catch(() => ({})) as { error?: string; code?: string; reasons?: string[] };
  if (!r.ok) throw new ApiError(j.error || 'Something went wrong. Try again.', r.status, j.code, j.reasons, j as Record<string, unknown>);
  return j as T;
}
export const qs = (o: Record<string, string | number | boolean | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v != null && v !== '') p.set(k, String(v));
  const s = p.toString(); return s ? '?' + s : '';
};
