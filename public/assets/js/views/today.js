import { api } from "../api.js";
import { escapeHtml, icon, prefersReducedMotion } from "../ui.js";

/* 历史上的今天：数据由服务端统一取（百度百科公开月表）并缓存，
   前端只负责排版与"换一批"。一次显示 3 条，从当天全部条目里均匀挑，
   这样古代、近代、现代各有代表，不会三行全是同一年代的人名。 */

const WEEK = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
const STORE = "cc-today-v1";
const PAGE = 3;

export function todaySlot() {
  return `<section class="today-card is-loading" id="today-slot" aria-label="历史上的今天">
    <div class="today-date">
      <b class="td-num"><span>--</span></b>
      <span class="td-week">今天</span>
    </div>
    <div class="today-main">
      <div class="today-load" aria-hidden="true"><i></i><i></i><i></i></div>
    </div>
  </section>`;
}

function readStore() {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.items) || !data.items.length) return null;
    return data;
  } catch {
    return null;
  }
}

function writeStore(data) {
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...data, at: Date.now() }));
  } catch {}
}

function sameDate(data) {
  if (!data?.date) return false;
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return data.date === `${mm}-${dd}`;
}

/** 展示顺序：第一批按时间跨度各取一条，其后把剩下的按原顺序补齐，换一批就往后走三格 */
function buildOrder(n) {
  const seq = [];
  const used = new Set();
  const step = n / PAGE;
  for (let i = 0; i < PAGE; i += 1) {
    const idx = Math.floor(i * step) % n;
    if (!used.has(idx)) {
      used.add(idx);
      seq.push(idx);
    }
  }
  for (let i = 0; i < n; i += 1) if (!used.has(i)) seq.push(i);
  return seq;
}

function pick(items, round) {
  const n = items.length;
  if (n <= PAGE) return items;
  const order = buildOrder(n);
  const start = (round * PAGE) % n;
  return Array.from({ length: PAGE }, (_, i) => items[order[(start + i) % n]]);
}

function itemHtml(item, i, interactive) {
  const tag = interactive ? "a" : "div";
  const attrs = interactive
    ? `href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer"`
    : `role="group"`;
  return `<${tag} class="today-item" ${attrs} style="--i:${i}">
    <span class="ti-year">${escapeHtml(item.year || "·")}</span>
    <b class="ti-title">${escapeHtml(item.title)}</b>
    ${item.desc ? `<p class="ti-desc">${escapeHtml(item.desc)}</p>` : ""}
  </${tag}>`;
}

function listHtml(items, round) {
  const shown = pick(items, round);
  return shown.map((it, i) => itemHtml(it, i, Boolean(it.link))).join("");
}

function paint(host, data, round) {
  const { date } = data;
  const [mm, dd] = String(date || "--/--").split("-");
  const week = WEEK[data.weekday] || "";
  const festival = data.items.map((it) => it.festival).find(Boolean) || "";
  host.classList.remove("is-loading");
  host.innerHTML = `
    <div class="today-date">
      <b class="td-num">${escapeHtml(mm)}<i>/</i>${escapeHtml(dd)}</b>
      <span class="td-week">${escapeHtml(week)}</span>
      ${festival ? `<span class="td-fest">${escapeHtml(festival)}</span>` : ""}
    </div>
    <div class="today-main">
      <div class="today-head">
        <h2 class="today-title">${icon("clock", 16)} 历史上的今天</h2>
        ${data.stale || data.offline ? `<span class="today-flag">${data.offline ? "离线缓存" : "稍早的缓存"}</span>` : ""}
        <span class="spacer"></span>
        <span class="today-src">资料来自百度百科</span>
        ${
          data.items.length > PAGE
            ? `<button type="button" class="today-more" data-today-more>换一批 ${icon("refresh", 13)}</button>`
            : ""
        }
      </div>
      <div class="today-list" data-today-list>${listHtml(data.items, round)}</div>
    </div>`;

  host.querySelector("[data-today-more]")?.addEventListener("click", (e) => {
    const btn = e.currentTarget;
    round += 1;
    const list = host.querySelector("[data-today-list]");
    if (!list) return;
    list.innerHTML = listHtml(data.items, round);
    if (!prefersReducedMotion() && list.animate) {
      list.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], {
        duration: 240,
        easing: "cubic-bezier(.2,0,0,1)",
      });
    }
    btn.classList.remove("flash");
    void btn.offsetWidth;
    btn.classList.add("flash");
  });
}

let todayTask = null;

/** 首页主体数据还在路上时就把「今天」先要回来，两者并行，不叠在一起等 */
export function prefetchToday() {
  if (!todayTask) {
    todayTask = api("/today")
      .then((data) => ({ data }))
      .catch((error) => ({ error }));
  }
  return todayTask;
}

export async function mountToday(view) {
  const host = view.querySelector("#today-slot");
  if (!host) return;

  const result = await prefetchToday();
  let data = result?.data || null;
  if (!data) {
    const cached = readStore();
    if (cached && sameDate(cached)) data = { ...cached, offline: true };
  }

  if (!data || !Array.isArray(data.items) || !data.items.length) {
    // 没有就当这个板块不存在，不硬凑内容
    host.style.height = `${host.offsetHeight}px`;
    host.classList.add("is-gone");
    setTimeout(() => host.remove(), prefersReducedMotion() ? 0 : 200);
    return;
  }

  writeStore(data);
  paint(host, data, 0);
}
