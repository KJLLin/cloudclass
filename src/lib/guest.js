import { getSettings } from "./db.js";

export const GUEST_PAGES = [
  { key: "home", label: "首页概览", hint: "学校数据、最新资源和公开公告" },
  { key: "library", label: "资源库", hint: "仅公开资源，可搜索和筛选，不能上传或学习" },
  { key: "leaderboard", label: "排行榜", hint: "只显示匿名同学和积分，不显示班级" },
  { key: "announcements", label: "公告", hint: "仅全校公告，班级公告不对外" },
];

export function normalizeGuestPages(raw) {
  let list = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  const known = new Set(GUEST_PAGES.map((p) => p.key));
  return [...new Set(list.map((v) => String(v)).filter((v) => known.has(v)))];
}

export async function guestConfig(env) {
  const s = await getSettings(env);
  const enabled = s.guest_access === "1";
  const pages = normalizeGuestPages(s.guest_pages);
  return { enabled, pages };
}

export function guestPageEnabled(config, key) {
  return config.enabled && config.pages.includes(key);
}
