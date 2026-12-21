import { guest, social } from "../api.js";
import { escapeHtml, icon, skeletonGrid } from "../ui.js";
import { mountTabs, mountButton } from "../glass.js";

const BRAND_TINT = "bg-[#1967d2] text-white dark:bg-[#2b7de9]";

export const GUEST_PAGE_META = [
  { key: "home", label: "首页", hash: "#/", icon: "home", title: "首页" },
  { key: "library", label: "资源库", hash: "#/library", icon: "book", title: "资源库" },
  { key: "leaderboard", label: "排行榜", hash: "#/leaderboard", icon: "trophy", title: "排行榜" },
  { key: "announcements", label: "公告", hash: "#/announcements", icon: "megaphone", title: "公告" },
];

function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

function fmtMinutes(minutes) {
  if (minutes < 60) return `${minutes} 分钟`;
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
}

const PAGE_LABELS = { home: "首页", library: "资源库", leaderboard: "排行榜", announcements: "公告" };

export function renderLoginPrompt(view, ctx, { title = "这个页面需要登录", message = "", feature = "" } = {}) {
  const allowed = ctx.guestPages || [];
  const pages = allowed.map((p) => PAGE_LABELS[p]).filter(Boolean);
  const fallback = allowed[0] && allowed[0] !== "home" ? allowed[0] : "home";
  const fallbackHash = fallback === "home" ? "#/" : `#/${fallback}`;
  const fallbackLabel = fallback === "home" ? "回到首页" : `浏览${PAGE_LABELS[fallback]}`;
  const allowedText = pages.length ? `访客现在可以浏览${pages.join("、")}。` : "管理员暂时没有开放访客浏览。";
  view.innerHTML = `<div class="guest-gate">
    <div class="gg-ico">${icon("lock", 28)}</div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message || `${feature || "这个页面"}登录后才可用。${allowedText}`)}</p>
    <div class="gg-acts">
      <span class="glass-btn-host" data-gg-login><button class="btn" data-login-cta>登录账号</button></span>
      <a class="btn text" href="${fallbackHash}">${fallbackLabel}</a>
    </div>
  </div>`;
  view.querySelectorAll("[data-login-cta]").forEach((b) => b.addEventListener("click", () => ctx.login && ctx.login()));
  const ggHost = view.querySelector("[data-gg-login]");
  if (ggHost) {
    mountButton(ggHost, {
      label: "登录账号",
      material: "tinted",
      size: "md",
      className: BRAND_TINT,
      onClick: () => ctx.login && ctx.login(),
    });
  }
}

