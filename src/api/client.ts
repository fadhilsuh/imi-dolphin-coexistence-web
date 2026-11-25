// One same-origin client for the onboarding service (Technical Design D4, §10). Cookies are first-party; nothing is stored in the
// browser by this file. Errors keep the service's code so screens can pick the Register A text.
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public body: Record<string, unknown> = {}) { super(message); }
}

export async function api<T>(method: string, path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method, credentials: 'same-origin', ...init,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(init.headers || {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'network', 'network');
  }
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return {}; } })() : {};
  if (!res.ok) {
    const err = (data && data.error) || {};
    throw new ApiError(res.status, err.code || 'error', err.message || res.statusText, err);
  }
  return data as T;
}
