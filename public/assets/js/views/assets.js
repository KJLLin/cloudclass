import { cards } from "../api.js";
import { escapeHtml, icon, emptyState } from "../ui.js";

let poolCache = null;

async function loadPool() {
  if (poolCache) return poolCache;
  const res = await fetch("/assets/cards/pool.json", { credentials: "same-origin" });
  if (!res.ok) throw new Error("卡池加载失败");
  poolCache = await res.json();
  return poolCache;
}

function statBox(value, label, accent) {
  return `<div class="asset-stat${accent ? " accent" : ""}"><b>${value}</b><span>${label}</span></div>`;
}

export async function renderAssets(view, ctx) {
  view.innerHTML = `<div class="skeleton" style="height:180px;border-radius:24px"></div>`;

  const [summaryRes, mine, pool] = await Promise.all([
    cards.summary().catch(() => null),
    cards.mine().catch(() => ({ items: [] })),
    loadPool().catch(() => []),
  ]);
  const summary = summaryRes?.summary || null;

  const owned = new Map((mine.items || []).map((it) => [it.cardId, it]));
  // 已收集的卡排在前面，打开就能看到自己的收藏
  const slots = [...pool].sort((a, b) => (owned.has(b.id) ? 1 : 0) - (owned.has(a.id) ? 1 : 0));
  const ownedCount = summary ? summary.owned : owned.size;
  const copies = summary ? summary.copies : (mine.items || []).reduce((s, it) => s + (it.count || 1), 0);
  const draws = summary ? summary.draws : 0;
  const points = summary ? summary.points : ctx.user.points ?? 0;
  const total = summary ? summary.total : pool.length || 100;
  const today = summary ? summary.drawsToday : 0;
  const limit = summary ? summary.dailyLimit : 20;
  const pct = total ? Math.round((ownedCount / total) * 100) : 0;

  view.innerHTML = `
    <div class="card asset-head">
      <div class="asset-head-main">
        <div class="asset-head-title">
          <h1>我的资产</h1>
          <span class="tag brand">${icon("star", 13)} ${points} 积分</span>
        </div>
        <p>抽到的中华美食卡都存在这里，重复抽到的卡会累计张数。</p>
        <div class="asset-progress">
          <div class="ap-line"><span>收集进度</span><b>${ownedCount} / ${total}</b></div>
          <div class="ap-bar"><i style="width:${pct}%"></i></div>
        </div>
      </div>
      <div class="asset-head-acts">
        <a class="btn" href="#/pack">${icon("game", 18)} 去拆一包</a>
        <span class="asset-today">每包 5 积分 · 今日 ${today}/${limit}</span>
      </div>
    </div>

    <div class="asset-stats">
      ${statBox(ownedCount, "已收集", true)}
      ${statBox(copies, "卡牌总张数")}
      ${statBox(draws, "累计拆包")}
      ${statBox(points, "剩余积分")}
    </div>

    ${
      ownedCount === 0
        ? `<div class="card">${emptyState(
            "还没有抽到卡，去拆一包试试",
            "每包 5 积分，卡由服务器随机发放，拆到的卡会自动存进这里。"
          )}</div>`
        : ""
    }

    <div class="asset-grid-wrap">
      ${slots
        .map((def) => {
          const rec = owned.get(def.id);
          const got = Boolean(rec);
          return `<button type="button" class="asset-slot${got ? " got" : ""}" ${
            got ? `data-open="${def.id}"` : "disabled"
          } aria-label="${got ? escapeHtml(def.name) : "未获得"}">
            <div class="asset-art">
              ${
                got
                  ? `<img src="${def.image}" alt="" loading="lazy" decoding="async" />`
                  : `<span class="asset-lock">${icon("lock", 16)}</span>`
              }
              ${got && rec.count > 1 ? `<span class="asset-count">x${rec.count}</span>` : ""}
            </div>
            <div class="asset-meta">
              <b>${got ? escapeHtml(def.name) : "未发现"}</b>
              <span>NO. ${def.serial}</span>
            </div>
          </button>`;
        })
        .join("")}
    </div>
  `;

  const grid = view.querySelector(".asset-grid-wrap");
  grid?.addEventListener("click", (e) => {
    const btn = e.target.closest(".asset-slot.got");
    if (!btn) return;
    const def = pool.find((p) => p.id === btn.dataset.open);
    if (!def) return;
    const rec = owned.get(def.id);
    openPreview(def, rec);
  });
}

function openPreview(def, rec) {
  const layer = document.createElement("div");
  layer.className = "asset-preview";
  layer.innerHTML = `
    <div class="asset-preview-panel" role="dialog" aria-modal="true" aria-label="${escapeHtml(def.name)}">
      <img src="${def.image}" alt="${escapeHtml(def.name)}" />
      <div class="asset-preview-bar">
        <div>
          <b>${escapeHtml(def.name)}</b>
          <span>NO. ${def.serial} · 共 ${rec?.count || 1} 张</span>
        </div>
        <button type="button" class="btn ghost" data-close>关闭</button>
      </div>
    </div>`;
  document.body.append(layer);
  const close = () => layer.remove();
  layer.addEventListener("click", (e) => {
    if (e.target === layer || e.target.closest("[data-close]")) close();
  });
  document.addEventListener("keydown", function esc(e) {
    if (e.key === "Escape") {
      close();
      document.removeEventListener("keydown", esc);
    }
  });
}