export async function renderLeaderboard(view, ctx) {
  const range = ctx.params.get("range") === "all" ? "all" : "week";
  view.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">学习排行榜</h1>
        <p class="page-sub">${
          ctx.guest
            ? "按学习时长和积分排出名次。为保护隐私，访客看到的名字已匿名，也不显示班级。"
            : "按学习时长和积分排名；是否匿名由每位同学在设置里决定。"
        }</p>
      </div>
    </div>
    <div class="glass-tabs-host guest-seg-host" data-range-host>
      <div class="guest-seg" role="tablist" aria-label="时间范围">
        <button class="${range === "week" ? "active" : ""}" data-range="week" role="tab" aria-selected="${range === "week"}">本周</button>
        <button class="${range === "all" ? "active" : ""}" data-range="all" role="tab" aria-selected="${range === "all"}">累计</button>
      </div>
    </div>
    <div id="rank-body">${skeletonGrid(1)}</div>`;

  const body = view.querySelector("#rank-body");
  let loadSeq = 0;
  const load = async (r) => {
    const seq = ++loadSeq;
    body.innerHTML = `<div class="guest-board-skel">${Array.from({ length: 6 }, () => "<i></i>").join("")}</div>`;
    try {
      const data = ctx.guest ? await guest.leaderboard(r) : await social.leaderboard({ range: r });
      if (seq !== loadSeq) return;
      const items = data.items || [];
      body.innerHTML = items.length
        ? `<ol class="guest-board">
            <li class="gb-head"><span>名次</span><span>同学</span><span>积分</span><span>学习时长</span></li>
            ${items
              .map((it) => {
                const name = ctx.guest ? it.name : it.name;
                const minutes = ctx.guest ? Math.round((it.seconds || 0) / 60) : it.minutes || 0;
                return `<li class="${it.rank <= 3 ? "top" : ""} ${it.isMe ? "me" : ""}">
                  <span class="gb-rank">${it.rank}</span>
                  <span class="gb-name">${escapeHtml(name)}${it.isMe ? ` <span class="tag brand">我</span>` : ""}</span>
                  <span class="gb-points">${it.points}</span>
                  <span class="gb-time">${fmtMinutes(minutes)}</span>
                </li>`;
              })
              .join("")}
          </ol>
          ${
            ctx.guest
              ? `<p class="guest-fineprint">${icon("shield", 14)} 匿名名次每天重新排列，登录后才能看到自己和同学的完整榜单。</p>`
              : itNote(ctx)
          }`
        : `<div class="guest-empty">${icon("trophy", 30)}<p>这周还没有学习记录。</p>${
            ctx.guest ? `<button class="btn tonal" data-login-cta>登录</button>` : ""
          }</div>`;
      body.querySelectorAll("[data-login-cta]").forEach((b) => b.addEventListener("click", () => ctx.login && ctx.login()));
    } catch (err) {
      if (seq !== loadSeq) return;
      if (err.code === "guest_off" || err.code === "guest_page") {
        renderLoginPrompt(view, ctx, { title: "这里暂时不对访客开放", message: err.message });
        return;
      }
      body.innerHTML = `<div class="guest-empty">${icon("refresh", 28)}<p>${escapeHtml(err.message || "加载失败")}</p>
        <button class="btn tonal sm" data-retry>重试</button></div>`;
      // 只重拉榜单，不触发全局的整页重路由
      body.querySelector("[data-retry]")?.addEventListener("click", (e) => {
        e.stopPropagation();
        load(r);
      });
    }
  };

  const itNote = (c) => `<p class="guest-fineprint">${icon("lock", 14)} 只有你自己和老师能看到完整学习数据。</p>`;

  view.querySelectorAll("[data-range]").forEach((b) =>
    b.addEventListener("click", () => {
      const r = b.dataset.range;
      view.querySelectorAll("[data-range]").forEach((x) => {
        x.classList.toggle("active", x === b);
        x.setAttribute("aria-selected", x === b ? "true" : "false");
      });
      load(r);
    })
  );
  const rangeHost = view.querySelector("[data-range-host]");
  if (rangeHost) {
    mountTabs(rangeHost, {
      options: [
        { value: "week", label: "本周" },
        { value: "all", label: "累计" },
      ],
      value: range,
      size: "md",
      ariaLabel: "时间范围",
      onChange: (r) => load(r),
    });
  }
  load(range);
}

export async function renderNotices(view, ctx) {
  view.innerHTML = `<div class="page-head"><div>
      <h1 class="page-title">校园公告</h1>
      <p class="page-sub">${
        ctx.guest ? "面向全校的通知。班级公告只对对应班级的同学可见。" : "全校公告与班级公告都在这里。"
      }</p></div></div><div id="notice-body">${skeletonGrid(2)}</div>`;

  const body = view.querySelector("#notice-body");
  try {
    const data = ctx.guest ? await guest.announcements(20) : await social.announcements();
    const items = data.items || [];
    const canPost = !ctx.guest && ctx.user && ctx.user.role !== "student";
    body.innerHTML = `<div class="guest-ann-layout"><div>${
      items.length
        ? `<ul class="guest-ann-page">${items
            .map(
              (a) => `<li>
                <div class="ga-head">${a.pinned ? `<span class="ga-pin">置顶</span>` : ""}<h2>${escapeHtml(a.title)}</h2></div>
                <p>${escapeHtml(a.content)}</p>
                <span class="ga-meta">${fmtDate(a.createdAt)} · ${escapeHtml(a.author)}${
                  a.className ? ` · ${escapeHtml(a.className)}` : ""
                }</span>
              </li>`
            )
            .join("")}</ul>`
        : `<div class="guest-empty">${icon("megaphone", 30)}<p>还没有公告。</p></div>`
    }</div>
    <aside class="guest-ann-side">
      <h2>${ctx.guest ? "公告范围" : canPost ? "发布公告" : "公告范围"}</h2>
      <p>${
        ctx.guest
          ? "这里只放面向全校的通知。老师给某个班级留的公告，只有该班同学登录后才能看到。"
          : canPost
          ? "任课教师与管理员可以在首页发布全校或班级公告，发布后学生首页会实时看到。"
          : "全校公告和班级公告都会出现在这里。班级公告只对对应班级的同学可见，由任课教师与管理员发布。"
      }</p>
      ${
        ctx.guest
          ? `<span class="glass-btn-host" data-ann-login><button class="btn tonal sm" data-login-cta>登录查看班级公告</button></span>`
          : canPost
          ? `<a class="btn tonal sm" href="#/">回首页发布</a>`
          : `<a class="btn outline sm" href="#/library">去资源库</a>`
      }
    </aside></div>`;
    body.querySelectorAll("[data-login-cta]").forEach((b) => b.addEventListener("click", () => ctx.login && ctx.login()));
    const annLoginHost = body.querySelector("[data-ann-login]");
    if (annLoginHost) {
      mountButton(annLoginHost, {
        label: "登录查看班级公告",
        material: "tinted",
        size: "md",
        className: BRAND_TINT,
        onClick: () => ctx.login && ctx.login(),
      });
    }
  } catch (err) {
    if (err.code === "guest_off" || err.code === "guest_page") {
      renderLoginPrompt(view, ctx, { title: "这里暂时不对访客开放", message: err.message });
      return;
    }
    body.innerHTML = `<div class="guest-empty">${icon("refresh", 28)}<p>${escapeHtml(err.message || "加载失败")}</p>
      <button class="btn tonal sm" data-retry>重试</button></div>`;
  }
}
