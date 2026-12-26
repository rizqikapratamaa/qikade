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
  location.href = "/"; // signed out, the front door is the home page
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

// ---------- times and devices, in plain words ----------

export function clock(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** "Today", "Yesterday" or a date; the year only when it is not this one. */
export function day(ms) {
  const d = new Date(ms);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return d.toLocaleDateString([], { day: "numeric", month: "short", year });
}

export const when = (ms) => `${day(ms)}, ${clock(ms)}`;

export function deviceLabel() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return `${browser}${os ? " on " + os : ""}`;
}

/** A plain name for the device in a label like "Safari on iOS", or "" when it says nothing useful. */
export function deviceName(label) {
  const os = / on (\w+)$/.exec(label || "")?.[1];
  return { iOS: "iPhone or iPad", Android: "Android device", macOS: "Mac", Windows: "Windows PC", Linux: "Linux computer" }[os] || "";
}

export function thisDevice() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  return deviceName(deviceLabel()) || "device";
}

/** "Today, 6:40 PM, Mac" */
export const whenWhere = (save) => [when(save.updatedAt), deviceName(save.deviceLabel)].filter(Boolean).join(", ");
