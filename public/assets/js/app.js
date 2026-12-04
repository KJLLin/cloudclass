import { auth, me } from "./api.js";
import { icon, avatarHtml, activateRipples, toast } from "./ui.js";
import { renderSetup } from "./views/setup.js";
import { renderAuth } from "./views/auth.js";
import { renderHome } from "./views/home.js";
import { renderLibrary } from "./views/library.js";
import { renderResource } from "./views/resource.js";
import { renderTasks } from "./views/tasks.js";
import { renderPublish } from "./views/publish.js";
import { renderAdmin } from "./views/admin.js";
import { renderProfile } from "./views/profile.js";
import { renderSettings } from "./views/settings.js";
import { renderGuestShell, renderGuestPage, setGuestNav } from "./views/guest.js";

export const DEFAULT_PREFS = {
  theme: "light",
  motion: "full",
  density: "comfortable",
  weeklyGoal: 0,
  dueReminder: true,
  anonymousBoard: false,
  hideClass: false,
};

/** 本地缓存的设置：先用它把外观铺上，等 /auth/me 返回再以服务端为准 */
function cachedPrefs() {
  const prefs = { ...DEFAULT_PREFS };
  try {
    const theme = localStorage.getItem("cc-theme-pref");
    const legacy = localStorage.getItem("cc-theme");
    if (theme === "light" || theme === "dark" || theme === "system") prefs.theme = theme;
    else if (legacy === "dark" || legacy === "light") prefs.theme = legacy;
    const motion = localStorage.getItem("cc-motion");
    if (motion === "reduced" || motion === "full") prefs.motion = motion;
    const density = localStorage.getItem("cc-density");
    if (density === "compact" || density === "comfortable") prefs.density = density;
  } catch {}
  return prefs;
}

export const state = {
  user: null,
  settings: { appName: "云课堂", allowRegister: true },
  guest: { enabled: false, pages: [] },
  guestMode: false,
  prefs: cachedPrefs(),
  theme: "light",
};

function resolveTheme(pref) {
  if (pref === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return pref === "dark" ? "dark" : "light";
}

/** 把设置铺到 document 上：主题、动效、列表密度 */
export function applyPrefs(next = {}, { persist = true } = {}) {
  state.prefs = { ...state.prefs, ...next };
  state.theme = resolveTheme(state.prefs.theme);
  const root = document.documentElement;
  root.dataset.motion = state.prefs.motion === "reduced" ? "reduce" : "full";
  root.dataset.density = state.prefs.density === "compact" ? "compact" : "comfortable";
  if (persist) {
    try {
      localStorage.setItem("cc-theme-pref", state.prefs.theme);
      localStorage.setItem("cc-theme", state.theme);
      localStorage.setItem("cc-motion", state.prefs.motion);
      localStorage.setItem("cc-density", state.prefs.density);
    } catch {}
  }
  applyTheme();
  syncThemeIcon();
}

/** 保存到账号：先本地生效，失败整体回滚 */
export async function savePrefs(patch, { silent = false } = {}) {
  const prev = { ...state.prefs };
  applyPrefs(patch);
  try {
    const res = await me.savePrefs(patch);
    applyPrefs(res.prefs);
    return res.prefs;
  } catch (err) {
    applyPrefs(prev);
    if (!silent) toast("设置没能保存，请稍后再试", "error");
    throw err;
  }
}

function syncThemeIcon() {
  document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
    btn.innerHTML = icon(state.theme === "dark" ? "sun" : "moon", 20);
  });
}

const NAV = [
  { key: "home", label: "首页", icon: "home", hash: "#/" },
  { key: "library", label: "资源库", icon: "book", hash: "#/library" },
  { key: "tasks", label: "任务中心", icon: "tasks", hash: "#/tasks" },
  { key: "publish", label: "发布资源", icon: "upload", hash: "#/publish", roles: ["teacher", "admin"] },
  { key: "admin", label: "管理后台", icon: "settings", hash: "#/admin", roles: ["admin"] },
  { key: "me", label: "个人中心", icon: "user", hash: "#/me" },
];

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  const color = state.theme === "dark" ? "#0d1015" : "#f6f8fc";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.removeAttribute("media");
    m.setAttribute("content", color);
  });
}

