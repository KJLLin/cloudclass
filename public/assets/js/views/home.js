import { social, tasks, guest, cards } from "../api.js";
import { escapeHtml, icon, toast, skeletonGrid, emptyState, timeAgo, coverClass, CATEGORY_ICONS, countUp, prefersReducedMotion, activateRipples } from "../ui.js";
import { resourceCard, bindResourceCards, announcementItem, leaderboardRow } from "./components.js";
import { checkinSlot, mountCheckin, guestPreview } from "./checkin.js";
import { todaySlot, mountToday, prefetchToday } from "./today.js";
import { mountTabs, mountButton, mountCheckbox } from "../glass.js";

const BRAND_TINT = "bg-[#1967d2] text-white dark:bg-[#2b7de9]";

/** 把一个「主按钮 + 次按钮」的 .hero-actions 槽位升级成液态玻璃按钮（原生按钮仍是回退） */
function mountHeroActions(view, items) {
  view.querySelectorAll("[data-hero-btn]").forEach((host) => {
    const item = items[host.dataset.heroBtn];
    if (!item) return;
    mountButton(host, {
      label: item.label,
      icon: icon(item.icon, 18),
      iconPosition: item.iconPosition || "start",
      material: item.primary ? "tinted" : "clear",
      size: "lg",
      className: (item.primary ? BRAND_TINT + " " : "") + "hero-btn",
      onClick: item.onClick,
    });
  });
}

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return "夜深了";
  if (h < 11) return "早上好";
  if (h < 14) return "中午好";
  if (h < 18) return "下午好";
  return "晚上好";
}

function formatDue(iso) {
  const diff = Date.parse(iso) - Date.now();
  if (diff <= 0) return "已截止";
  let hours = Math.floor(diff / 3600000);
  let mins = Math.round((diff % 3600000) / 60000);
  if (mins === 60) {
    hours += 1;
    mins = 0;
  }
  if (hours <= 0) return `${Math.max(1, mins)} 分钟后`;
  return mins ? `${hours} 小时 ${mins} 分后` : `${hours} 小时后`;
}

