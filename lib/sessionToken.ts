// In-memory tenant session token store & same-origin /api/ auth fetch interceptor.
// Tokens are kept strictly in JavaScript memory (never in localStorage/sessionStorage),
// while an HttpOnly; Secure; SameSite=None; Partitioned cookie preserves sessions across refreshes.

let inMemoryTenantSessionToken: string | null = null;
let fetchInterceptorInstalled = false;

export function setTenantSessionToken(token: string | null | undefined) {
  inMemoryTenantSessionToken =
    typeof token === 'string' && token.trim().length > 0 ? token.trim() : null;
}

export function getTenantSessionToken(): string | null {
  return inMemoryTenantSessionToken;
}

export function clearTenantSessionToken() {
  inMemoryTenantSessionToken = null;
}

function isSameOriginApiUrl(input: RequestInfo | URL): boolean {
  try {
    const raw =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (!raw) return false;
    if (raw.startsWith('/api/')) return true;
    if (typeof window !== 'undefined' && raw.startsWith(`${window.location.origin}/api/`)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function installAuthFetchInterceptor() {
  if (fetchInterceptorInstalled || typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return;
  }
  fetchInterceptorInstalled = true;

  const originalFetch = window.fetch.bind(window);

  const authAwareFetch = function authAwareFetch(
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> {
    if (!isSameOriginApiUrl(input)) {
      return originalFetch(input, init);
    }

    const headers = new Headers(
      init?.headers || (input instanceof Request ? input.headers : undefined)
    );

    // Do not overwrite an explicit Authorization header (e.g. SuperAdmin Bearer token)
    if (!headers.has('Authorization') && inMemoryTenantSessionToken) {
      headers.set('Authorization', `Bearer ${inMemoryTenantSessionToken}`);
    }

    const nextInit: RequestInit = {
      ...init,
      headers,
      credentials: init?.credentials || 'include',
    };

    return originalFetch(input, nextInit);
  };

  try {
    const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!desc || desc.writable) {
      window.fetch = authAwareFetch;
    } else if (desc.configurable) {
      Object.defineProperty(window, 'fetch', {
        value: authAwareFetch,
        writable: true,
        configurable: true,
      });
    }
  } catch {
    // In sandboxed environments where window.fetch is non-configurable and getter-only,
    // same-origin requests still automatically carry the HttpOnly session cookie and
    // apiFetch attaches the in-memory Bearer token explicitly.
  }
}