function toggleTheme(e) {
  const next = state.theme === "dark" ? "light" : "dark";
  const apply = () => {
    applyPrefs({ theme: next });
    if (state.user) savePrefs({ theme: next }, { silent: true }).catch(() => {});
  };
  const reduce = document.documentElement.dataset.motion === "reduce" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduce) return apply();

  const rect = (e?.currentTarget || document.querySelector("[data-theme-toggle]"))?.getBoundingClientRect();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 60;
  const y = rect ? rect.top + rect.height / 2 : 40;
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const vt = document.startViewTransition(apply);
  vt.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 460, easing: "cubic-bezier(.22,1,.36,1)", pseudoElement: "::view-transition-new(root)" }
    );
  }).catch(() => {});
}

export function navigate(hash) {
  if (location.hash === hash) (state.user ? route() : state.guestMode ? routeGuest() : route());
  else location.hash = hash;
}

export function setUser(user) {
  state.user = user;
  const slot = document.querySelector("[data-user-slot]");
  if (slot && user) slot.innerHTML = userButton(user);
  bindUserMenu();
}

function userButton(user) {
  return `<button class="avatar" data-user-menu aria-label="账号菜单" style="background:${avatarGradient(user.displayName)}">
    ${user.displayName.charAt(0)}
  </button>`;
}

function avatarGradient(name) {
  const list = [
    "#1967d2",
    "#1f7a4d",
    "#3d49bd",
    "#9d5c00",
    "#b3261e",
    "#0f7b93",
  ];
  let h = 0;
  for (let i = 0; i < String(name).length; i++) h = (h * 31 + String(name).charCodeAt(i)) | 0;
  return list[Math.abs(h) % list.length];
}

function renderShell() {
  const user = state.user;
  const items = NAV.filter((n) => !n.roles || n.roles.includes(user.role));
  document.getElementById("app").className = "";
  document.getElementById("app").innerHTML = `
    <a class="skip-link" href="#view">跳到主要内容</a>
    <header class="topbar" id="topbar">
      <a class="brand" href="#/">
        <span class="brand-mark">${icon("book", 22)}</span>
        <span class="brand-name">${state.settings.appName || "云课堂"}</span>
      </a>
      <div class="search">
        ${icon("search", 19)}
        <input id="global-search" type="search" placeholder="搜索课件、小游戏、知识点…" autocomplete="off"
          aria-label="搜索课件、小游戏、知识点" />
        <button type="button" class="search-clear" id="search-clear" aria-label="清除搜索" hidden>${icon("close", 15)}</button>
        <kbd class="search-key" aria-hidden="true">/</kbd>
      </div>
      <div class="top-actions">
        ${user.role !== "student" ? `<button class="btn tonal desktop-only" data-goto="#/publish">${icon("plus", 18)}<span>发布</span></button>` : ""}
        <button class="icon-btn" data-theme-toggle aria-label="切换主题">${icon(state.theme === "dark" ? "sun" : "moon", 20)}</button>
        <span data-user-slot>${userButton(user)}</span>
      </div>
    </header>
    <div class="layout">
      <aside class="rail">
        ${items
          .map(
            (n) => `<button class="rail-item" data-nav="${n.key}" data-goto="${n.hash}">${icon(n.icon, 21)}<span>${n.label}</span></button>`
          )
          .join("")}
        <div class="rail-label">学习工具</div>
        <button class="rail-item" data-goto="#/library?kind=game">${icon("game", 21)}<span>小游戏专区</span></button>
        <button class="rail-item" data-goto="#/library?sort=popular">${icon("trophy", 21)}<span>热门榜</span></button>
        <div class="rail-foot">
          云课堂 v1.0<br />Powered by Cloudflare Workers
        </div>
      </aside>
      <main class="main">
        <div class="container" id="view" tabindex="-1"></div>
      </main>
    </div>
    <nav class="bottom-nav">
      ${NAV.filter((n) => ["home", "library", "tasks", "me"].includes(n.key) || (n.roles && n.roles.includes(user.role)))
        .slice(0, 5)
        .map(
          (n) => `<button class="item" data-nav="${n.key}" data-goto="${n.hash}">
            <span class="ico-wrap">${icon(n.icon, 21)}</span><span>${n.label}</span></button>`
        )
        .join("")}
    </nav>`;

  const searchInput = document.getElementById("global-search");
  const searchClear = document.getElementById("search-clear");
  const syncClear = () => {
    if (searchClear) searchClear.hidden = !searchInput.value;
  };
  searchInput.addEventListener("input", syncClear);
  const clearSearch = () => {
    searchInput.value = "";
    syncClear();
    const [path, qs] = location.hash.replace(/^#/, "").split("?");
    if (path === "/library" && qs && new URLSearchParams(qs).has("q")) navigate("#/library");
  };
  searchClear?.addEventListener("click", () => {
    clearSearch();
    searchInput.focus();
  });
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const q = searchInput.value.trim();
      if (!q) return searchInput.blur();
      navigate("#/library" + "?q=" + encodeURIComponent(q));
    } else if (e.key === "Escape") {
      if (searchInput.value) clearSearch();
      else searchInput.blur();
    }
  });

  // “/” 与 Ctrl/Cmd+K 聚焦搜索，输入框中不劫持；只绑定一次
  if (!window.__ccSearchKeyBound) {
    window.__ccSearchKeyBound = true;
    document.addEventListener("keydown", (e) => {
      const tag = (e.target.tagName || "").toLowerCase();
      const typing = tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable;
      if ((e.key === "/" && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        const input = document.getElementById("global-search");
        if (!input) return;
        e.preventDefault();
        input.focus();
        input.select();
      }
    });
  }

  window.onscroll = () => {
    document.getElementById("topbar")?.classList.toggle("scrolled", window.scrollY > 4);
  };

  bindNav();
  bindUserMenu();
  activateRipples(document);
}

