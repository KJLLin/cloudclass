import { cards } from "../api.js";
import { escapeHtml, icon, emptyState } from "../ui.js";

function statBox(value, label, accent) {
  return `<div class="asset-stat${accent ? " accent" : ""}"><b>${value}</b><span>${label}</span></div>`;
}

function ownedCardHtml(card, count) {
  return `<button type="button" class="asset-slot got" data-open="${card.id}" aria-label="${escapeHtml(card.name)}">
      <div class="asset-art">
        <img src="${card.image}" alt="" loading="lazy" decoding="async" />
        ${count > 1 ? `<span class="asset-count">x${count}</span>` : ""}
      </div>
      <div class="asset-meta">
        <b>${escapeHtml(card.name)}</b>
        <span>NO. ${card.serial}</span>
      </div>
    </button>`;
}

function lockedSlotHtml() {
  return `<div class="asset-slot" aria-hidden="true">
      <div class="asset-art"><span class="asset-lock">${icon("lock", 16)}</span></div>
      <div class="asset-meta">
        <b>未发现</b>
        <span></span>
      </div>
    </div>`;
}

export async function renderAssets(view, ctx) {
  view.innerHTML = `<div class="skeleton" style="height:180px;border-radius:24px"></div>`;

  const [summaryRes, mine] = await Promise.all([
    cards.summary().catch(() => null),
    cards.mine().catch(() => ({ items: [] })),
  ]);
  const summary = summaryRes?.summary || null;
  const items = (mine.items || [])
    .filter((it) => it.card)
    .sort((a, b) => (parseInt(a.card.serial, 10) || 0) - (parseInt(b.card.serial, 10) || 0));

  const ownedCount = summary ? summary.owned : items.length;
  const copies = summary ? summary.copies : items.reduce((s, it) => s + (it.count || 1), 0);
  const draws = summary ? summary.draws : 0;
  const points = summary ? summary.points : ctx.user.points ?? 0;
  const total = summary ? summary.total : 0;
  const today = summary ? summary.drawsToday : 0;
  const limit = summary ? summary.dailyLimit : 20;
  const pct = total ? Math.round((ownedCount / total) * 100) : 0;
  const lockedCount = Math.max(0, total - items.length);

  view.innerHTML = `
    <div class="card asset-head">
      <div class="asset-head-main">
        <div class="asset-head-title">
          <h1>我的资产</h1>
          <span class="tag brand">${icon("star", 13)} ${points} 积分</span>
        </div>
        <p>抽到的中华美食卡都存在这里，重复抽到的卡会累计张数。没抽到的卡不会提前露出。</p>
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
      ${items.map((it) => ownedCardHtml(it.card, it.count || 1)).join("")}
      ${Array.from({ length: lockedCount }, lockedSlotHtml).join("")}
    </div>
  `;

  const grid = view.querySelector(".asset-grid-wrap");
  grid?.addEventListener("click", (e) => {
    const btn = e.target.closest(".asset-slot.got");
    if (!btn) return;
    const item = items.find((it) => it.card.id === btn.dataset.open);
    if (!item) return;
    openPreview(item.card, item.count || 1);
  });
}

function openPreview(card, count) {
  const layer = document.createElement("div");
  layer.className = "asset-preview";
  layer.innerHTML = `
    <div class="asset-preview-panel" role="dialog" aria-modal="true" aria-label="${escapeHtml(card.name)}">
      <img src="${card.image}" alt="${escapeHtml(card.name)}" />
      <div class="asset-preview-bar">
        <div>
          <b>${escapeHtml(card.name)}</b>
          <span>NO. ${card.serial} · 共 ${count} 张</span>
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
