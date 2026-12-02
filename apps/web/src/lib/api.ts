export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1").replace(/\/$/, "");

export async function apiRequest<T>(path: string, options: RequestInit = {}, authenticated = false): Promise<T> {
  const token = typeof window !== "undefined" ? window.sessionStorage.getItem("preppilot.accessToken") : null;
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (authenticated && token) headers.set("Authorization", `Bearer ${token}`);
  const organizationId = typeof window !== "undefined" ? window.sessionStorage.getItem("preppilot.organizationId") : null;
  if (authenticated && organizationId) headers.set("X-Organization-Id", organizationId);
  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers, cache: "no-store" });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload?.message;
    throw new Error(Array.isArray(message) ? message.join(", ") : message || "Request failed");
  }
  return payload as T;
}

export function saveSession(session: { accessToken: string; refreshToken: string; user: { firstName: string; email: string } }) {
  window.sessionStorage.setItem("preppilot.accessToken", session.accessToken);
  window.sessionStorage.setItem("preppilot.refreshToken", session.refreshToken);
  window.sessionStorage.setItem("preppilot.user", JSON.stringify(session.user));
}
