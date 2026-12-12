/**
 * 用户个人设置：外观 / 提醒 / 隐私。
 * 只接受白名单键，值类型与取值范围都在这里锁定，避免任意 JSON 落库。
 */

export const DEFAULT_PREFS = {
  theme: "light",           // light | dark | system
  density: "comfortable",   // comfortable | compact
  weeklyGoal: 0,            // 每周学习目标分钟，0 表示不设目标（上限 1440）
  dueReminder: true,        // 任务截止前 24 小时在首页提醒
  anonymousBoard: false,    // 学习榜显示为匿名同学
  hideClass: false,         // 榜单隐藏班级
  assetView: "grid",        // 我的资产：grid 平铺 | album 卡槽
};

const ENUMS = {
  theme: ["light", "dark", "system"],
  density: ["comfortable", "compact"],
  assetView: ["grid", "album"],
};

export function normalizePrefs(raw) {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      value = {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) value = {};
  const out = { ...DEFAULT_PREFS };
  for (const [key, allowed] of Object.entries(ENUMS)) {
    if (typeof value[key] === "string" && allowed.includes(value[key])) out[key] = value[key];
  }
  for (const key of ["dueReminder", "anonymousBoard", "hideClass"]) {
    if (typeof value[key] === "boolean") out[key] = value[key];
  }
  const goal = Number(value.weeklyGoal);
  if (Number.isFinite(goal)) out.weeklyGoal = Math.max(0, Math.min(1440, Math.round(goal)));
  return out;
}

export async function getUserPrefs(env, userId) {
  const row = await env.DB.prepare("SELECT data FROM user_prefs WHERE user_id = ?").bind(userId).first();
  return normalizePrefs(row ? row.data : null);
}

/** 合并式保存：只覆盖请求里出现的合法键 */
export async function saveUserPrefs(env, userId, body) {
  const current = await getUserPrefs(env, userId);
  const incoming = body && typeof body === "object" ? body : {};
  const patch = {};
  for (const key of Object.keys(DEFAULT_PREFS)) {
    if (!(key in incoming)) continue;
    patch[key] = incoming[key];
  }
  const next = normalizePrefs({ ...current, ...patch });
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO user_prefs (user_id, data, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
  )
    .bind(userId, JSON.stringify(next), now)
    .run();
  return next;
}
