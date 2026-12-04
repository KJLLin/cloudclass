import { guest } from "../api.js";
import { escapeHtml, icon, skeletonGrid, CATEGORY_LABELS, KIND_LABELS } from "../ui.js";
import { resourceCard, bindResourceCards } from "./components.js";

export const GUEST_PAGE_META = [
  { key: "home", label: "首页", hash: "#/", icon: "home" },
  { key: "library", label: "资源库", hash: "#/library", icon: "book" },
  { key: "leaderboard", label: "排行榜", hash: "#/leaderboard", icon: "trophy" },
  { key: "announcements", label: "公告", hash: "#/announcements", icon: "megaphone" },
];

export function renderGuestShell(app, { settings, pages, theme = "light", onLogin }) {
  const allowed = GUEST_PAGE_META.filter((p) => pages.includes(p.key));
  app.className = "guest-app";
  app.innerHTML = `
    <a class="skip-link" href="#view">跳到主要内容</a>
    <header class="guest-top">
      <a class="guest-brand" href="#/">
        <span class="brand-mark">${icon("book", 22)}</span>
        <span class="brand-name">${escapeHtml(settings.appName || "云课堂")}</span>
      </a>
      <nav class="guest-tabs" aria-label="访客可浏览的页面">
        ${allowed
          .map(
            (p) => `<button class="guest-tab" data-guest-nav="${p.key}" data-goto="${p.hash}">${icon(p.icon, 16)}<span>${p.label}</span></button>`
          )
          .join("")}
      </nav>
      <div class="guest-actions">
        <span class="guest-chip" title="你正在以访客身份浏览">${icon("eye", 14)} 访客</span>
        <button class="icon-btn" data-theme-toggle aria-label="切换主题">${icon(theme === "dark" ? "sun" : "moon", 20)}</button>
        <button class="btn sm" data-guest-login>登录 / 注册</button>
      </div>
    </header>
    <main class="guest-main">
      <div class="guest-view" id="view" tabindex="-1"></div>
    </main>
    <footer class="guest-foot">
      <span>${escapeHtml(settings.appName || "云课堂")} · 访客只读浏览</span>
      <span class="guest-foot-acts">
        <button class="link" data-guest-login>登录</button>
        <a class="link" href="#/library">看看资源</a>
      </span>
    </footer>`;
  void onLogin;
}

export function setGuestNav(path) {
  const key = path.startsWith("/r/") ? "library" : path === "/" ? "home" : path.slice(1);
  document.querySelectorAll("[data-guest-nav]").forEach((el) => {
    el.classList.toggle("active", el.dataset.guestNav === key);
    if (el.dataset.guestNav === key) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  });
}

function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

function fmtDuration(seconds) {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  return `${h} 小时 ${m % 60} 分`;
}

export async function renderGuestPage(view, { path, params, config, onLogin }) {
  setGuestNav(path);
  if (path === "/" || path === "") {
    if (!config.pages.includes("home")) return renderGate(view, { onLogin, reason: "首页没有开放给访客" });
    return renderHome(view, onLogin);
  }
  if (path === "/library") {
    if (!config.pages.includes("library")) return renderGate(view, { onLogin, reason: "资源库没有开放给访客" });
    return renderLibrary(view, params, onLogin);
  }
  if (path === "/leaderboard") {
    if (!config.pages.includes("leaderboard")) return renderGate(view, { onLogin, reason: "排行榜没有开放给访客" });
    return renderBoard(view, onLogin);
  }
  if (path === "/announcements") {
    if (!config.pages.includes("announcements")) return renderGate(view, { onLogin, reason: "公告没有开放给访客" });
    return renderAnnouncements(view, onLogin);
  }
  if (path.startsWith("/r/")) {
    if (!config.pages.includes("library")) return renderGate(view, { onLogin, reason: "资源详情需要登录后查看" });
    return renderDetail(view, path.slice(3), onLogin);
  }
  if (path === "/login" || path === "/auth") {
    onLogin();
    return;
  }
  view.innerHTML = `<div class="guest-gate">
    <div class="gg-ico">${icon("lock", 28)}</div>
    <h1>这个页面需要登录</h1>
    <p>访客可以浏览首页、资源库、排行榜和公告。任务中心、发布资源、个人中心和管理后台登录后才可用。</p>
    <div class="gg-acts"><button class="btn" data-guest-cta>登录账号</button><a class="btn text" href="#/">回到首页</a></div>
  </div>`;
  bindCta(view, onLogin);
}