function bindNav() {
  document.querySelectorAll("[data-goto]").forEach((el) => {
    if (el.dataset.bound) return;
    el.dataset.bound = "1";
    el.addEventListener("click", (e) => {
      e.preventDefault();
      navigate(el.dataset.goto);
    });
  });
  document.querySelectorAll("[data-theme-toggle]").forEach((el) => {
    if (el.dataset.bound) return;
    el.dataset.bound = "1";
    el.addEventListener("click", toggleTheme);
  });
}

function bindUserMenu() {
  const btn = document.querySelector("[data-user-menu]");
  if (!btn || btn.dataset.bound) return;
  btn.dataset.bound = "1";
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    document.querySelector(".user-menu")?.remove();
    const menu = document.createElement("div");
    menu.className = "user-menu card";
    menu.style.cssText =
      "position:absolute;top:58px;right:20px;z-index:90;min-width:220px;padding:8px;border-radius:18px;box-shadow:var(--shadow-2)";
    const u = state.user;
    menu.innerHTML = `
      <div style="display:flex;gap:10px;align-items:center;padding:10px 12px 14px">
        ${avatarHtml(u.displayName, { size: 40 })}
        <div><div style="font-weight:600;font-size:13.5px">${u.displayName}</div>
        <div style="font-size:11.5px;color:var(--ink-3)">${roleLabel(u.role)}<span style="margin-left:6px;opacity:.8">${u.className || "未设置班级"}</span></div></div>
      </div>
      <button class="rail-item" data-menu="me" style="height:40px">${icon("user", 18)}<span>个人中心</span></button>
      <button class="rail-item" data-menu="settings" style="height:40px">${icon("settings", 18)}<span>设置</span></button>
      ${u.role !== "student" ? `<button class="rail-item" data-menu="publish" style="height:40px">${icon("upload", 18)}<span>发布资源</span></button>` : ""}
      <button class="rail-item" data-menu="logout" style="height:40px;color:var(--danger-ink)">${icon("logout", 18)}<span>退出登录</span></button>`;
    document.body.appendChild(menu);
    menu.addEventListener("click", async (ev) => {
      const act = ev.target.closest("[data-menu]")?.dataset.menu;
      if (!act) return;
      menu.remove();
      if (act === "me") navigate("#/me");
      if (act === "settings") navigate("#/settings");
      if (act === "publish") navigate("#/publish");
      if (act === "logout") {
        await auth.logout();
        state.user = null;
        location.hash = "";
        await boot();
      }
    });
    setTimeout(() => document.addEventListener("click", () => menu.remove(), { once: true }), 0);
  });
}

export function roleLabel(role) {
  return { student: "学生", teacher: "教师", admin: "管理员" }[role] || role;
}

const PAGE_TITLES = {
  "/": "首页",
  "/library": "资源库",
  "/tasks": "任务中心",
  "/publish": "发布资源",
  "/admin": "管理后台",
  "/me": "个人中心",
  "/settings": "设置",
};

function currentRoute() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [path, query] = raw.split("?");
  return { path, params: new URLSearchParams(query || "") };
}

