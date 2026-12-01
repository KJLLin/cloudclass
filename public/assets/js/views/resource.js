import { resources } from "../api.js";
import {
  escapeHtml, icon, toast, timeAgo, confirmDialog, avatarHtml, emptyState,
  CATEGORY_LABELS, KIND_LABELS, coverClass,
} from "../ui.js";

export async function renderResource(view, ctx, id) {
  view.innerHTML = `<div class="skeleton" style="height:420px;border-radius:28px"></div>`;

  let data;
  try {
    data = await resources.get(id);
  } catch (err) {
    view.innerHTML = `<div class="empty" style="padding-top:12vh"><div class="ico">🔒</div>
      <p>${escapeHtml(err.message)}</p><p><a class="btn tonal" href="#/library">返回资源库</a></p></div>`;
    return;
  }

  const r = data.resource;
  const canEdit = ctx.user.role === "admin" || r.authorId === ctx.user.id;
  const commentsData = await resources.comments(id).catch(() => ({ items: [] }));
  const related = await resources
    .list({ category: r.category, size: 4, sort: "popular" })
    .catch(() => ({ items: [] }));

  const player =
    r.kind === "link"
      ? `<div style="padding:56px 24px;text-align:center">
           <div style="font-size:44px;margin-bottom:10px">🔗</div>
           <h3 style="margin:0 0 6px">这是一个外部学习链接</h3>
           <p style="color:var(--ink-3);font-size:13px;margin:0 0 18px">${escapeHtml(r.linkUrl)}</p>
           <a class="btn" href="${escapeHtml(r.linkUrl)}" target="_blank" rel="noopener">在新窗口打开 ${icon("link", 16)}</a>
         </div>`
      : `<iframe src="/files/${r.id}" title="${escapeHtml(r.title)}"
            sandbox="allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock allow-downloads"
            loading="lazy" referrerpolicy="no-referrer"></iframe>`;

  view.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px">
      <button class="icon-btn" onclick="history.back()" aria-label="返回">${icon("back", 20)}</button>
      <div style="font-size:12.5px;color:var(--ink-3)">
        <a href="#/library">资源库</a> / ${CATEGORY_LABELS[r.category] || "综合"} / ${escapeHtml(r.title)}
      </div>
    </div>

    <div class="detail-grid">
      <div>
        <div class="res-head">
          <h1>${escapeHtml(r.title)}</h1>
          <p>${escapeHtml(r.summary || "这个资源还没有简介")}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <span class="tag brand">${CATEGORY_LABELS[r.category] || "综合"}</span>
            ${(r.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}
            ${r.visibility === "class" ? `<span class="tag amber">仅 ${escapeHtml(r.className || "本班")} 可见</span>` : ""}
            <span style="font-size:12px;color:var(--ink-3);margin-left:4px">由 ${escapeHtml(r.author)} 发布于 ${timeAgo(r.createdAt)}</span>
          </div>
        </div>

        <div class="player">
          <div class="player-bar">
            <span class="dot-red"></span>
            <span>${escapeHtml(r.title)}</span>
            <span class="spacer"></span>
            <span class="pill">${KIND_LABELS[r.kind] || "资源"}</span>
            ${r.kind !== "link" ? `<button class="pill" id="fullscreen" style="border:0;cursor:pointer">全屏</button>` : ""}
          </div>
          ${player}
        </div>

        <div class="card" style="margin-top:16px;padding:14px 18px">
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            <button class="btn ${r.liked ? "tonal" : "outline"}" id="like-btn">
              ${icon("heart", 17)} <span id="like-count">${r.likes}</span> 人觉得有用
            </button>
            ${ctx.user.role !== "student" ? `<button class="btn outline" id="assign-btn">${icon("tasks", 17)} 作为任务发布</button>` : ""}
            ${canEdit ? `<button class="btn ghost" id="edit-btn">${icon("edit", 17)} 编辑</button>
            <button class="btn ghost" id="del-btn" style="color:var(--red)">${icon("trash", 17)} 删除</button>` : ""}
            <span class="spacer" style="flex:1"></span>
            <button class="btn ghost" id="copy-link">${icon("link", 17)} 复制链接</button>
            <a class="btn ghost" href="/files/${r.id}" target="_blank" rel="noopener">${icon("play", 17)} 新窗口</a>
          </div>
        </div>

        <div class="card" style="margin-top:20px">
          <div class="section-head" style="margin-bottom:8px">
            <h2 class="section-title" style="font-size:15px">${icon("message", 18)} 讨论 (${commentsData.items.length})</h2>
          </div>
          <div id="comments">${renderComments(commentsData.items, ctx)}</div>
          <div style="display:flex;gap:10px;margin-top:14px">
            ${avatarHtml(ctx.user.displayName, { size: 34 })}
            <input class="input" id="comment-input" placeholder="说点什么，和同学一起讨论…" maxlength="500" />
            <button class="btn" id="comment-btn">发送</button>
          </div>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:20px">
        <div class="card">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
            ${avatarHtml(r.author, { size: 44 })}
            <div>
              <div style="font-weight:600;font-size:14px">${escapeHtml(r.author)}</div>
              <div style="font-size:11.5px;color:var(--ink-3)">发布于 ${timeAgo(r.createdAt)}</div>
            </div>
          </div>
          <div class="meta-list">
            <div class="meta-row"><span class="k">资源类型</span><span class="v">${KIND_LABELS[r.kind] || "资源"}</span></div>
            <div class="meta-row"><span class="k">所属学科</span><span class="v">${CATEGORY_LABELS[r.category] || "综合"}</span></div>
            <div class="meta-row"><span class="k">观看次数</span><span class="v">${r.views}</span></div>
            <div class="meta-row"><span class="k">点赞数</span><span class="v">${r.likes}</span></div>
            ${r.size ? `<div class="meta-row"><span class="k">文件大小</span><span class="v">${(r.size / 1024).toFixed(1)} KB</span></div>` : ""}
          </div>
        </div>

        ${
          related.items.filter((x) => x.id !== r.id).length
            ? `<div class="card">
                <h2 class="section-title" style="font-size:15px;margin-bottom:10px">${icon("sparkle", 17)} 同类资源</h2>
                ${related.items
                  .filter((x) => x.id !== r.id)
                  .slice(0, 4)
                  .map(
                    (x) => `<a href="#/r/${x.id}" style="display:flex;gap:12px;align-items:center;padding:9px 0;border-bottom:1px solid var(--line)">
                      <div class="${coverClass(x.cover)}" style="width:44px;height:44px;border-radius:12px;display:grid;place-items:center;flex:none">📘</div>
                      <div style="min-width:0"><div style="font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(x.title)}</div>
                      <div style="font-size:11px;color:var(--ink-3)">${x.views} 次观看 · ${escapeHtml(x.author)}</div></div>
                    </a>`
                  )
                  .join("")}
              </div>`
            : ""
        }
      </div>
    </div>`;

  // 学习时长统计（每 30 秒上报一次）
  if (r.kind !== "link") {
    let pending = 0;
    const tick = setInterval(() => {
      if (document.hidden) return;
      pending += 30;
      resources.progress(r.id, 30).catch(() => {});
    }, 30000);
    window.addEventListener("hashchange", () => clearInterval(tick), { once: true });
  }

  const fsBtn = view.querySelector("#fullscreen");
  if (fsBtn) {
    fsBtn.addEventListener("click", () => {
      const frame = view.querySelector("iframe");
      if (frame && frame.requestFullscreen) frame.requestFullscreen();
    });
  }

  view.querySelector("#copy-link")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast("链接已复制", "success");
    } catch {
      toast("复制失败，请手动复制地址栏", "error");
    }
  });

  const likeBtn = view.querySelector("#like-btn");
  likeBtn?.addEventListener("click", async () => {
    if (likeBtn.disabled) return;
    likeBtn.disabled = true;
    try {
      const res = await resources.like(r.id);
      r.liked = res.liked;
      r.likes += res.liked ? 1 : -1;
      view.querySelector("#like-count").textContent = r.likes;
      likeBtn.classList.toggle("tonal", r.liked);
      likeBtn.classList.toggle("outline", !r.liked);
      likeBtn.classList.remove("pop");
      void likeBtn.offsetWidth;
      likeBtn.classList.add("pop");
    } catch (err) {
      toast(err.message, "error");
    }
    likeBtn.disabled = false;
  });

  view.querySelector("#comment-btn")?.addEventListener("click", async () => {
    const input = view.querySelector("#comment-input");
    const content = input.value.trim();
    if (!content) return;
    try {
      await resources.comment(r.id, content);
      input.value = "";
      const fresh = await resources.comments(r.id);
      view.querySelector("#comments").innerHTML = renderComments(fresh.items, ctx);
      bindCommentDelete(view, ctx);
      toast("评论成功", "success");
    } catch (err) {
      toast(err.message, "error");
    }
  });

  view.querySelector("#comment-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") view.querySelector("#comment-btn").click();
  });

  view.querySelector("#edit-btn")?.addEventListener("click", () => (location.hash = "#/publish?id=" + r.id));

  view.querySelector("#del-btn")?.addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "删除资源", message: `确定删除「${r.title}」吗？该操作不可恢复。`, okText: "删除", danger: true });
    if (!ok) return;
    try {
      await resources.remove(r.id);
      toast("已删除", "success");
      location.hash = "#/library";
    } catch (err) {
      toast(err.message, "error");
    }
  });

  view.querySelector("#assign-btn")?.addEventListener("click", () => {
    location.hash = "#/tasks?new=1&resource=" + r.id;
  });

  bindCommentDelete(view, ctx);
}

function renderComments(items, ctx) {
  if (!items.length) return `<div class="empty" style="padding:22px"><p>还没有评论，来抢沙发吧</p></div>`;
  return items
    .map(
      (c) => `<div class="comment">
        ${avatarHtml(c.author, { size: 32 })}
        <div class="comment-body">
          <div class="comment-head"><b>${escapeHtml(c.author)}</b>
            ${c.role !== "student" ? '<span class="tag brand">老师</span>' : ""}
            <span class="time">${timeAgo(c.createdAt)}</span>
            ${c.userId === ctx.user.id || ctx.user.role !== "student" ? `<button class="icon-btn" style="width:24px;height:24px;margin-left:auto" data-del-comment="${c.id}" title="删除">${icon("trash", 13)}</button>` : ""}
          </div>
          <div class="comment-text">${escapeHtml(c.content)}</div>
        </div>
      </div>`
    )
    .join("");
}

function bindCommentDelete(view, ctx) {
  view.querySelectorAll("[data-del-comment]").forEach((btn) => {
    btn.onclick = async () => {
      try {
        await fetch(`/api/comments/${btn.dataset.delComment}`, { method: "DELETE", credentials: "same-origin" });
        btn.closest(".comment").remove();
      } catch {
        toast("删除失败", "error");
      }
    };
  });
}
