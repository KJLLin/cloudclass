import { ok, fail, nowIso, today } from "../lib/http.js";
import { uid } from "../lib/crypto.js";
import { CARD_IDS, CARD_POOL, DRAW_COST, DRAW_COOLDOWN_MS, DRAW_DAILY_LIMIT, cardById, publicCard } from "../lib/cards.js";

/** 纯服务端随机：客户端只能拿结果，不能自己 roll。 */
function randomCardId() {
  const bytes = crypto.getRandomValues(new Uint32Array(1));
  return CARD_IDS[bytes[0] % CARD_IDS.length];
}

async function loadSummary(env, user) {
  const owned = await env.DB.prepare(
    "SELECT COUNT(*) AS owned, COALESCE(SUM(count), 0) AS copies FROM card_assets WHERE user_id = ?"
  )
    .bind(user.id)
    .first();
  const draws = await env.DB.prepare(
    "SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN day = ? THEN 1 ELSE 0 END), 0) AS today FROM card_draws WHERE user_id = ?"
  )
    .bind(today(), user.id)
    .first();
  const points = await env.DB.prepare("SELECT points FROM users WHERE id = ?").bind(user.id).first();
  return {
    owned: Number(owned?.owned) || 0,
    copies: Number(owned?.copies) || 0,
    total: CARD_POOL.length,
    draws: Number(draws?.total) || 0,
    drawsToday: Number(draws?.today) || 0,
    dailyLimit: DRAW_DAILY_LIMIT,
    points: Number(points?.points) || 0,
    cost: DRAW_COST,
  };
}

export async function summary(env, user) {
  if (!user) return fail("请先登录", 401);
  return ok({ summary: await loadSummary(env, user) });
}

export async function mine(env, user) {
  if (!user) return fail("请先登录", 401);
  const rows = await env.DB.prepare(
    "SELECT card_id, count, first_at, last_at FROM card_assets WHERE user_id = ? ORDER BY last_at DESC"
  )
    .bind(user.id)
    .all();
  return ok({
    summary: await loadSummary(env, user),
    items: (rows.results || [])
      .map((r) => {
        const card = cardById(r.card_id);
        if (!card) return null;
        return {
          cardId: r.card_id,
          count: Number(r.count) || 1,
          firstAt: r.first_at,
          lastAt: r.last_at,
          card: publicCard(card),
        };
      })
      .filter(Boolean),
  });
}

/**
 * 抽卡：积分先扣（条件更新保证不会扣成负数，并发下只有一个请求能成功），
 * 再写抽卡记录与资产；任何一步失败都补回积分，避免"扣分没卡"。
 */
export async function draw(env, user) {
  if (!user) return fail("请先登录", 401);

  // 1) 冷却：同一账号 6 秒内只能开一包
  const last = await env.DB.prepare(
    "SELECT created_at FROM card_draws WHERE user_id = ? ORDER BY created_at DESC LIMIT 1"
  )
    .bind(user.id)
    .first();
  if (last?.created_at && Date.now() - Date.parse(last.created_at) < DRAW_COOLDOWN_MS) {
    return fail("手速太快了，等几秒再拆下一包", 429);
  }

  // 2) 每日上限
  const todayCount = await env.DB.prepare("SELECT COUNT(*) AS n FROM card_draws WHERE user_id = ? AND day = ?")
    .bind(user.id, today())
    .first();
  if ((Number(todayCount?.n) || 0) >= DRAW_DAILY_LIMIT) {
    return fail(`今天的 ${DRAW_DAILY_LIMIT} 包已经拆完了，明天再来`, 429, {
      dailyLimit: DRAW_DAILY_LIMIT,
      drawsToday: Number(todayCount?.n) || 0,
    });
  }

  // 3) 扣积分：只有余额足够时才更新成功
  const debit = await env.DB.prepare("UPDATE users SET points = points - ? WHERE id = ? AND points >= ?")
    .bind(DRAW_COST, user.id, DRAW_COST)
    .run();
  if (!Number(debit?.meta?.changes)) {
    return fail(`积分不足，拆一包需要 ${DRAW_COST} 分`, 402, { cost: DRAW_COST });
  }

  const cardId = randomCardId();
  const ts = nowIso();
  const day = today();
  try {
    await env.DB.prepare("INSERT INTO card_draws (id, user_id, card_id, cost, day, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(uid("cd_"), user.id, cardId, DRAW_COST, day, ts)
      .run();
    await env.DB.prepare(
      `INSERT INTO card_assets (user_id, card_id, count, first_at, last_at) VALUES (?, ?, 1, ?, ?)
       ON CONFLICT(user_id, card_id) DO UPDATE SET count = count + 1, last_at = excluded.last_at`
    )
      .bind(user.id, cardId, ts, ts)
      .run();
  } catch (err) {
    // 回补积分，避免用户白扣
    await env.DB.prepare("UPDATE users SET points = points + ? WHERE id = ?").bind(DRAW_COST, user.id).run().catch(() => {});
    return fail("开包失败，积分已退回，请再试一次", 500);
  }

  const existing = await env.DB.prepare("SELECT count FROM card_assets WHERE user_id = ? AND card_id = ?")
    .bind(user.id, cardId)
    .first();

  return ok({
    cardId,
    cost: DRAW_COST,
    duplicate: Number(existing?.count) > 1,
    copies: Number(existing?.count) || 1,
    card: publicCard(cardById(cardId)),
    summary: await loadSummary(env, user),
  });
}