function setActiveNav(path) {
  const map = {
    "/": "home",
    "/library": "library",
    "/tasks": "tasks",
    "/publish": "publish",
    "/admin": "admin",
    "/me": "me",
    "/settings": "me",
  };
  const key = path.startsWith("/r/") ? "library" : map[path] || (path.startsWith("/tasks") ? "tasks" : "");
  document.querySelectorAll("[data-nav]").forEach((el) => {
    const on = el.dataset.nav === key;
    el.classList.toggle("active", on);
    if (on) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
  });
}

/* 顶部加载进度条 */
let barTimer = null;
function routeBar() {
  let bar = document.getElementById("route-bar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "route-bar";
    bar.className = "route-bar";
    document.body.appendChild(bar);
  }
  return bar;
}
/* 只动 transform: scaleX，避免逐帧重排 */
function setBar(p) {
  routeBar().style.transform = `scaleX(${p})`;
}
let barShowTimer = null;
function startBar() {
  const bar = routeBar();
  clearTimeout(barTimer);
  clearTimeout(barShowTimer);
  setBar(0.12);
  // 快速切换不闪进度条：超过 170ms 才出现
  barShowTimer = setTimeout(() => {
    bar.classList.add("on");
    setBar(0.42);
    barTimer = setTimeout(() => setBar(0.76), 260);
  }, 170);
}
function endBar() {
  const bar = routeBar();
  clearTimeout(barTimer);
  clearTimeout(barShowTimer);
  if (!bar.classList.contains("on")) {
    setBar(0);
    return;
  }
  setBar(1);
  setTimeout(() => {
    bar.classList.remove("on");
    // 淡出后再归零，归零发生在不可见状态
    setTimeout(() => setBar(0), 260);
  }, 170);
}

let routeSeq = 0;

async function route() {
  if (!state.user) return;
  let { path, params } = currentRoute();
  // 已登录却停在登录页 / 根路径的 #/login：静默回首页
  if (path === "/login" || path === "/auth") {
    history.replaceState(null, "", "#/");
    path = "/";
  }
  const view = document.getElementById("view");
  if (!view) return;
  setActiveNav(path);
  const pageName = path.startsWith("/r/") ? "资源" : PAGE_TITLES[path] || "";
  document.title = pageName ? `${pageName} · ${state.settings?.appName || "云课堂"}` : state.settings?.appName || "云课堂";
  const seq = ++routeSeq;
  startBar();

  // 先在离屏容器里渲染，页面就绪后再整体换入：
  // 避免「点击 -> 整页变白/骨架 -> 再淡入」的跳变
  const stage = document.createElement("div");
  stage.className = "view-stage";
  const ctx = {
    user: state.user,
    settings: state.settings,
    prefs: state.prefs,
    params,
    navigate,
    setUser,
    savePrefs,
    refresh: route,
  };

  try {
    if (path === "/" || path === "") await renderHome(stage, ctx);
    else if (path === "/library") await renderLibrary(stage, ctx);
    else if (path.startsWith("/r/")) await renderResource(stage, ctx, path.slice(3));
    else if (path === "/tasks") await renderTasks(stage, ctx, params.get("id"));
    else if (path === "/publish") await renderPublish(stage, ctx, params.get("id"));
    else if (path === "/admin") await renderAdmin(stage, ctx);
    else if (path === "/me") await renderProfile(stage, ctx);
    else if (path === "/settings") await renderSettings(stage, ctx);
    else stage.innerHTML = `<div class="page-missing">
      <div class="pm-ico">${icon("compass", 34)}</div>
      <h2>这个页面走丢了</h2>
      <p>链接可能已经失效，或者地址拼错了。</p>
      <div class="pm-acts">
        <a class="btn" href="#/">回到首页</a>
        <a class="btn tonal" href="#/library">去资源库</a>
      </div>
    </div>`;
  } catch (err) {
    if (err.status === 401) {
      state.user = null;
      return boot();
    }
    endBar();
    stage.innerHTML = `<div class="empty"><div class="ico">${icon("refresh", 44)}</div><p>${err.message || "加载失败"}</p>
      <p><button class="btn tonal" onclick="location.reload()">重新加载</button></p></div>`;
  }
  // 期间用户又跳到别的路由：丢弃这次结果，别覆盖新页面
  if (seq !== routeSeq) return;
  // 整体换入 stage（而不是搬走子节点）：渲染函数里闭包引用的 view 仍指向 stage，
  // 后续异步交互（点赞、评论等）不会因为节点迁移而查不到元素
  view.replaceChildren(stage);
  window.scrollTo({ top: 0, behavior: "instant" });
  view.classList.remove("page-enter");
  void view.offsetWidth;
  view.classList.add("page-enter");
  endBar();
}

