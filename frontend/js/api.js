// Thin fetch wrapper: CSRF header on mutating requests, JSON helpers, 401 -> /login.

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export class HttpError extends Error {
  constructor(res, body) {
    super(`HTTP ${res.status}`);
    this.status = res.status;
    this.res = res;
    this.body = body;
  }
}

export async function request(url, { method = "GET", headers = {}, body, json, keepalive = false, redirectOn401 = true } = {}) {
  const h = new Headers(headers);
  if (MUTATING.has(method)) h.set("X-Qikade", "1");
  if (json !== undefined) {
    h.set("Content-Type", "application/json");
    body = JSON.stringify(json);
  }
  const res = await fetch(url, { method, headers: h, body, credentials: "same-origin", keepalive, cache: "no-store" });
  if (res.status === 401 && redirectOn401) {
    location.href = "/login";
    throw new HttpError(res, null);
  }
  return res;
}

export async function getJson(url) {
  const res = await request(url);
  if (!res.ok) throw new HttpError(res, await res.json().catch(() => null));
  return res.json();
}

export async function postJson(url, json, opts = {}) {
  const res = await request(url, { method: "POST", json, ...opts });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new HttpError(res, body);
  return body;
}

export async function logout() {
  await request("/api/auth/logout", { method: "POST", redirectOn401: false }).catch(() => {});
  location.href = "/login";
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) node.append(c);
  return node;
}

export function timeAgo(ms) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "yesterday" : d < 30 ? `${d} days ago` : new Date(ms).toLocaleDateString();
}