export async function renderHome(view, ctx) {
  if (ctx.guest) return renderPublicHome(view, ctx);
  view.innerHTML = `
    <div class="hero skeleton" style="height:212px;border:0"></div>
    <div class="section">${skeletonGrid(4)}</div>`;

  prefetchToday();

  const [overview, board, profile, myTasks, cardSummary] = await Promise.all([
    social.overview(),
    social.leaderboard({ range: "week" }).catch(() => ({ items: [] })),
    social.profile().catch(() => ({ history: [] })),
    ctx.prefs.dueReminder && ctx.user.role === "student"
      ? tasks.list().catch(() => ({ items: [] }))
      : Promise.resolve({ items: [] }),
    cards.summary().catch(() => null),
  ]);
  const assetsOwned = cardSummary?.summary?.owned ?? null;

  const soon = (myTasks.items || [])
    .filter((t) => {
      if (!t.dueAt || t.myStatus === "submitted" || t.myStatus === "graded") return false;
      const due = Date.parse(t.dueAt);
      return due > Date.now() && due - Date.now() <= 24 * 3600 * 1000;
    })
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));

  const { stats, recent, featured, announcements } = overview;
  const user = ctx.user;
  const continueList = (profile.history || []).slice(0, 1);
  const isEmpty = stats.resources === 0;
  const staff = user.role !== "student";
  const intro = isEmpty
    ? staff
      ? "这是一间全新的云课堂，发布第一个课件就能开课了。"
      : "资源库还是空的，等老师上传第一节课件就能开始上课了。"
    : staff
    ? "课程内容都在这里，挑一个继续往下讲。"
    : `${stats.pendingTasks > 0 ? `还有 ${stats.pendingTasks} 个任务没完成，` : ""}挑一个课件，接着上次的进度往下学。`;

  // 学生关心自己的积分与任务，老师关心班级规模
  const metrics =
    user.role === "student"
      ? [
          [stats.resources, "教学资源"],
          [user.points, "我的积分"],
          [stats.pendingTasks, "待完成任务", stats.pendingTasks > 0],
          ...(assetsOwned !== null ? [[assetsOwned, "我的资产"]] : []),
        ]
      : [
          [stats.resources, "教学资源"],
          [stats.students, "在校学生"],
          [stats.teachers, "授课教师"],
          ...(assetsOwned !== null ? [[assetsOwned, "我的资产"]] : []),
        ];

  const recentCards = recent.slice(0, 4);
  const resourcePane = `<div class="${recentCards.length === 1 ? "resource-spotlight" : "card-grid wide home-res-grid"}" id="res-pane">${recentCards
    .map(resourceCard)
    .join("")}</div>`;

  const resume = continueList[0] || null;
  const continueBar = resume
    ? `<a class="continue-bar" href="#/r/${resume.id}">
        <span class="cb-ico">${icon("clock", 16)}</span>
        <span class="cb-copy"><b>继续上次</b><span>${escapeHtml(resume.title)} · ${timeAgo(resume.at)}学过</span></span>
        <span class="cb-go">接着学 ${icon("chevron", 15)}</span>
      </a>`
    : "";

  view.innerHTML = `
    <div class="home-intro">
    <div class="home-top">
    <section class="hero masthead">
      <div class="masthead-copy">
        <h1>${greeting()}，${escapeHtml(user.displayName)}</h1>
        <p>${intro}</p>
        <div class="hero-actions">
          ${
            isEmpty && staff
              ? `<span class="glass-btn-host" data-hero-btn="primary"><button class="btn" data-go="#/publish">${icon("upload", 18)} 发布第一个课件</button></span>
                 <span class="glass-btn-host" data-hero-btn="secondary"><button class="btn outline" data-go="#/admin">${icon("settings", 18)} 添加老师与学生</button></span>`
              : `<span class="glass-btn-host" data-hero-btn="primary"><button class="btn" data-go="#/library">${icon("book", 18)} 进入资源库</button></span>
                 <span class="glass-btn-host" data-hero-btn="secondary"><button class="btn outline" data-go="#/tasks">${icon("tasks", 18)} 查看我的任务</button></span>`
          }
        </div>
      </div>
      <div class="hero-stats">
        ${metrics
          .map(
            ([value, label, hot]) =>
              `<div class="hero-stat${hot ? " hot" : ""}"><b data-count="${value}">${value}</b><span>${label}</span></div>`
          )
          .join("")}
      </div>
    </section>
    </div>

    ${checkinSlot()}
    </div>

    ${todaySlot()}

    ${
      soon.length
        ? `<a class="due-banner" href="#/tasks">
            <span class="due-ico">${icon("clock", 18)}</span>
            <span class="due-copy">
              <b>${soon.length} 个任务将在 24 小时内截止</b>
              <span>${escapeHtml(soon.slice(0, 2).map((t) => t.title).join("、"))}${
                soon.length > 2 ? ` 等 ${soon.length} 个` : ""
              }</span>
            </span>
            <span class="due-time">最近 ${formatDue(soon[0].dueAt)}</span>
            ${icon("chevron", 16)}
          </a>`
        : ""
    }

    <section class="section">
      <div class="section-head">
        <h2 class="section-title">${icon("stack", 18)} ${recent.length ? "教学资源" : "开始使用"}</h2>
        <span class="spacer"></span>
        ${
          recent.length
            ? `<div class="glass-tabs-host res-switch-host" data-res-switch><div class="segmented sm res-switch" role="tablist" aria-label="资源排序">
                 <button class="active" role="tab" aria-selected="true" data-res-view="recent">最新发布</button>
                 ${featured.length ? `<button role="tab" aria-selected="false" data-res-view="popular">本周热门</button>` : ""}
               </div></div>`
            : ""
        }
        ${recent.length ? `<a class="link-more" href="#/library">全部资源</a>` : ""}
      </div>
      ${continueBar}
      ${
        recent.length
          ? resourcePane
          : staff
          ? `<div class="card start-guide">
               <div class="sg-head">
                 <div>
                   <h3>三步把课堂开起来</h3>
                   <p>系统刚装好，里面还没有任何演示内容，从这里开始最省事。</p>
                 </div>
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

    ${
      !announcements.length && !board.items.length
        ? `<div class="board-quiet section">
            ${icon("inbox", 18)}
            <p>公告和学习榜会在第一条内容发布后出现。</p>
            ${
              user.role !== "student"
                ? `<span class="glass-btn-host" data-ann-btn><button class="btn text sm" id="new-ann">发布公告</button></span>`
                : `<a class="link-more" href="#/library">去资源库</a>`
            }
          </div>`
        : `<div class="board-split card section">
            <section>
              <div class="section-head" style="margin-bottom:6px">
                <h2 class="section-title" style="font-size:15px">${icon("megaphone", 17)} 校园公告</h2>
                <span class="spacer"></span>
                ${user.role !== "student" ? `<span class="glass-btn-host" data-ann-btn><button class="btn text sm" id="new-ann">发布公告</button></span>` : ""}
              </div>
              <div class="ann-list">
                ${announcements.length ? announcements.map(announcementItem).join("") : `<div class="empty" style="padding:24px"><p>暂无公告</p></div>`}
              </div>
              <div class="ann-foot">${icon("megaphone", 13)} ${user.role === "student" ? "公告由任课教师与管理员发布" : "在右上角发布新公告，学生首页会实时看到"}</div>
            </section>

            <section>
              <div class="section-head" style="margin-bottom:6px">
                <h2 class="section-title" style="font-size:15px">${icon("trophy", 17)} 本周学习榜</h2>
                <span class="spacer"></span>
                <a class="link-more" href="#/me">我的数据</a>
              </div>
              ${board.items.length ? board.items.slice(0, 4).map(leaderboardRow).join("") : `<div class="empty" style="padding:24px"><p>本周还没有学习记录</p></div>`}
            </section>
          </div>`
    }
  `;

  bindResourceCards(view);
  view.querySelectorAll("[data-go]").forEach((el) => el.addEventListener("click", () => (location.hash = el.dataset.go)));
  mountHeroActions(view, {
    primary: isEmpty && staff
      ? { label: "发布第一个课件", icon: "upload", primary: true, onClick: () => (location.hash = "#/publish") }
      : { label: "进入资源库", icon: "book", primary: true, onClick: () => (location.hash = "#/library") },
    secondary: isEmpty && staff
      ? { label: "添加老师与学生", icon: "settings", onClick: () => (location.hash = "#/admin") }
      : { label: "查看我的任务", icon: "tasks", onClick: () => (location.hash = "#/tasks") },
  });
  mountCheckin(view, ctx);
  mountToday(view);

  if (featured.length) {
    const panes = {
      recent: recentCards.map(resourceCard).join(""),
      popular: featured.slice(0, 4).map(resourceCard).join(""),
    };
    const paneCounts = {
      recent: recentCards.length,
      popular: featured.slice(0, 4).length,
    };
    const pane = view.querySelector("#res-pane");
    let resView = "recent";
    const switchResView = (viewKey) => {
      if (!panes[viewKey] || viewKey === resView) return;
      resView = viewKey;
      view.querySelectorAll("[data-res-view]").forEach((x) => {
        const on = x.dataset.resView === viewKey;
        x.classList.toggle("active", on);
        x.setAttribute("aria-selected", String(on));
      });
      pane.className = paneCounts[viewKey] === 1 ? "resource-spotlight" : "card-grid wide home-res-grid";
      pane.innerHTML = panes[viewKey];
      bindResourceCards(pane);
      if (pane.animate && !prefersReducedMotion()) {
        pane.animate([{ opacity: .55 }, { opacity: 1 }], {
          duration: 180,
          easing: "cubic-bezier(.2, 0, 0, 1)",
        });
      }
    };
    // 原生回退按钮（玻璃未就绪时）
    view.querySelectorAll("[data-res-view]").forEach((b) =>
      b.addEventListener("click", () => switchResView(b.dataset.resView))
    );
    const resHost = view.querySelector("[data-res-switch]");
    if (resHost) {
      const opts = [...resHost.querySelectorAll("[data-res-view]")].map((b) => ({
        value: b.dataset.resView,
        label: b.textContent.trim(),
      }));
      mountTabs(resHost, {
        options: opts,
        value: "recent",
        size: "md",
        ariaLabel: "资源排序",
        onChange: (v) => switchResView(v),
      });
    }
  }
  view.querySelector("#new-ann")?.addEventListener("click", () => openAnnounceDialog(ctx));
  view.querySelector("#sg-ann")?.addEventListener("click", () => openAnnounceDialog(ctx));
  view.querySelectorAll("[data-ann-btn]").forEach((host) =>
    mountButton(host, {
      label: "发布公告",
      icon: icon("megaphone", 16),
      iconPosition: "start",
      material: "clear",
      size: "sm",
      className: "ann-glass-btn",
      onClick: () => openAnnounceDialog(ctx),
    })
  );
  mountMetricCount(view);
}

/** 首页数字先落 0 再滚到位：每次进入首页都演示一次 */
function mountMetricCount(view) {
  const nums = [...view.querySelectorAll(".hero-stat b[data-count]")];
  if (!nums.length) return;
  nums.forEach((el, i) => {
    const to = Number(el.dataset.count);
    if (!Number.isFinite(to) || to <= 0) return;
    el.textContent = "0";
    setTimeout(() => countUp(el, to), i * 45);
  });
}

async function renderPublicHome(view, ctx) {
  view.innerHTML = `
    <section class="hero pub-hero skeleton" style="height:200px;border:0"></section>
    <div class="checkin-slot" id="checkin-slot">${guestPreview()}</div>
    ${todaySlot()}
    <div class="section">${skeletonGrid(4)}</div>`;

  prefetchToday();

  let overview, board;
  try {
    const boardAllowed = ctx.guestPages.includes("leaderboard");
    [overview, board] = await Promise.all([
      guest.overview(),
      boardAllowed ? guest.leaderboard("week").catch(() => ({ items: [] })) : Promise.resolve({ items: [] }),
    ]);
  } catch (err) {
    if (err.code === "guest_off" || err.code === "guest_page") {
      const { renderLoginPrompt } = await import("./guest.js");
      return renderLoginPrompt(view, ctx, { title: "这里暂时不对访客开放", message: err.message });
    }
    view.innerHTML = `<div class="empty"><div class="ico">${icon("refresh", 44)}</div>
      <p>${escapeHtml(err.message || "加载失败")}</p><p><button class="btn tonal" data-retry>重新加载</button></p></div>`;
    return;
  }

  const { stats, latest, featured, announcements } = overview;
  const picks = (featured.length ? featured : latest).slice(0, 4);
  const canLibrary = ctx.guestPages.includes("library");
  const canBoard = ctx.guestPages.includes("leaderboard");
  const canAnn = ctx.guestPages.includes("announcements");

  const annCard = `<section>
    <div class="section-head" style="margin-bottom:6px">
      <h2 class="section-title" style="font-size:15px">${icon("megaphone", 17)} 校园公告</h2>
      <span class="spacer"></span>
      ${canAnn ? `<a class="link-more" href="#/announcements">全部</a>` : ""}
    </div>
    <div class="ann-list">
      ${announcements.length ? announcements.map(announcementItem).join("") : `<div class="empty" style="padding:24px"><p>暂无公告</p></div>`}
    </div>
    <div class="ann-foot">${icon("shield", 13)} 只展示面向全校的公告，班级公告登录后可见</div>
  </section>`;

  const boardCard = `<section>
    <div class="section-head" style="margin-bottom:6px">
      <h2 class="section-title" style="font-size:15px">${icon("trophy", 17)} 本周学习榜</h2>
      <span class="spacer"></span>
      ${canBoard ? `<a class="link-more" href="#/leaderboard">完整榜单</a>` : ""}
    </div>
    ${
      board.items.length
        ? board.items.slice(0, 4).map((it, i) =>
            leaderboardRow({ ...it, minutes: Math.round((it.seconds || 0) / 60), rank: i + 1, isMe: false })
          ).join("")
        : `<div class="empty" style="padding:24px"><p>本周还没有学习记录</p></div>`
    }
    <div class="ann-foot">${icon("shield", 13)} 访客看到的名字已匿名</div>
  </section>`;

  view.innerHTML = `
    <section class="hero masthead pub-hero">
      <div class="masthead-copy">
      <h1>先看看<span class="pub-title-keep">大家在学什么</span></h1>
      <p>${canLibrary ? "老师把互动课件、小游戏和练习放进了云课堂。下面这些资源对所有人公开，点开能看到简介；登录后就能真的上课件。" : "老师把互动课件、小游戏和练习放进了云课堂。登录后就能进入资源库，打开真正的课件。"}</p>
      <div class="hero-actions">
        <span class="glass-btn-host" data-hero-btn="primary"><button class="btn" data-login-cta>登录开始学习</button></span>
        ${canLibrary ? `<span class="glass-btn-host" data-hero-btn="secondary"><a class="btn outline" href="#/library">浏览资源库 ${icon("chevron", 16)}</a></span>` : ""}
      </div>
      </div>
      <div class="hero-stats">
        <div class="hero-stat"><b>${stats.resources}</b><span>公开资源</span></div>
        <div class="hero-stat"><b>${stats.students}</b><span>在校同学</span></div>
        <div class="hero-stat"><b>${stats.teachers}</b><span>授课教师</span></div>
        <div class="hero-stat"><b>${stats.views}</b><span>累计浏览</span></div>
      </div>
    </section>

    ${checkinSlot()}

    ${todaySlot()}

    ${
      canLibrary || picks.length
        ? `<section class="section">
            <div class="section-head">
              <h2 class="section-title">${icon("stack", 19)} ${featured.length ? "老师推荐" : "最近上传"}</h2>
              <span class="spacer"></span>
              ${
                canLibrary
                  ? `<a class="link-more" href="#/library">全部资源</a>`
                  : `<a class="link-more" href="#/login">登录后查看全部</a>`
              }
            </div>
            ${
              picks.length
                ? `<div class="${picks.length === 1 ? "resource-spotlight" : "card-grid wide"}">${picks.map(resourceCard).join("")}</div>`
                : `<div class="empty"><div class="ico">${icon("folder", 44)}</div><p>还没有公开资源</p></div>`
            }
            ${!canLibrary && picks.length ? `<p class="picks-note">这些资源对所有人公开。登录后可以打开课件、记录学习进度。</p>` : ""}
          </section>`
        : ""
    }

    ${
      canAnn || canBoard
        ? !announcements.length && !board.items.length
          ? `<div class="board-quiet section">
              ${icon("inbox", 18)}
              <p>公告和学习榜会在第一条内容发布后出现。</p>
              ${canLibrary ? `<a class="link-more" href="#/library">去资源库</a>` : ""}
            </div>`
          : `<div class="board-split card section">${canAnn ? annCard : ""}${canBoard ? boardCard : ""}</div>`
        : ""
    }`;

  bindResourceCards(view);
  view.querySelectorAll("[data-login-cta]").forEach((b) => b.addEventListener("click", () => ctx.login && ctx.login()));
  mountHeroActions(view, {
    primary: { label: "登录开始学习", icon: "sparkle", primary: true, iconPosition: "start", onClick: () => ctx.login && ctx.login() },
    secondary: canLibrary
      ? { label: "浏览资源库", icon: "chevron", iconPosition: "end", onClick: () => (location.hash = "#/library") }
      : null,
  });
  mountCheckin(view, ctx);
  mountToday(view);
}

function openAnnounceDialog(ctx) {
  const dlg = document.createElement("dialog");
  dlg.className = "modal";
  dlg.innerHTML = `<div class="modal-inner">
    <div class="modal-head"><h3>发布校园公告</h3><span class="spacer"></span>
      <button type="button" class="icon-btn modal-x" data-cancel aria-label="关闭">${icon("close", 18)}</button></div>
    <form id="ann-form">
      <div class="field"><label>标题</label>
        <input class="input" name="title" maxlength="60" placeholder="例如：本周学习任务已发布" required /></div>
      <div class="field"><label>内容</label>
        <textarea class="textarea" name="content" placeholder="写点想告诉同学们的事…"></textarea></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="field"><label>班级（留空为全校）</label>
          <input class="input" name="className" placeholder="例如 初二(3)班" /></div>
        <div class="field"><label>是否置顶</label>
          <div class="glass-check-host ann-pin-host" data-pin-host style="min-height:44px;align-items:center">
            <label style="display:flex;gap:8px;align-items:center;font-size:13px;color:var(--ink-2)">
              <input type="checkbox" name="pinned" style="width:16px;height:16px;accent-color:var(--brand)" /> 置顶显示
            </label>
          </div></div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn ghost" data-cancel>取消</button>
        <button class="btn" type="submit">发布</button>
      </div>
    </form>
  </div>`;
  document.body.appendChild(dlg);
  dlg.showModal();
  dlg.querySelectorAll("[data-cancel]").forEach((b) => b.addEventListener("click", () => dlg.close()));
  dlg.addEventListener("close", () => setTimeout(() => dlg.remove(), 60));
  activateRipples(dlg);
  let annPinned = false;
  const pinNative = dlg.querySelector('input[name="pinned"]');
  pinNative?.addEventListener("change", () => {
    annPinned = pinNative.checked;
  });
  const pinHost = dlg.querySelector("[data-pin-host]");
  if (pinHost) {
    mountCheckbox(pinHost, {
      checked: annPinned,
      label: "置顶显示",
      size: "md",
      color: "#1967d2",
      onChange: (next) => {
        annPinned = next;
      },
    });
  }
  const annForm = dlg.querySelector("#ann-form");
  const annBtn = annForm.querySelector('button[type="submit"]');
  let annBusy = false;
  annForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (annBusy) return; // 连点两次「发布」只发一条公告
    annBusy = true;
    const prev = annBtn?.textContent || "发布";
    if (annBtn) {
      annBtn.disabled = true;
      annBtn.textContent = "发布中…";
    }
    const data = new FormData(e.target);
    try {
      await social.announce({
        title: data.get("title"),
        content: data.get("content"),
        className: data.get("className"),
        pinned: annPinned,
      });
      dlg.close();
      toast("公告已发布", "success");
      ctx.refresh();
    } catch (err) {
      toast(err.message, "error");
      annBusy = false;
      if (annBtn) {
        annBtn.disabled = false;
        annBtn.textContent = prev;
      }
    }
  });
}