async function boot() {
  // 先用本地缓存铺外观，避免深色用户看到浅色闪一下
  applyPrefs(state.prefs, { persist: false });
  const app = document.getElementById("app");

  let status = null;
  try {
    status = await auth.status();
    state.settings = status;
  } catch (err) {
    app.className = "";
    app.innerHTML = `<div class="empty" style="padding-top:22vh"><div class="ico">${icon("plug", 40)}</div>
      <p>无法连接到服务</p><p style="font-size:12px">${err.message}</p>
      <p><button class="btn tonal" onclick="location.reload()">重试</button></p></div>`;
    return;
  }

  document.title = state.settings.appName || "云课堂";
  state.guest = { enabled: Boolean(status.guestAccess), pages: Array.isArray(status.guestPages) ? status.guestPages : [] };

  if (!status.installed) {
    renderSetup(app, {
      onDone: (user, prefs) => {
        state.user = user;
        if (prefs) applyPrefs(prefs);
        state.settings.installed = true;
        renderShell();
        navigate("#/");
        route();
      },
    });
    return;
  }

  try {
    const { user, prefs } = await auth.me();
    state.user = user;
    // 服务端设置是准绳（换设备也能带走）
    if (prefs) applyPrefs(prefs);
  } catch {
    state.user = null;
  }

  if (!state.user) {
    if (state.guest.enabled) {
      enterGuest();
      return;
    }
    renderAuth(app, { settings: state.settings, onLogin: afterLogin });
    return;
  }

  renderShell();
  route();
}

function afterLogin(user, prefs) {
  state.user = user;
  state.guestMode = false;
  if (prefs) applyPrefs(prefs);
  renderShell();
  // 从 #/login 登录成功后必须回到首页，否则会落在未注册的路由上
  if (!location.hash || location.hash === "#" || location.hash.startsWith("#/login")) {
    history.replaceState(null, "", "#/");
  }
  route();
}

function enterGuest() {
  const app = document.getElementById("app");
  if (!app || !state.guest.enabled) return;
  state.guestMode = true;
  renderGuestShell(app, {
    settings: state.settings,
    pages: state.guest.pages,
    theme: state.theme,
    onLogin: leaveGuest,
  });
  bindNav();
  document.querySelectorAll("[data-guest-login]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      leaveGuest();
    });
  });
  routeGuest();
}

function leaveGuest() {
  state.guestMode = false;
  const app = document.getElementById("app");
  renderAuth(app, {
    settings: state.settings,
    onLogin: afterLogin,
    onGuest: state.guest.enabled ? enterGuest : null,
  });
}

async function routeGuest() {
  let { path, params } = currentRoute();
  if ((path === "/" || path === "") && !state.guest.pages.includes("home")) {
    const first = state.guest.pages.find((k) => k !== "home");
    if (first) {
      history.replaceState(null, "", "#/" + first);
      path = "/" + first;
    }
  }
  const view = document.getElementById("view");
  if (!view) return;
  const seq = ++routeSeq;
  setGuestNav(path);
  const pageName =
    path === "/" ? "首页" : path === "/library" ? "资源库" : path === "/leaderboard" ? "排行榜" : path === "/announcements" ? "公告" : path.startsWith("/r/") ? "资源" : "";
  document.title = pageName ? `${pageName} · ${state.settings.appName || "云课堂"}` : state.settings.appName || "云课堂";
  try {
    await renderGuestPage(view, { path, params, config: state.guest, onLogin: leaveGuest });
  } catch (err) {
    view.innerHTML = `<div class="guest-gate"><div class="gg-ico">${icon("refresh", 28)}</div><h1>这一页没能加载</h1>
      <p>${(err && err.message) || "请稍后再试"}</p></div>`;
  }
  if (seq !== routeSeq) return;
  view.classList.remove("page-enter");
  void view.offsetWidth;
  view.classList.add("page-enter");
}

// 路由只注册一次：登录 / 初始化完成后同样生效
window.addEventListener("hashchange", () => {
  if (state.user) route();
  else if (state.guestMode) routeGuest();
});

boot();
