import { social } from "../api.js";
import { escapeHtml, icon, toast, skeletonGrid, emptyState, timeAgo } from "../ui.js";
import { resourceCard, bindResourceCards, announcementItem, leaderboardRow, CATEGORY_GLYPHS } from "./components.js";
import { coverClass } from "../ui.js";

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return "夜深了";
  if (h < 11) return "早上好";
  if (h < 14) return "中午好";
  if (h < 18) return "下午好";
  return "晚上好";
}

export async function renderHome(view, ctx) {
  view.innerHTML = `
    <div class="hero skeleton" style="height:240px;border:0"></div>
    <div class="stats">${Array.from({ length: 4 })
      .map(() => `<div class="stat-card"><div class="skeleton" style="width:44px;height:44px;border-radius:14px"></div>
        <div style="flex:1"><div class="skeleton" style="height:18px;width:60%;margin-bottom:6px"></div>
        <div class="skeleton" style="height:11px;width:40%"></div></div></div>`)
      .join("")}</div>
    <div class="section">${skeletonGrid(4)}</div>`;

  const [overview, board, profile] = await Promise.all([
    social.overview(),
    social.leaderboard({ range: "week" }).catch(() => ({ items: [] })),
    social.profile().catch(() => ({ history: [] })),
  ]);

  const { stats, recent, featured, announcements } = overview;
  const user = ctx.user;
  const continueList = (profile.history || []).slice(0, 4);
  const isEmpty = stats.resources === 0;
  const staff = user.role !== "student";
  const intro = isEmpty
    ? staff
      ? "这是一间全新的云课堂，发布第一个课件就能开课了。"
      : "资源库还是空的，等老师上传第一节课件就能开始上课了。"
    : `${stats.pendingTasks > 0 ? `你还有 <b>${stats.pendingTasks}</b> 个任务没有完成，` : ""}今天也来探索一点新知识吧。云课堂已经为你准备了 ${stats.resources} 个互动资源。`;

  view.innerHTML = `
    <section class="hero">
      <h1>${greeting()}，${escapeHtml(user.displayName)} 👋</h1>
      <p>${intro}</p>
      <div class="hero-actions">
        ${
          isEmpty && staff
            ? `<button class="btn" data-go="#/publish">${icon("upload", 18)} 发布第一个课件</button>
               <button class="btn outline" data-go="#/admin">${icon("settings", 18)} 添加老师与学生</button>`
            : `<button class="btn" data-go="#/library">${icon("book", 18)} 进入资源库</button>
               <button class="btn outline" data-go="#/tasks">${icon("tasks", 18)} 查看我的任务</button>`
        }
      </div>
      <div class="hero-stats">
        <div class="hero-stat"><b>${stats.resources}</b><span>教学资源</span></div>
        <div class="hero-stat"><b>${stats.students}</b><span>在校学生</span></div>
        <div class="hero-stat"><b>${stats.teachers}</b><span>授课教师</span></div>
        <div class="hero-stat"><b>${stats.myMinutes}</b><span>我的学习分钟</span></div>
      </div>
    </section>

    <section class="stats">
      <div class="stat-card"><div class="stat-ico blue">${icon("book", 21)}</div>
        <div><div class="stat-num">${stats.resources}</div><div class="stat-label">可用资源</div></div></div>
      <div class="stat-card"><div class="stat-ico amber">${icon("star", 21)}</div>
        <div><div class="stat-num">${user.points}</div><div class="stat-label">我的积分</div></div></div>
      <div class="stat-card"><div class="stat-ico green">${icon("clock", 21)}</div>
        <div><div class="stat-num">${stats.myMinutes}</div><div class="stat-label">学习时长（分钟）</div></div></div>
      <div class="stat-card"><div class="stat-ico violet">${icon("tasks", 21)}</div>
        <div><div class="stat-num">${stats.pendingTasks}</div><div class="stat-label">待完成任务</div></div></div>
    </section>

    ${
      continueList.length
        ? `<section class="section">
            <div class="section-head">
              <h2 class="section-title">${icon("clock", 19)} 继续学习</h2>
              <span class="spacer"></span>
              <a class="link-more" href="#/me">学习档案 ${icon("chevron", 14)}</a>
            </div>
            <div style="display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr))">
              ${continueList
                .map(
                  (h) => `<a class="card" href="#/r/${h.id}" style="display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:18px">
                    <div class="${coverClass(h.cover)}" style="width:46px;height:46px;border-radius:14px;display:grid;place-items:center;flex:none;font-size:20px">${
                      CATEGORY_GLYPHS[h.category] || "📘"
                    }</div>
                    <div style="min-width:0">
                      <div style="font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(h.title)}</div>
                      <div style="font-size:11.5px;color:var(--ink-3)">${timeAgo(h.at)}学习过</div>
                    </div>
                  </a>`
                )
                .join("")}
            </div>
          </section>`
        : ""
    }

    <section class="section">
      <div class="section-head">
        <h2 class="section-title">${icon("sparkle", 19)} 最新发布</h2>
        <span class="spacer"></span>
        <a class="link-more" href="#/library">全部资源 ${icon("chevron", 14)}</a>
      </div>
      ${
        recent.length
          ? `<div class="grid wide">${recent.slice(0, 6).map(resourceCard).join("")}</div>`
          : staff
          ? `<div class="card start-guide">
               <div class="sg-head">
                 <div>
                   <h3>三步把课堂开起来</h3>
                   <p>系统刚装好，里面还没有任何演示内容，从这里开始最省事。</p>
                 </div>
                 <span class="tag brand">第一次使用</span>
               </div>
               <div class="sg-steps">
                 <a class="sg-step" href="#/publish">
                   <span class="sg-num">1</span>
                   <div><b>发布第一个课件</b><span>单个 HTML 或整个 zip 课件包都行，传完学生就能点开</span></div>
                   ${icon("chevron", 16)}
                 </a>
                 <a class="sg-step" href="#/admin">
                   <span class="sg-num">2</span>
                   <div><b>添加老师与学生</b><span>在管理后台建账号，或把注册链接发给同学</span></div>
                   ${icon("chevron", 16)}
                 </a>
                 <button class="sg-step" id="sg-ann">
                   <span class="sg-num">3</span>
                   <div><b>发一条校园公告</b><span>告诉大家云课堂已经上线</span></div>
                   ${icon("chevron", 16)}
                 </button>
               </div>
             </div>`
          : emptyState("还没有教学资源", "等老师发布第一个课件吧")
      }
    </section>

    <div class="duo section">
      <div class="card">
        <div class="section-head" style="margin-bottom:6px">
          <h2 class="section-title" style="font-size:15px">${icon("megaphone", 18)} 校园公告</h2>
          <span class="spacer"></span>
          ${user.role !== "student" ? `<button class="btn text sm" id="new-ann">发布公告</button>` : ""}
        </div>
        <div class="ann-list">
          ${announcements.length ? announcements.map(announcementItem).join("") : `<div class="empty" style="padding:24px"><p>暂无公告</p></div>`}
        </div>
        <div class="ann-foot">${icon("megaphone", 13)} ${user.role === "student" ? "公告由任课教师与管理员发布" : "在右上角发布新公告，学生首页会实时看到"}</div>
      </div>

      <div class="card">
        <div class="section-head" style="margin-bottom:6px">
          <h2 class="section-title" style="font-size:15px">${icon("trophy", 18)} 本周学习榜</h2>
          <span class="spacer"></span>
          <a class="link-more" href="#/me">我的数据</a>
        </div>
        ${board.items.length ? board.items.slice(0, 6).map(leaderboardRow).join("") : `<div class="empty" style="padding:24px"><p>本周还没有学习记录</p></div>`}
      </div>
    </div>

    ${
      featured.length
        ? `<section class="section">
            <div class="section-head">
              <h2 class="section-title">${icon("flame", 19)} 大家都在用</h2>
              <span class="spacer"></span>
              <a class="link-more" href="#/library?sort=popular">查看热门 ${icon("chevron", 14)}</a>
            </div>
            <div class="grid wide">${featured.map(resourceCard).join("")}</div>
          </section>`
        : ""
    }
  `;

  bindResourceCards(view);
  view.querySelectorAll("[data-go]").forEach((el) => el.addEventListener("click", () => (location.hash = el.dataset.go)));

  view.querySelector("#new-ann")?.addEventListener("click", () => openAnnounceDialog(ctx));
  view.querySelector("#sg-ann")?.addEventListener("click", () => openAnnounceDialog(ctx));
}

