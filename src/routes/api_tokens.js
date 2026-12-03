import { mintApiToken, hashApiToken } from "../lib/api_token.js";
import { uid } from "../lib/crypto.js";
import { ok, fail, parseBody, str, nowIso } from "../lib/http.js";
import { isAdmin } from "../lib/session.js";

export async function listApiTokens(env, user) {
  if (!isAdmin(user)) return fail("需要管理员权限", 403);
  const rows = await env.DB.prepare(
    `SELECT t.id, t.name, t.prefix, t.last_used_at, t.created_at, t.revoked_at,
            u.username, u.display_name
       FROM api_tokens t JOIN users u ON u.id = t.user_id
      ORDER BY t.created_at DESC LIMIT 100`
  ).all();
  return ok({
    items: (rows.results || []).map((r) => ({
      id: r.id,
      name: r.name,
      prefix: r.prefix,
      owner: r.display_name || r.username,
      lastUsedAt: r.last_used_at,
      createdAt: r.created_at,
      revokedAt: r.revoked_at,
    })),
  });
}

export async function createApiToken(env, user, req) {
  if (!isAdmin(user)) return fail("需要管理员权限", 403);
  const body = await parseBody(req);
  const name = str(body.name, 40) || "AI 自动化";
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

export async function revokeApiToken(env, user, id) {
  if (!isAdmin(user)) return fail("需要管理员权限", 403);
  const row = await env.DB.prepare("SELECT id, revoked_at FROM api_tokens WHERE id = ?").bind(id).first();
  if (!row) return fail("令牌不存在", 404);
  if (!row.revoked_at) {
    await env.DB.prepare("UPDATE api_tokens SET revoked_at = ? WHERE id = ?").bind(nowIso(), id).run();
  }
  return ok();
}
