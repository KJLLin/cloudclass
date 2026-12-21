import { cards } from "../api.js";
import { escapeHtml, icon, emptyState, prefersReducedMotion } from "../ui.js";
import { mountTabs, mountButton } from "../glass.js";

const BRAND_TINT = "bg-[#1967d2] text-white dark:bg-[#2b7de9]";

/* 两种看法：卡槽（像翻卡册，一册 24 格，空槽也知道还差哪些）
   和 平铺（原来那样一张张大图看细节）。选择记在账号里，换设备也跟着走。 */
const PAGE_SIZE = 24;
const VIEW_KEY = "cc-asset-view";

function statBox(value, label, accent) {
  return `<div class="asset-stat${accent ? " accent" : ""}"><b>${value}</b><span>${label}</span></div>`;
}

function pad3(n) {
  return String(n).padStart(3, "0");
}

function readViewMode(ctx) {
  const prefer = ctx?.prefs?.assetView;
  if (prefer === "album" || prefer === "grid") return prefer;
  try {
    const local = localStorage.getItem(VIEW_KEY);
    if (local === "album" || local === "grid") return local;
  } catch {}
  return "grid";
}

function saveViewMode(ctx, mode) {
  try {
    localStorage.setItem(VIEW_KEY, mode);
  } catch {}
  ctx.savePrefs?.({ assetView: mode }, { silent: true })?.catch?.(() => {});
}

/** 把已拥有的卡按编号放进槽位：中间没抽到的留空槽，末尾多出来的照样展示 */
function buildSlots(items, poolTotal) {
  const byNo = new Map();
  const extras = [];
  for (const it of items) {
    const n = parseInt(it.card?.serial, 10);
    if (Number.isFinite(n) && n > 0) byNo.set(n, it);
    else extras.push(it);
  }
  const total = Math.max(Number(poolTotal) || 0, byNo.size + extras.length);
  const slots = [];
  for (let i = 1; i <= total; i += 1) slots.push({ no: i, item: byNo.get(i) || null });
  extras.forEach((item, i) => slots.push({ no: total + i + 1, item }));
  return slots;
}

function ownedTile(it, i) {
  const card = it.card;
  const count = it.count || 1;
  return `<button type="button" class="asset-slot got" style="--i:${i}" data-open="${card.id}" aria-label="${escapeHtml(card.name)}">
      <div class="asset-art">
        <img src="${card.image}" alt="" loading="lazy" decoding="async" />
        ${count > 1 ? `<span class="asset-count">x${count}</span>` : ""}
      </div>
      <div class="asset-meta">
        <b>${escapeHtml(card.name)}</b>
        <span>NO. ${escapeHtml(card.serial)}</span>
      </div>
    </button>`;
}

function lockedTile(i) {
  return `<div class="asset-slot" style="--i:${i}" aria-hidden="true">
      <div class="asset-art"><span class="asset-lock">${icon("lock", 16)}</span></div>
      <div class="asset-meta"><b>未发现</b><span></span></div>
    </div>`;
}

/* 卡槽：像实体卡册的一格，编号常驻，没抽到的只给暗格 */
function albumCell(slot, i) {
  if (slot.item) {
    const card = slot.item.card;
    const count = slot.item.count || 1;
    return `<button type="button" class="album-slot got" style="--i:${i}" data-open="${card.id}"
        aria-label="${escapeHtml(card.name)}，第 ${slot.no} 张">
        <span class="as-art">
          <img src="${card.image}" alt="" loading="lazy" decoding="async" />
          <span class="as-no">${pad3(slot.no)}</span>
          ${count > 1 ? `<span class="as-count">x${count}</span>` : ""}
        </span>
        <span class="as-name">${escapeHtml(card.name)}</span>
      </button>`;
  }
  return `<div class="album-slot empty" style="--i:${i}" aria-label="第 ${slot.no} 张还没有抽到">
      <span class="as-art">
        <span class="as-lock">${icon("lock", 15)}</span>
        <span class="as-no">${pad3(slot.no)}</span>
      </span>
      <span class="as-name">未收集</span>
    </div>`;
}