function openAnnounceDialog(ctx) {
  const dlg = document.createElement("dialog");
  dlg.className = "modal";
  dlg.innerHTML = `<div class="modal-inner">
    <div class="modal-head"><h3>发布校园公告</h3></div>
    <form id="ann-form">
      <div class="field"><label>标题</label>
        <input class="input" name="title" maxlength="60" placeholder="例如：本周学习任务已发布" required /></div>
      <div class="field"><label>内容</label>
        <textarea class="textarea" name="content" placeholder="写点想告诉同学们的事…"></textarea></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="field"><label>班级（留空为全校）</label>
          <input class="input" name="className" placeholder="例如 初二(3)班" /></div>
        <div class="field"><label>是否置顶</label>
          <label style="display:flex;gap:8px;align-items:center;font-size:13px;color:var(--ink-2);margin-top:8px">
            <input type="checkbox" name="pinned" style="width:16px;height:16px;accent-color:var(--brand)" /> 置顶显示
          </label></div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn ghost" data-cancel>取消</button>
        <button class="btn" type="submit">发布</button>
      </div>
    </form>
  </div>`;
  document.body.appendChild(dlg);
  dlg.showModal();
  dlg.querySelector("[data-cancel]").addEventListener("click", () => dlg.close());
  dlg.addEventListener("close", () => setTimeout(() => dlg.remove(), 60));
  dlg.querySelector("#ann-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(e.target);
    try {
      await social.announce({
        title: data.get("title"),
        content: data.get("content"),
        className: data.get("className"),
        pinned: data.get("pinned") === "on",
      });
      dlg.close();
      toast("公告已发布", "success");
      ctx.refresh();
    } catch (err) {
      toast(err.message, "error");
    }
  });
}
