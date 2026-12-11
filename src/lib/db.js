import { SCHEMA_EXEC_SQL } from "./schema.js";

let schemaReady = null;

/** 老库补列：CREATE TABLE IF NOT EXISTS 不会给已有表加字段，这里按需 ALTER。 */
async function migrate(env) {
  const info = await env.DB.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='resources'").first();
  const sql = String(info?.sql || "");
  if (sql && !/allow_download/i.test(sql)) {
    await env.DB.prepare("ALTER TABLE resources ADD COLUMN allow_download INTEGER NOT NULL DEFAULT 0").run();
  }
  if (sql && !/entry_generated/i.test(sql)) {
    await env.DB.prepare("ALTER TABLE resources ADD COLUMN entry_generated INTEGER NOT NULL DEFAULT 0").run();
  }
  if (sql && !/\bnested\b/i.test(sql)) {
    await env.DB.prepare("ALTER TABLE resources ADD COLUMN nested TEXT NOT NULL DEFAULT '[]'").run();
  }
}

/** 首次请求自动建表（幂等），避免部署时必须手动跑迁移 */
export function ensureSchema(env) {
  if (!schemaReady) {
    schemaReady = env.DB.exec(SCHEMA_EXEC_SQL)
      .then(() => migrate(env))
      .catch((err) => {
        schemaReady = null;
        throw err;
      });
  }
  return schemaReady;
}

export function q(env) {
  const db = env.DB;
  return {
    db,
    all: async (sql, params = []) => (await db.prepare(sql).bind(...params).all()).results || [],
    first: async (sql, params = []) => (await db.prepare(sql).bind(...params).first()) || null,
    run: async (sql, params = []) => db.prepare(sql).bind(...params).run(),
    batch: async (stmts) => db.batch(stmts),
  };
}

export async function getSetting(env, key, fallback = null) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first();
  return row ? row.value : fallback;
}

export async function setSetting(env, key, value) {
  await env.DB.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  )
    .bind(key, String(value))
    .run();
}

export async function getSettings(env) {
  const rows = await env.DB.prepare("SELECT key, value FROM settings").all();
  const out = {};
  for (const row of rows.results || []) out[row.key] = row.value;
  return out;
}

export function isInstalled(settings) {
  return Boolean(settings && settings.installed_at);
}