function bindCta(view, onLogin) {
  view.querySelectorAll("[data-guest-cta]").forEach((b) => b.addEventListener("click", onLogin));
}

function renderGate(view, { onLogin, reason }) {
  view.innerHTML = `<div class="guest-gate">
    <div class="gg-ico">${icon("lock", 28)}</div>
    <h1>这里暂时不对访客开放</h1>
    <p>${escapeHtml(reason)}。登录后可以进入完整的云课堂。</p>
    <div class="gg-acts"><button class="btn" data-guest-cta>登录账号</button><a class="btn text" href="#/">回到首页</a></div>
  </div>`;
  bindCta(view, onLogin);
}

async function renderHome(view, onLogin) {
  view.innerHTML = `<div class="guest-home"><div class="guest-hero"><span class="gh-skel"></span></div>
    <div class="grid" style="margin-top:24px">${skeletonGrid(4)}</div></div>`;
  try {
    const data = await guest.overview();
    const { stats, latest, featured, announcements } = data;
    const picks = (featured.length ? featured : latest).slice(0, 4);
    view.innerHTML = `
      <div class="guest-home">
        <section class="guest-hero">
          <h1>先看看这所学校<br />在学什么</h1>
          <p class="guest-lede">老师把互动课件、小游戏和练习放进了云课堂。下面这些资源对所有人公开，点开就能看到简介和文件清单。</p>
          <p class="guest-stats">
            <span><b>${stats.resources}</b> 份公开资源</span>
            <span><b>${stats.students}</b> 位同学</span>
            <span><b>${stats.teachers}</b> 位老师</span>
            <span><b>${stats.views}</b> 次浏览</span>
          </p>
          <div class="guest-hero-acts">
            <button class="btn" data-guest-cta>登录开始学习</button>
            <a class="btn text" href="#/library">浏览全部资源 ${icon("chevron", 14)}</a>
          </div>
        </section>

        <div class="guest-cols">
          <section class="guest-sec">
            <div class="guest-sec-head">
              <h2>${featured.length ? "老师推荐" : "最近上传"}</h2>
              <a href="#/library">全部资源 ${icon("chevron", 13)}</a>
            </div>
            ${
              picks.length
                ? `<div class="grid guest-grid">${picks.map(resourceCard).join("")}</div>`
                : `<div class="guest-empty">${icon("folder", 30)}<p>还没有公开资源，等老师上传第一份课件。</p></div>`
            }
          </section>

          <aside class="guest-aside">
            <h2>校园公告</h2>
            ${
              announcements.length
                ? `<ul class="guest-ann-list">${announcements
                    .slice(0, 4)
                    .map(
                      (a) => `<li>
                        <div class="ga-head">${a.pinned ? `<span class="ga-pin">置顶</span>` : ""}<b>${escapeHtml(a.title)}</b></div>
                        <p>${escapeHtml(a.content)}</p>
                        <span class="ga-meta">${escapeHtml(fmtDate(a.createdAt))} · ${escapeHtml(a.author)}</span>
                      </li>`
                    )
                    .join("")}</ul>`
                : `<div class="guest-empty sm">${icon("megaphone", 26)}<p>还没有全校公告。</p></div>`
            }
            <div class="guest-note">${icon("shield", 16)}<span>访客只能看公开内容。登录后才会记录学习时长、提交作业和查看班级。</span></div>
          </aside>
        </div>

        <section class="guest-cta">
          <div><h2>想真的上一节课？</h2><p>登录后可以打开课件、保存进度，老师也能看到你的学习记录。</p></div>
          <button class="btn" data-guest-cta>登录云课堂</button>
        </section>
      </div>`;
    bindCta(view, onLogin);
    bindResourceCards(view);
  } catch (err) {
    renderError(view, err, onLogin);
  }
}

