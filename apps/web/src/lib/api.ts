export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1").replace(/\/$/, "");

let refreshInFlight: Promise<boolean> | null = null;

async function refreshBrowserSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

async function sendRequest(path: string, options: RequestInit, organizationId: string | null): Promise<Response> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (organizationId) headers.set("X-Organization-Id", organizationId);
  return fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store",
  });
}

export async function apiRequest<T>(path: string, options: RequestInit = {}, authenticated = false): Promise<T> {
  const organizationId = authenticated && typeof window !== "undefined"
    ? window.sessionStorage.getItem("preppilot.organizationId")
    : null;
  let response = await sendRequest(path, options, organizationId);

  const isAuthEndpoint = path.startsWith("/auth/");
  if (authenticated && response.status === 401 && !isAuthEndpoint && await refreshBrowserSession()) {
    response = await sendRequest(path, options, organizationId);
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (authenticated && response.status === 401 && typeof window !== "undefined") {
      window.sessionStorage.removeItem("preppilot.user");
    }
    const message = payload?.message;
    throw new Error(Array.isArray(message) ? message.join(", ") : message || "Request failed");
  }
  return payload as T;
}

export function saveSession(session: { user: { firstName: string; email: string } }) {
  window.sessionStorage.setItem("preppilot.user", JSON.stringify(session.user));
}