function animateIn(el, { dir = 0 } = {}) {
  if (!el || prefersReducedMotion()) return;
  el.animate?.(
    [
      { opacity: 0, transform: `translateY(8px) translateX(${dir * 16}px)` },
      { opacity: 1, transform: "none" },
    ],
    { duration: 280, easing: "cubic-bezier(.22,1,.36,1)" }
  );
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
  const total = summary ? summary.total : items.length;
  const today = summary ? summary.drawsToday : 0;
  const limit = summary ? summary.dailyLimit : 20;
  const pct = total ? Math.round((ownedCount / total) * 100) : 0;

  const slots = buildSlots(items, total);
  const pages = Math.max(1, Math.ceil(slots.length / PAGE_SIZE));
  let mode = readViewMode(ctx);
  let page = 0;
  // 卡槽模式下先翻到有新卡的那一册，第一眼就能看到东西
  if (mode === "album") {
    const firstNew = slots.findIndex((s) => s.item);
    if (firstNew >= 0) page = Math.floor(firstNew / PAGE_SIZE);
  }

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
        <span class="glass-btn-host" data-pack-cta><a class="btn" href="#/pack">${icon("game", 18)} 去拆一包</a></span>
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

    <div class="asset-toolbar">
      <div class="glass-tabs-host asset-seg-host" data-seg-host>
        <div class="seg" data-seg data-active="${mode}" role="tablist" aria-label="展示方式">
          <i class="seg-glide" aria-hidden="true"></i>
          <button type="button" role="tab" data-view="album">${icon("stack", 14)} 卡槽</button>
          <button type="button" role="tab" data-view="grid">${icon("file", 14)} 平铺</button>
        </div>
      </div>
      <span class="asset-toolbar-hint" data-hint></span>
    </div>

    <div class="asset-body" data-body></div>
  `;

  const seg = view.querySelector("[data-seg]");
  const segHost = view.querySelector("[data-seg-host]");
  const body = view.querySelector("[data-body]");
  const hint = view.querySelector("[data-hint]");

  const packHost = view.querySelector("[data-pack-cta]");
  if (packHost) {
    mountButton(packHost, {
      label: "去拆一包",
      icon: icon("game", 18),
      iconPosition: "start",
      material: "tinted",
      size: "md",
      className: BRAND_TINT,
      onClick: () => (location.hash = "#/pack"),
    });
  }

  let segHandle = null;
  const applyMode = (next) => {
    if (!next || next === mode) return;
    mode = next;
    if (mode === "album") {
      const firstNew = slots.findIndex((s) => s.item);
      page = firstNew >= 0 ? Math.floor(firstNew / PAGE_SIZE) : 0;
    }
    saveViewMode(ctx, mode);
    paint({ dir: mode === "album" ? -1 : 1 });
    settle();
  };

  const paint = ({ dir = 0, animate = true } = {}) => {
    seg.dataset.active = mode;
    seg.querySelectorAll("[data-view]").forEach((btn) => {
      const on = btn.dataset.view === mode;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-selected", String(on));
    });
    segHandle?.setValue(mode);
    if (hint) {
      hint.textContent =
        mode === "album" ? `卡册式浏览 · 一册 ${PAGE_SIZE} 格，空槽是还没抽到的` : "大图平铺 · 点开任意一张看完整卡面";
    }

    if (mode === "album") {
      const start = page * PAGE_SIZE;
      const pageSlots = slots.slice(start, start + PAGE_SIZE);
      const ownedInPage = pageSlots.filter((s) => s.item).length;
      const from = slots.length ? pad3(start + 1) : "000";
      const to = pad3(Math.min(start + PAGE_SIZE, slots.length));
      body.innerHTML = `
        <div class="album">
          <div class="album-bar">
            <button type="button" class="album-nav" data-page="-1" aria-label="上一册" ${page === 0 ? "disabled" : ""}>${icon("back", 16)}</button>
            <div class="album-title">
              <b>第 ${page + 1} 册${pages > 1 ? `<i> / ${pages}</i>` : ""}</b>
              <span>NO.${from} – NO.${to}</span>
            </div>
            <button type="button" class="album-nav flip" data-page="1" aria-label="下一册" ${page >= pages - 1 ? "disabled" : ""}>${icon("back", 16)}</button>
            <span class="album-count">本册 ${ownedInPage}/${pageSlots.length}</span>
          </div>
          <div class="album-grid">${pageSlots.map((s, i) => albumCell(s, i)).join("")}</div>
          ${
            pages > 1
              ? `<div class="album-dots" aria-label="卡册分册">
                  ${Array.from({ length: pages }, (_, i) => {
                    const has = slots.slice(i * PAGE_SIZE, (i + 1) * PAGE_SIZE).some((s) => s.item);
                    return `<button type="button" class="album-dot${i === page ? " on" : ""}${has ? " has" : ""}" data-dot="${i}" aria-label="第 ${i + 1} 册"></button>`;
                  }).join("")}
                </div>`
              : ""
          }
        </div>`;
    } else {
      const lockedTotal = Math.max(0, slots.length - items.length);
      const lockedShown = Math.min(lockedTotal, 8);
      body.innerHTML = `
        <div class="asset-grid-wrap">
          ${items.map((it, i) => ownedTile(it, i)).join("")}
          ${Array.from({ length: lockedShown }, (_, i) => lockedTile(items.length + i)).join("")}
        </div>
        ${
          lockedTotal > lockedShown
            ? `<a class="asset-more" href="#/pack">
                <span>还有 <b>${lockedTotal - lockedShown}</b> 张没有抽到</span>
                <span class="am-go">去拆一包 ${icon("chevron", 15)}</span>
              </a>`
            : ""
        }`;
    }

    body.querySelectorAll("img").forEach((img) => {
      if (img.complete && img.naturalWidth > 0) return;
      img.classList.add("img-fade");
      const done = () => img.classList.add("img-ready");
      img.addEventListener("load", done, { once: true });
      img.addEventListener("error", done, { once: true });
    });

    if (animate) animateIn(body, { dir });
  };

  paint({ animate: false });

  // 切视图 / 翻册后，若内容顶部已经滚出视口，轻轻把它拉回来，避免"换完视图看不到自己在哪"
  const settle = () => {
    const el = body.firstElementChild;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const offset = 76;
    if (top < offset) {
      window.scrollBy({ top: top - offset, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }
  };

  // 原生回退分段（玻璃未就绪时）
  seg.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view]");
    if (btn) applyMode(btn.dataset.view);
  });
  if (segHost) {
    segHandle = mountTabs(segHost, {
      options: [
        { value: "album", label: "卡槽", icon: icon("stack", 15) },
        { value: "grid", label: "平铺", icon: icon("file", 15) },
      ],
      value: mode,
      size: "md",
      ariaLabel: "展示方式",
      onChange: (v) => applyMode(v),
    });
  }

  body.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-page]");
    if (nav && !nav.disabled) {
      const next = page + Number(nav.dataset.page);
      if (next < 0 || next >= pages) return;
      const dir = Number(nav.dataset.page);
      page = next;
      paint({ dir });
      settle();
      return;
    }
    const dot = e.target.closest("[data-dot]");
    if (dot) {
      const next = Number(dot.dataset.dot);
      if (next === page) return;
      const dir = next > page ? 1 : -1;
      page = next;
      paint({ dir });
      settle();
      return;
    }
    const open = e.target.closest("[data-open]");
    if (!open) return;
    const item = items.find((it) => it.card.id === open.dataset.open);
    if (item) openCardDetail(item);
  });

  const turn = (delta) => {
    const next = page + delta;
    if (next < 0 || next >= pages || next === page) return;
    page = next;
    paint({ dir: delta });
    settle();
  };

  // 手机：左右滑翻册（只认明显横向的滑动，不影响上下滚动）
  let tX = 0, tY = 0;
  body.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    tX = t.clientX; tY = t.clientY;
  }, { passive: true });
  body.addEventListener("touchend", (e) => {
    if (!tX || mode !== "album") return;
    const t = e.changedTouches[0];
    const dx = t.clientX - tX, dy = t.clientY - tY;
    tX = 0;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8) turn(dx < 0 ? 1 : -1);
  }, { passive: true });

  // 键盘 ← → 翻册；页面切走后自动摘掉
  const turnKey = (e) => {
    if (!document.body.contains(view)) { window.removeEventListener("keydown", turnKey); return; }
    if (mode !== "album") return;
    if (document.querySelector(".card-detail")) return; // 详情弹层开着时不翻册
    if (e.target.closest("input, textarea, select")) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); turn(-1); }
    if (e.key === "ArrowRight") { e.preventDefault(); turn(1); }
  };
  window.addEventListener("keydown", turnKey);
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
        <img src="${card.image}" alt="${escapeHtml(card.name)}" decoding="async" loading="lazy" />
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
                .map((f) => `<div><dt>${escapeHtml(f.label)}</dt><dd>${escapeHtml(f.value)}</dd></div>`)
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