async function renderLibrary(view, params, onLogin) {
  const state = {
    q: params.get("q") || "",
    kind: params.get("kind") || "",
    category: params.get("category") || "",
    sort: params.get("sort") || "latest",
    page: 1,
    total: 0,
    loaded: [],
  };
  const kinds = [
    ["", "全部"],
    ["html", "互动课件"],
    ["pkg", "课件包"],
    ["game", "小游戏"],
    ["link", "链接"],
  ];
  const cats = ["", "math", "chinese", "english", "physics", "chemistry", "biology", "history", "geography", "it", "art"];
  view.innerHTML = `
    <div class="page-head guest-head">
      <div><h1 class="page-title">资源库</h1><p class="page-sub">公开课件与小游戏，访客可以查看简介；登录后才能打开学习。</p></div>
      <span class="spacer"></span>
      <div class="guest-search">${icon("search", 17)}<input id="gq" type="search" placeholder="搜索课题或知识点" value="${escapeHtml(state.q)}" aria-label="搜索公开资源" /></div>
    </div>
    <div class="toolbar">
      <div class="chips" id="gk">${kinds
        .map(([k, label]) => `<button class="chip ${state.kind === k ? "active" : ""}" data-k="${k}">${label}</button>`)
        .join("")}</div>
      <span class="spacer"></span>
      <select class="select" id="gcat" aria-label="学科">
        ${cats.map((c) => `<option value="${c}" ${state.category === c ? "selected" : ""}>${c ? CATEGORY_LABELS[c] : "全部学科"}</option>`).join("")}
      </select>
      <select class="select" id="gsort" aria-label="排序">
        <option value="latest" ${state.sort === "latest" ? "selected" : ""}>最新发布</option>
        <option value="popular" ${state.sort === "popular" ? "selected" : ""}>最多浏览</option>
        <option value="liked" ${state.sort === "liked" ? "selected" : ""}>最多点赞</option>
      </select>
    </div>
    <div class="result-meta" id="gmeta"></div>
    <div id="ggrid">${skeletonGrid(8)}</div>
    <div style="text-align:center;margin-top:24px" id="gmore"></div>`;
  const grid = view.querySelector("#ggrid");
  const meta = view.querySelector("#gmeta");
  const more = view.querySelector("#gmore");
  const qInput = view.querySelector("#gq");

  const load = async (reset = false) => {
    if (reset) {
      state.page = 1;
      state.loaded = [];
      grid.innerHTML = skeletonGrid(8);
    }
    const query = { page: state.page, size: 24, sort: state.sort };
    if (state.q) query.q = state.q;
    if (state.kind) query.kind = state.kind;
    if (state.category) query.category = state.category;
    const data = await guest.resources(query);
    state.total = data.total;
    state.loaded = state.loaded.concat(data.items);
    meta.textContent = `共 ${data.total} 份公开资源`;
    grid.innerHTML = state.loaded.length
      ? `<div class="grid guest-grid">${state.loaded.map(resourceCard).join("")}</div>`
      : `<div class="empty"><div class="ico">${icon("search", 40)}</div>
          <p>${state.q ? `没有找到「${escapeHtml(state.q)}」` : "这个筛选下还没有公开资源"}</p>
          <p class="guest-empty-hint">换个关键词，或清除筛选看看全部。</p>
          <button class="btn tonal" id="greset">清除筛选</button></div>`;
    bindResourceCards(grid);
    grid.querySelector("#greset")?.addEventListener("click", () => {
      state.q = "";
      state.kind = "";
      state.category = "";
      qInput.value = "";
      state.sort = "latest";
      view.querySelector("#gsort").value = "latest";
      view.querySelectorAll("[data-k]").forEach((b) => b.classList.toggle("active", b.dataset.k === ""));
      view.querySelector("#gcat").value = "";
      load(true).catch((e) => showToastLess(e));
    });
    more.innerHTML =
      state.loaded.length < state.total ? `<button class="btn tonal" id="gload">加载更多（${state.loaded.length}/${state.total}）</button>` : "";
    more.querySelector("#gload")?.addEventListener("click", () => {
      state.page += 1;
      load().catch((e) => showToastLess(e));
    });
  };

  const reload = () => load(true).catch((e) => showToastLess(e));
  view.querySelectorAll("[data-k]").forEach((b) =>
    b.addEventListener("click", () => {
      state.kind = b.dataset.k;
      view.querySelectorAll("[data-k]").forEach((x) => x.classList.toggle("active", x === b));
      reload();
    })
  );
  view.querySelector("#gcat").addEventListener("change", (e) => {
    state.category = e.target.value;
    reload();
  });
  view.querySelector("#gsort").addEventListener("change", (e) => {
    state.sort = e.target.value;
    reload();
  });
  qInput.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    state.q = qInput.value.trim();
    reload();
  });

  try {
    await load(true);
  } catch (err) {
    renderError(view, err, onLogin);
  }
}

