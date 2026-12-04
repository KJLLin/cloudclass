import { escapeHtml, coverClass, CATEGORY_LABELS, CATEGORY_ICONS, KIND_LABELS, KIND_ICONS, avatarHtml, timeAgo, icon } from "../ui.js";

function coverGlyph(item) {
  const name = item.kind === "game" ? "game" : item.kind === "pkg" ? "package" : CATEGORY_ICONS[item.category] || "stack";
  return icon(name, 46);
}

export function resourceCard(item) {
  const kindLabel = KIND_LABELS[item.kind] || "资源";
  return `
  <article class="res-card" data-res="${escapeHtml(item.id)}" tabindex="0" role="link"
    aria-label="${escapeHtml(item.title)}，${escapeHtml(kindLabel)}">
    <div class="res-cover ${coverClass(item.cover)}">
      <span class="glyph">${coverGlyph(item)}</span>
      <span class="res-kind">${icon(KIND_ICONS[item.kind] || "file", 13)} ${kindLabel}</span>
      ${item.featured ? `<span class="res-featured">${icon("star", 12)} 精选</span>` : ""}
    </div>
    <div class="res-body">
      <h3 class="res-title">${escapeHtml(item.title)}</h3>
      ${item.summary ? `<p class="res-desc">${escapeHtml(item.summary)}</p>` : ""}
      <div class="res-meta">
        <span class="author" title="${escapeHtml(item.author || "老师")}">${escapeHtml(item.author || "老师")}</span>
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
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        location.hash = "#/r/" + el.dataset.res;
      }
    });
  });
}

export function announcementItem(a) {
  return `<div class="ann-item">
    <div class="ann-ico">${icon("megaphone", 18)}</div>
    <div style="min-width:0;flex:1">
      <p class="ann-title">${escapeHtml(a.title)}${a.pinned ? '<span class="tag brand">置顶</span>' : ""}</p>
      <p class="ann-text">${escapeHtml(a.content || "")}</p>
      <div class="ann-meta"><span>${escapeHtml(a.author || "")}</span><span class="muted">${timeAgo(a.createdAt)}</span></div>
    </div>
  </div>`;
}

export function leaderboardRow(item) {
  return `<div class="lb-row ${item.isMe ? "me" : ""}">
    <div class="lb-rank ${item.rank <= 3 ? "g" + item.rank : ""}">${item.rank}</div>
    ${avatarHtml(item.name, { size: 30, avatar: item.avatar })}
    <div style="min-width:0">
      <div class="lb-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}${item.isMe ? ' <span class="tag brand">我</span>' : ""}</div>
      <div class="lb-sub"><span>${item.minutes} 分钟</span><span class="muted">${item.points} 积分</span></div>
    </div>
    <div class="lb-val">${item.minutes}<span style="font-size:10px;color:var(--ink-3)"> min</span></div>
  </div>`;
}
