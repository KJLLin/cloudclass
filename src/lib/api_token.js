import { randomToken, sha256 } from "./crypto.js";
import { nowIso } from "./http.js";

const TOKEN_RE = /^cc_[A-Za-z0-9_-]{20,}$/;

/** 生成一枚只展示一次的自动化令牌。只把哈希存进 D1。 */
export function mintApiToken() {
  let token = "";
  do {
    token = `cc_${randomToken(24)}`;
  } while (!/^cc_[A-Za-z0-9]/.test(token));
  return { token, prefix: `${token.slice(0, 10)}…` };
}

export async function hashApiToken(token) {
  return sha256(String(token || ""));
}

function readToken(req) {
  const auth = req.headers.get("authorization") || "";
  const bearer = auth.match(/^Bearer\s+(.+)$/i);
  const raw = (bearer ? bearer[1] : req.headers.get("x-api-key") || "").trim();
  return TOKEN_RE.test(raw) ? raw : "";
}

/**
 * 用 Authorization: Bearer cc_xxx 或 X-API-Key 认证。
 * 令牌权限跟随创建它的账号；停用用户或撤销令牌后立即失效。
 */
export async function apiTokenUser(env, req) {
  const token = readToken(req);
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT t.id AS token_id, t.name AS token_name, u.*
       FROM api_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.token_hash = ? AND t.revoked_at IS NULL AND u.is_active = 1`
  )
    .bind(await hashApiToken(token))
    .first();
  if (!row) return null;
  // 记录最近使用时间；失败不影响本次请求
  try {
    await env.DB.prepare("UPDATE api_tokens SET last_used_at = ? WHERE id = ?")
      .bind(nowIso(), row.token_id)
      .run();
  } catch {
    /* ignore */
  }
  return row;
}

export function tokenPrefix(token) {
  return `${String(token).slice(0, 10)}…`;
}

