export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

let refreshing: Promise<boolean> | null = null;
/** Several requests can find the session expired at once; they share one refresh. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/v1/auth/refresh', { method: 'POST' }).then((r) => r.ok, () => false).finally(() => { refreshing = null; });
  return refreshing;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  // Kept for the retry below, so a command can never run twice.
  if (method !== 'GET') headers['idempotency-key'] = crypto.randomUUID();
  const send = () => fetch(`/api/v1/${path}`, { method, headers, ...(init.body !== undefined && { body: JSON.stringify(init.body) }) });
  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && !path.startsWith('auth/login') && await refreshSession()) res = await send();
  } catch {
    throw new ApiError(0, 'The server cannot be reached. Check your connection and try again.');
  }
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) throw new ApiError(res.status, (data as { error?: { message?: string } } | null)?.error?.message ?? `Request failed (${res.status})`);
  return data as T;
}
export const post = <T>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body });
