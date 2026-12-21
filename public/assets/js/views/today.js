import { api } from "../api.js";
import { escapeHtml, icon, prefersReducedMotion } from "../ui.js";

/* 历史上的今天：首页只摆最有分量的一两条（服务端按"与课程相关的近现代事件"排序），
   其余留在数据里不展示，避免首页被百科条目淹没。
   数据由 Worker 抓取百度百科公开月表并缓存 6 小时。 */

const WEEK = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
const STORE = "cc-today-v1";

export function todaySlot() {
  return `<section class="today-card is-loading" id="today-slot" aria-label="历史上的今天">
    <div class="today-date">
      <b class="td-num">--</b>
      <span class="td-week">今天</span>
    </div>
    <div class="today-main">
      <div class="today-head"><h2 class="today-title">历史上的今天</h2></div>
      <div class="today-load" aria-hidden="true"><i></i><i></i></div>
    </div>
  </section>`;
}

function readStore() {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return Array.isArray(data?.items) && data.items.length ? data : null;
  } catch {
    return null;
  }
}

function writeStore(data) {
  try {
    localStorage.setItem(
      STORE,
      JSON.stringify({
        date: data.date,
        weekday: data.weekday,
        items: data.items,
        picked: data.picked,
        at: Date.now(),
      })
    );
  } catch {}
}

function sameDate(data) {
  if (!data?.date) return false;
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return data.date === `${mm}-${dd}`;
}

function topItems(data) {
  if (Array.isArray(data?.picked) && data.picked.length) return data.picked.slice(0, 2);
  return Array.isArray(data?.items) ? data.items.slice(0, 1) : [];
}

function itemHtml(item, i) {
  const inner = `<span class="ti-year">${escapeHtml(item.year || "·")}</span>
    <span class="ti-copy">
      <b>${escapeHtml(item.title)}</b>
      ${item.desc ? `<span>${escapeHtml(item.desc)}</span>` : ""}
    </span>`;
  const style = `--i:${i}`;
  if (!item.link) return `<div class="today-item" style="${style}">${inner}</div>`;
  return `<a class="today-item" href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer" style="${style}">${inner}</a>`;
}

function paint(host, data) {
  const [mm, dd] = String(data.date || "--/--").split("-");
  const week = WEEK[data.weekday] || "";
  const shown = topItems(data);

  host.classList.remove("is-loading");
  host.innerHTML = `
    <div class="today-date">
      <b class="td-num">${escapeHtml(mm)}<i>/</i>${escapeHtml(dd)}</b>
      <span class="td-week">${escapeHtml(week)}</span>
    </div>
    <div class="today-main">
      <div class="today-head">
        <h2 class="today-title">${icon("clock", 15)} 历史上的今天</h2>
        ${data.stale || data.offline ? `<span class="today-flag">${data.offline ? "离线" : "缓存"}</span>` : ""}
        <span class="spacer"></span>
        <a class="today-src" href="https://baike.baidu.com/" target="_blank" rel="noopener noreferrer">百度百科</a>
      </div>
      <div class="today-list">${shown.map((it, i) => itemHtml(it, i)).join("")}</div>
    </div>`;
}

let todayTask = null;
let todayDay = "";

function beijingDay() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

/** 首页主体数据还在路上时就把「今天」先要回来，两者并行，不叠在一起等 */
export function prefetchToday() {
  const day = beijingDay();
  // 跨过午夜后重新拉当天的数据；失败不缓存，下次进首页自动重试
  if (!todayTask || todayDay !== day) {
    todayDay = day;
    todayTask = api("/today")
      .then((data) => ({ data }))
      .catch((error) => {
        todayTask = null;
        return { error };
      });
  }
  return todayTask;
}

export async function mountToday(view) {
  const host = view.querySelector("#today-slot");
  if (!host) return;

  // 当天已经缓存过：先把缓存画出来（零等待），接口回来后原地刷新，首页不再等这个请求
  const cached = readStore();
  const cachedToday = cached && sameDate(cached) ? cached : null;
  const painted = topItems(cachedToday).length > 0;
  if (painted) paint(host, cachedToday);

  const result = await prefetchToday();
  const data = result?.data || null;
  if (!data && painted) return; // 刷新失败就保留已经画好的缓存，不闪烁、不降级
  const fresh = data || (cachedToday ? { ...cachedToday, offline: true } : null);

  if (!topItems(fresh).length) {
    host.classList.add("is-gone");
    setTimeout(() => host.remove(), prefersReducedMotion() ? 0 : 200);
    return;
  }

  writeStore(fresh);
  paint(host, fresh);
}
