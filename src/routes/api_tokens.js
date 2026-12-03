import { mintApiToken, hashApiToken } from "../lib/api_token.js";
import { uid } from "../lib/crypto.js";
import { ok, fail, parseBody, str, nowIso } from "../lib/http.js";

const MAX_ACTIVE_TOKENS = 5;

/** 只列出当前用户自己的令牌：前缀可见，哈希永不出库 */
export async function listMine(env, user) {
  const rows = await env.DB.prepare(
    `SELECT id, name, prefix, last_used_at, created_at
       FROM api_tokens
      WHERE user_id = ? AND revoked_at IS NULL
      ORDER BY created_at DESC`
  )
    .bind(user.id)
    .all();
  return ok({
    items: (rows.results || []).map((r) => ({
      id: r.id,
      name: r.name,
      prefix: r.prefix,
      lastUsedAt: r.last_used_at,
      createdAt: r.created_at,
    })),
    max: MAX_ACTIVE_TOKENS,
  });
}

/** 为当前登录用户签发令牌；user 来自网页会话，不接受请求体里的身份 */
export async function createMine(env, user, req) {
  const body = await parseBody(req);
  const name = str(body.name, 24) || "未命名令牌";

  const active = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM api_tokens WHERE user_id = ? AND revoked_at IS NULL"
  )
    .bind(user.id)
    .first();
  if ((active?.n || 0) >= MAX_ACTIVE_TOKENS) {
    return fail(`最多同时保留 ${MAX_ACTIVE_TOKENS} 枚令牌，请先撤销不用的`, 409);
  }

  const { token, prefix } = mintApiToken();
  const id = uid("at_");
  await env.DB.prepare(
    `INSERT INTO api_tokens (id, user_id, name, prefix, token_hash, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(id, user.id, name, prefix, await hashApiToken(token), nowIso())
    .run();
  return ok({ id, name, prefix, token });
}

/** 只能撤销自己的令牌；非本人或不存在都按 404 处理，避免枚举 */
export async function revokeMine(env, user, id) {
  const row = await env.DB.prepare("SELECT id, user_id FROM api_tokens WHERE id = ?").bind(id).first();
  if (!row || row.user_id !== user.id) return fail("令牌不存在", 404);
  await env.DB.prepare("UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND user_id = ?")
    .bind(nowIso(), id, user.id)
    .run();
  return ok();
}
