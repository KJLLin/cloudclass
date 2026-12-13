import { ok } from "../lib/http.js";

/* 「历史上的今天」：数据取百度百科公开的 eventsOnHistory 月表（全年 12 个 JSON）。
   Worker 只做一次抓取、剥掉 HTML、裁成一小段，然后按"北京时间的哪一天"落到 D1 里缓存 6 小时。
   抓不到就退回上一次的数据；连上一次都没有就明确告诉前端"今天没有"，不编内容。 */

const TTL_MS = 6 * 60 * 60 * 1000;
const SOURCE = "https://baike.baidu.com/cms/home/eventsOnHistory/";
const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };

function beijingNow() {
  const d = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return { mm, key: mm + dd, date: `${mm}-${dd}`, weekday: d.getUTCDay() };
}

function plain(value) {
  return String(value || "")
    .replace(/<[^>]*>/g, "")
    .replace(/&[a-zA-Z#0-9]+;/g, (m) => ENTITIES[m.toLowerCase()] ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function yearOf(raw) {
  const text = plain(raw);
  if (!text) return "";
  const ancient = /公元前/.test(text);
  const num = (text.match(/\d{1,4}/) || [])[0];
  if (!num) return text.slice(0, 10);
  return (ancient ? "公元前" : "") + num;
}

function trimDesc(text) {
  // 百科摘要常以「（法语：Henri IV，1553年12月13日—1610年5月14日）」这类生卒信息开头，读起来像词典
  const cleaned = text
    .replace(/（[^（）]{0,90}?\d{3,4}\s*年[^（）]{0,90}?）/g, "")
    .replace(/\([^()]{0,90}?\d{3,4}\s*[^()]{0,90}?\)/g, "")
    .replace(/^[，,、\s]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || text).slice(0, 110);
}

function normalize(raw) {
  const title = plain(raw?.title || raw?.name);
  if (!title) return null;
  const link = /^https:\/\/baike\.baidu\.com\//.test(String(raw?.link || "")) ? raw.link : "";
  return {
    year: yearOf(raw?.year).slice(0, 10),
    title: title.slice(0, 60),
    desc: trimDesc(plain(raw?.desc || raw?.description || "")),
    festival: plain(raw?.festival || "").slice(0, 14),
    link,
  };
}

function sortYear(a, b) {
  const num = (x) => {
    const m = String(x.year).match(/\d{1,4}/);
    if (!m) return 9999;
    const n = Number(m[0]);
    return /公元前/.test(x.year) ? -n : n;
  };
  return num(a) - num(b);
}

async function fetchDay(mm, key) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const res = await fetch(SOURCE + mm + ".json", {
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; CloudClass/1.0; +https://class.bj12z.dpdns.org)",
        referer: "https://baike.baidu.com/",
        accept: "application/json,text/plain,*/*",
      },
      signal: ctrl.signal,
      cf: { cacheTtl: 21600, cacheEverything: true },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const bucket = data?.[mm]?.[key] || data?.[Number(mm)]?.[key];
    if (!Array.isArray(bucket) || !bucket.length) return null;
    const items = bucket.map(normalize).filter(Boolean);
    if (!items.length) return null;
    return items.sort(sortYear).slice(0, 8);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function today(env) {
  const { mm, key, date, weekday } = beijingNow();
  let row = null;
  try {
    row = await env.DB.prepare("SELECT payload, fetched_at FROM today_cache WHERE day = ?").bind(key).first();
  } catch {
    row = null;
  }
  if (row && Date.now() - Date.parse(row.fetched_at) < TTL_MS) {
    return ok({ ...JSON.parse(row.payload), cached: true });
  }

  const items = await fetchDay(mm, key);
  if (items) {
    const payload = { date, weekday, items };
    try {
      await env.DB.prepare(
        "INSERT INTO today_cache (day, payload, fetched_at) VALUES (?, ?, ?) ON CONFLICT(day) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at"
      )
        .bind(key, JSON.stringify(payload), new Date().toISOString())
        .run();
    } catch {
      /* 缓存写失败不影响这次返回 */
    }
    return ok({ ...payload, cached: false });
  }

  if (row) return ok({ ...JSON.parse(row.payload), stale: true });
  return ok({ date, weekday, items: [], unavailable: true });
}
