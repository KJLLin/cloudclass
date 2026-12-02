import { escapeHtml, coverClass, CATEGORY_LABELS, KIND_LABELS, KIND_ICONS, avatarHtml, timeAgo, icon } from "../ui.js";

export const CATEGORY_GLYPHS = {
  chinese: "📖", math: "📐", english: "🔤", physics: "🚀", chemistry: "⚗️", biology: "🌿",
  history: "🏛️", geography: "🌏", politics: "⚖️", it: "💻", art: "🎨", pe: "🏀", other: "📚",
};

export function resourceCard(item) {
  const glyph = CATEGORY_GLYPHS[item.category] || "📚";
  const kindLabel = KIND_LABELS[item.kind] || "资源";
  return `
  <article class="res-card" data-res="${escapeHtml(item.id)}" tabindex="0" role="link"
    aria-label="${escapeHtml(item.title)}，${escapeHtml(kindLabel)}">
    <div class="res-cover ${coverClass(item.cover)}">
      <span class="glyph">${item.kind === "game" ? "🎮" : item.kind === "pkg" ? "📦" : glyph}</span>
      <span class="res-kind">${KIND_ICONS[item.kind] || ""} ${kindLabel}</span>
      ${item.featured ? `<span class="res-featured">${icon("star", 12)} 精选</span>` : ""}
    </div>
    <div class="res-body">
      <h3 class="res-title">${escapeHtml(item.title)}</h3>
      ${item.summary ? `<p class="res-desc">${escapeHtml(item.summary)}</p>` : ""}
      <div class="res-meta">
        <span class="author" title="${escapeHtml(item.author || "老师")}">${escapeHtml(item.author || "老师")}</span>
        <span class="dot"></span>
        <span class="cat">${CATEGORY_LABELS[item.category] || "综合"}</span>
        <span class="right">
          ${item.fileCount ? `<span>${icon("folder", 13)} ${item.fileCount}</span>` : ""}
          <span>${icon("eye", 14)} ${item.views ?? 0}</span>
          <span>${icon("heart", 14)} ${item.likes ?? 0}</span>
        </span>
      </div>
    </div>
  </article>`;
}

export function bindResourceCards(root) {
  root.querySelectorAll("[data-res]").forEach((el) => {
    el.addEventListener("click", () => (location.hash = "#/r/" + el.dataset.res));
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") location.hash = "#/r/" + el.dataset.res;
    });
  });
}

export function announcementItem(a) {
  return `<div class="ann-item">
    <div class="ann-ico">${icon("megaphone", 18)}</div>
    <div style="min-width:0;flex:1">
      <p class="ann-title">${escapeHtml(a.title)}${a.pinned ? '<span class="tag brand">置顶</span>' : ""}</p>
      <p class="ann-text">${escapeHtml(a.content || "")}</p>
      <div class="ann-meta">${escapeHtml(a.author || "")} · ${timeAgo(a.createdAt)}</div>
    </div>
  </div>`;
}

export function leaderboardRow(item) {
  const medal = item.rank === 1 ? "🥇" : item.rank === 2 ? "🥈" : item.rank === 3 ? "🥉" : item.rank;
  return `<div class="lb-row ${item.isMe ? "me" : ""}">
    <div class="lb-rank ${item.rank <= 3 ? "g" + item.rank : ""}">${medal}</div>
    ${avatarHtml(item.name, { size: 30 })}
    <div style="min-width:0">
      <div class="lb-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}${item.isMe ? ' <span class="tag brand">我</span>' : ""}</div>
      <div class="lb-sub">${item.minutes} 分钟 · ${item.points} 积分</div>
    </div>
    <div class="lb-val">${item.minutes}<span style="font-size:10px;color:var(--ink-3)"> min</span></div>
  </div>`;
}
