import { ok, nowIso } from "../lib/http.js";
import { uid } from "../lib/crypto.js";

/** 以北京时间切日，避免早八点前出现“昨天已打卡” */
export function checkinDay(offsetDays = 0) {
  const d = new Date(Date.now() + 8 * 3600 * 1000 + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

function prevDay(day) {
  return new Date(Date.parse(day + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
}

export function countStreak(days, todayKey) {
  if (!days.length) return 0;
  let start = null;
  if (days[0] === todayKey) start = todayKey;
  else if (days[0] === prevDay(todayKey)) start = days[0];
  if (!start) return 0;
  const set = new Set(days);
  let n = 0;
  let cursor = start;
  while (set.has(cursor)) {
    n += 1;
    cursor = prevDay(cursor);
  }
  return n;
}

async function snapshot(env, user) {
  const day = checkinDay();
  const [todayRow, allRows] = await Promise.all([
    env.DB.prepare("SELECT 1 AS x FROM checkins WHERE user_id = ? AND day = ?").bind(user.id, day).first(),
    env.DB.prepare("SELECT day FROM checkins WHERE user_id = ? ORDER BY day DESC LIMIT 400").bind(user.id).all(),
  ]);
  const days = (allRows.results || []).map((r) => r.day);
  const pointsRow = await env.DB.prepare("SELECT points FROM users WHERE id = ?").bind(user.id).first();
  return {
    day,
    done: Boolean(todayRow),
    streak: countStreak(days, day),
    total: days.length,
    points: pointsRow ? pointsRow.points : user.points,
    lastDay: days[0] || null,
  };
}

export async function status(env, user) {
  return ok(await snapshot(env, user));
}

export async function checkIn(env, user) {
  const day = checkinDay();
  const now = nowIso();
  const res = await env.DB.prepare("INSERT OR IGNORE INTO checkins (user_id, day, created_at) VALUES (?, ?, ?)")
    .bind(user.id, day, now)
    .run();
  const inserted = Boolean(res.meta && res.meta.changes > 0);

  if (inserted) {
    // 积分与行为记录一起写，避免只加积分却没留下打卡轨迹
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET points = points + 2 WHERE id = ?").bind(user.id),
      env.DB.prepare(
        "INSERT INTO activities (id, user_id, resource_id, action, seconds, day, created_at) VALUES (?, ?, NULL, 'checkin', 0, ?, ?)"
      ).bind(uid("a_"), user.id, day, now),
    ]);
  }

  const data = await snapshot(env, user);
  return ok({ ...data, gained: inserted ? 2 : 0, already: !inserted });
}