function showToastLess(err) {
  if (err && (err.code === "guest_off" || err.code === "guest_page")) return;
  const el = document.createElement("div");
  el.className = "guest-toast";
  el.textContent = err.message || "加载失败";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

async function renderBoard(view, onLogin) {
  view.innerHTML = `
    <div class="page-head guest-head">
      <div><h1 class="page-title">学习排行榜</h1><p class="page-sub">按学习时长和积分排出的前 12 名。为保护隐私，访客看到的名字已匿名，也不显示班级。</p></div>
    </div>
    <div class="guest-seg" role="tablist" aria-label="时间范围">
      <button class="active" data-range="week" role="tab" aria-selected="true">本周</button>
      <button data-range="all" role="tab" aria-selected="false">累计</button>
    </div>
    <div id="gboard">${skeletonGrid(1)}</div>`;
  const box = view.querySelector("#gboard");
  let range = "week";
  const load = async () => {
    box.innerHTML = `<div class="guest-board-skel">${Array.from({ length: 6 }, () => "<i></i>").join("")}</div>`;
    try {
      const data = await guest.leaderboard(range);
      box.innerHTML = data.items.length
        ? `<ol class="guest-board">
            <li class="gb-head"><span>名次</span><span>同学</span><span>积分</span><span>学习时长</span></li>
            ${data.items
              .map(
                (r) => `<li class="${r.rank <= 3 ? "top" : ""}">
                  <span class="gb-rank">${r.rank}</span>
                  <span class="gb-name">${escapeHtml(r.name)}</span>
                  <span class="gb-points">${r.points}</span>
                  <span class="gb-time">${escapeHtml(fmtDuration(r.seconds))}</span>
                </li>`
              )
              .join("")}
          </ol>
          <p class="guest-fineprint">${icon("shield", 14)} 匿名名次每天重新排列，登录后才能看到自己和同学的完整榜单。</p>`
        : `<div class="guest-empty">${icon("trophy", 30)}<p>这周还没有学习记录，登录后开始你的第一次学习。</p><button class="btn tonal" data-guest-cta>登录</button></div>`;
      bindCta(box, onLogin);
    } catch (err) {
      if (err.code === "guest_off" || err.code === "guest_page") return renderGate(view, { onLogin, reason: err.message });
      renderError(view, err, onLogin);
    }
  };
  view.querySelectorAll("[data-range]").forEach((b) =>
    b.addEventListener("click", () => {
      range = b.dataset.range;
      view.querySelectorAll("[data-range]").forEach((x) => {
        x.classList.toggle("active", x === b);
        x.setAttribute("aria-selected", x === b ? "true" : "false");
      });
      load();
    })
  );
  load();
}

async function renderAnnouncements(view, onLogin) {
  view.innerHTML = `<div class="page-head guest-head">
    <div><h1 class="page-title">校园公告</h1><p class="page-sub">面向全校的通知。班级公告只对对应班级的同学可见。</p></div>
  </div><div id="gann">${skeletonGrid(2)}</div>`;
  const box = view.querySelector("#gann");
  try {
    const data = await guest.announcements(20);
    box.innerHTML = `<div class="guest-ann-layout"><div>${data.items.length
      ? `<ul class="guest-ann-page">${data.items
          .map(
            (a) => `<li>
              <div class="ga-head">${a.pinned ? `<span class="ga-pin">置顶</span>` : ""}<h2>${escapeHtml(a.title)}</h2></div>
              <p>${escapeHtml(a.content)}</p>
              <span class="ga-meta">${escapeHtml(fmtDate(a.createdAt))} · ${escapeHtml(a.author)}</span>
            </li>`
          )
          .join("")}</ul>`
      : `<div class="guest-empty">${icon("megaphone", 30)}<p>还没有全校公告。</p></div>`}</div>
      <aside class="guest-ann-side">
        <h2>公告范围</h2>
        <p>这里只放面向全校的通知。老师给某个班级留的公告，只有该班同学登录后才能看到。</p>
        <button class="btn tonal sm" data-guest-cta>登录查看班级公告</button>
      </aside></div>`;
  } catch (err) {
    if (err.code === "guest_off" || err.code === "guest_page") return renderGate(view, { onLogin, reason: err.message });
    renderError(view, err, onLogin);
  }
}

async function renderDetail(view, id, onLogin) {
  view.innerHTML = `<div class="guest-detail"><div class="gd-band"></div><div class="gd-loading">${skeletonGrid(2)}</div></div>`;
  try {
    const { resource: r } = await guest.resource(id);
    const kind = KIND_LABELS[r.kind] || "资源";
    view.innerHTML = `
      <a class="guest-back" href="#/library">${icon("chevron", 14)} 返回资源库</a>
      <div class="guest-detail">
        <div class="gd-band">
          <span class="gd-kind">${icon(r.kind === "game" ? "game" : r.kind === "pkg" ? "folder" : r.kind === "link" ? "link" : "file", 15)} ${kind}</span>
          <h1>${escapeHtml(r.title)}</h1>
          <p>${r.summary ? escapeHtml(r.summary) : "老师还没有写简介。"}</p>
          <div class="gd-meta">
            <span>${escapeHtml(r.author)}</span>
            <span>${CATEGORY_LABELS[r.category] || "综合"}</span>
            <span>${icon("eye", 14)} ${r.views}</span>
            <span>${icon("heart", 14)} ${r.likes}</span>
            <span>${escapeHtml(fmtDate(r.createdAt))}</span>
          </div>
        </div>
        <div class="gd-body">
          <div class="gd-main">
            <h2>这份资源里有什么</h2>
            ${
              r.tags.length
                ? `<div class="gd-tags">${r.tags.map((t) => `<span>${escapeHtml(t)}</span>`).join("")}</div>`
                : ""
            }
            ${
              r.fileCount
                ? `<ul class="gd-files">${(r.files || [])
                    .slice(0, 12)
                    .map((f) => `<li>${icon("file", 14)} <span>${escapeHtml(f.path)}</span></li>`)
                    .join("")}</ul>
                  ${r.fileCount > 12 ? `<p class="guest-fineprint">还有 ${r.fileCount - 12} 个文件，登录后可查看完整目录。</p>` : ""}`
                : `<p class="gd-text">${r.kind === "link" ? "这是一个外部链接资源。" : "老师把内容做成了可以直接打开的互动课件。"}</p>`
            }
          </div>
          <aside class="gd-cta">
            <h2>登录后打开</h2>
            <p>访客可以看简介和文件清单；登录后才能在浏览器里直接上课件、保存进度，并把学习时长记进档案。</p>
            <button class="btn" data-guest-cta>登录 / 注册</button>
            <span class="gd-safe">${icon("shield", 14)} 不会向访客开放班级资源</span>
          </aside>
        </div>
      </div>`;
    bindCta(view, onLogin);
  } catch (err) {
    if (err.code === "guest_off" || err.code === "guest_page") return renderGate(view, { onLogin, reason: err.message });
    if (err.status === 403) {
      view.innerHTML = `<div class="guest-gate"><div class="gg-ico">${icon("lock", 28)}</div>
        <h1>这份资源只对指定班级开放</h1><p>访客只能查看公开资源。登录后如果属于该班级，就能正常打开。</p>
        <div class="gg-acts"><button class="btn" data-guest-cta>登录账号</button><a class="btn text" href="#/library">回到资源库</a></div></div>`;
      return bindCta(view, onLogin);
    }
    renderError(view, err, onLogin);
  }
}

function renderError(view, err, onLogin) {
  view.innerHTML = `<div class="guest-gate">
    <div class="gg-ico">${icon("refresh", 28)}</div>
    <h1>这一页没能加载</h1>
    <p>${escapeHtml(err.message || "网络不稳定，请稍后再试。")}</p>
    <div class="gg-acts"><button class="btn tonal" onclick="location.reload()">重新加载</button><a class="btn text" href="#/">回到首页</a></div>
  </div>`;
  bindCta(view, onLogin);
}
