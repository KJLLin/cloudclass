const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...headers } });
}

export function ok(data = {}) {
  return json({ ok: true, ...data });
}

export function fail(message, status = 400, extra = {}) {
  return json({ ok: false, error: message, ...extra }, status);
}

export async function parseBody(req) {
  const type = req.headers.get("content-type") || "";
  if (type.includes("application/json")) {
    try {
      return await req.json();
    } catch {
      return {};
    }
  }
  return {};
}

export function str(value, max = 200) {
  return String(value ?? "").trim().slice(0, max);
}

export function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function getCookie(req, name) {
  const header = req.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export function cookieHeader(name, value, { maxAge = 0, secure = true } = {}) {
  const bits = [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "SameSite=Lax"];
  if (maxAge > 0) bits.push(`Max-Age=${maxAge}`);
  if (maxAge === 0) bits.push("Max-Age=0");
  if (secure) bits.push("Secure");
  return bits.join("; ");
}

/** 按北京时间（UTC+8）切日，和打卡、历史上的今天保持同一套日期口径 */
export function today(offsetDays = 0) {
  const d = new Date(Date.now() + 8 * 3600 * 1000 + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

export function nowIso() {
  return new Date().toISOString();
}
