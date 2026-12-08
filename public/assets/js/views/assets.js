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
    openCardDetail(item);
  });
}

function fmtDay(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

function splitTrait(trait) {
  return String(trait || "")
    .split("｜")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const sp = part.indexOf(" ");
      return sp > 0 && sp < 6 ? { label: part.slice(0, sp), value: part.slice(sp + 1) } : { label: "", value: part };
    });
}

function openCardDetail(item) {
  const card = item.card;
  const count = item.count || 1;
  const facts = splitTrait(card.trait);
  const layer = document.createElement("div");
  layer.className = "card-detail";
  layer.innerHTML = `
    <div class="cd-panel" role="dialog" aria-modal="true" aria-labelledby="cdTitle">
      <i class="cd-frame" style="background:${card.frameBg}"></i>
      <button type="button" class="cd-close" data-close aria-label="关闭详情">${icon("close", 18)}</button>
      <div class="cd-art">
        <img src="${card.image}" alt="${escapeHtml(card.name)}" />
      </div>
      <div class="cd-info">
        <div class="cd-kicker">
          <i class="cd-dept" style="background:${card.frameBg}"></i>
          <span>${escapeHtml(card.rarityLabel || card.tag || "")}</span>
          <i class="cd-sep"></i>
          <span>${escapeHtml(card.place || "")}</span>
        </div>
        <h2 class="cd-title" id="cdTitle">${escapeHtml(card.name)}</h2>
        <div class="cd-serial">NO. ${escapeHtml(card.serial)}</div>
        ${
          facts.length
            ? `<dl class="cd-facts">${facts
                .map(
                  (f) => `<div><dt>${escapeHtml(f.label)}</dt><dd>${escapeHtml(f.value)}</dd></div>`
                )
                .join("")}</dl>`
            : ""
        }
        ${
          card.geo && !facts.some((f) => f.value.includes(card.geo))
            ? `<p class="cd-geo">农业区：${escapeHtml(card.geo)}</p>`
            : ""
        }
        ${card.culture ? `<p class="cd-story">${escapeHtml(card.culture)}</p>` : ""}
        <div class="cd-stats">
          <div><b>${count}</b><span>持有张数</span></div>
          <div><b>${fmtDay(item.firstAt)}</b><span>首次收录</span></div>
          <div><b>${fmtDay(item.lastAt)}</b><span>最近收录</span></div>
        </div>
        <div class="cd-actions">
          <a class="btn" href="#/pack">再拆一包</a>
          <button type="button" class="btn ghost" data-close>关闭</button>
        </div>
      </div>
    </div>`;
  document.body.append(layer);
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  const closeBtn = layer.querySelector(".cd-close");
  closeBtn?.focus?.({ preventScroll: true });

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.body.style.overflow = prevOverflow;
    document.removeEventListener("keydown", onKey);
    layer.remove();
  };
  const onKey = (e) => {
    if (e.key === "Escape") close();
  };
  document.addEventListener("keydown", onKey);
  layer.addEventListener("click", (e) => {
    if (e.target === layer || e.target.closest("[data-close]")) close();
  });
}

