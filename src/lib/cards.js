import POOL from "../data/card_pool.js";

/** 卡池：100 道菜地位平等，服务器等概率抽取。 */
export const CARD_POOL = POOL;
export const CARD_IDS = POOL.map((c) => c.id);
export const CARD_INDEX = new Map(POOL.map((c) => [c.id, c]));

export const DRAW_COST = 5; // 每次抽卡消耗的积分
export const DRAW_COOLDOWN_MS = 6000; // 两次抽卡的最短间隔，挡住脚本连点
export const DRAW_DAILY_LIMIT = 20; // 每天最多抽 20 次（100 积分）

export function cardById(id) {
  return CARD_INDEX.get(String(id || "")) || null;
}
