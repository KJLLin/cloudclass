import { auth, me, bootstrap, resources, guest } from "./api.js";
import {
  icon,
  escapeHtml,
  avatarHtml,
  activateRipples,
  toast,
  confirmDialog,
  prefersReducedMotion,
  CATEGORY_LABELS,
  KIND_LABELS,
  KIND_ICONS,
} from "./ui.js";
import { registerSW } from "./sw-reg.js";
import { holdGlass, releaseGlass, mountSearch, mountButton, mountLens, mountAccountMenu } from "./glass.js";

/* 先扣住液态玻璃组件岛（304KB 的 React 岛），等首屏内容渲染完、浏览器空闲后再放行，
   避免它在首屏阶段抢带宽和主线程；期间视图里的玻璃挂载请求会排队，放行后统一升级。 */
holdGlass();

/* 版本号由 index.html 给出：页面模块带上它，浏览器与服务端都能长期缓存，
   换版本时整站一次换新，平时二次访问不再多跑一轮 304。 */
const V = window.__CC_V || "dev";
const lazyView = (name) => () => import(`./views/${name}.js?v=${V}`);
/* 会被其它页面直接 import 的模块（访客页、个人中心）不加版本，
   否则同一个文件会被当成两个地址下载两次 */
const lazyShared = (name) => () => import(`./views/${name}.js`);

/** 页面模块按路由懒加载：首屏只下载真正要用的那份 */
const loadView = {
  home: lazyView("home"),
  library: lazyView("library"),
  resource: lazyView("resource"),
  tasks: lazyView("tasks"),
  publish: lazyView("publish"),
  admin: lazyView("admin"),
  profile: lazyShared("profile"),
  assets: lazyView("assets"),
  settings: lazyView("settings"),
};

/* 只在特定分支才需要的页面：先装登录页/访客页，普通用户永远不用下载它们 */
const lazySetup = lazyView("setup");
const lazyAuth = lazyView("auth");
const lazyGuest = lazyShared("guest");

export const DEFAULT_PREFS = {
  theme: "light",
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

/** 把设置铺到 document 上：主题、列表密度 */
export function applyPrefs(next = {}, { persist = true } = {}) {
  state.prefs = { ...state.prefs, ...next };
  state.theme = resolveTheme(state.prefs.theme);
  const root = document.documentElement;
  root.dataset.density = state.prefs.density === "compact" ? "compact" : "comfortable";
  if (persist) {
    try {
      localStorage.setItem("cc-theme-pref", state.prefs.theme);
      localStorage.setItem("cc-theme", state.theme);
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

/* 液态玻璃版主题按钮的句柄；renderShell 时重建 */
let themeBtnHandle = null;
/* 导航液态玻璃透镜（侧栏 / 手机底栏）与账号菜单的句柄；renderShell 时重建 */
let railLens = null;
let bottomLens = null;
let accountMenuHandle = null;
/* 让 “/” 与 Ctrl/Cmd+K 聚焦当前搜索框（玻璃或原生回退）；renderShell 时按路由刷新 */
let focusGlobalSearch = null;
/* 手机端搜索条的展开/收起（renderShell 内重建），供玻璃搜索按钮调用 */
let setSearchOpenRef = null;

function syncThemeIcon() {
  const html = icon(state.theme === "dark" ? "sun" : "moon", 20);
  document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
    btn.innerHTML = html;
  });
  if (themeBtnHandle) themeBtnHandle.update({ icon: html });
}

/* 「跟随系统」时，系统深浅色切换要即时生效，不用刷新页面 */
try {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (state.prefs.theme !== "system") return;
    state.theme = resolveTheme("system");
    applyTheme();
    syncThemeIcon();
  });
} catch {}

const GUEST_NAV = [
  { key: "home", label: "首页", hash: "#/", icon: "home", title: "首页" },
  { key: "library", label: "资源库", hash: "#/library", icon: "book", title: "资源库" },
  { key: "leaderboard", label: "排行榜", hash: "#/leaderboard", icon: "trophy", title: "排行榜" },
  { key: "announcements", label: "公告", hash: "#/announcements", icon: "megaphone", title: "公告" },
];

const NAV = [
  { key: "home", label: "首页", icon: "home", hash: "#/" },
  { key: "library", label: "资源库", icon: "book", hash: "#/library" },
  { key: "tasks", label: "任务中心", icon: "tasks", hash: "#/tasks" },
  { key: "publish", label: "发布资源", icon: "upload", hash: "#/publish", roles: ["teacher", "admin"] },
  { key: "admin", label: "管理后台", icon: "settings", hash: "#/admin", roles: ["admin"] },
  { key: "me", label: "个人中心", icon: "user", hash: "#/me" },
];

/** 手机底部固定五项：桌面独有入口（发布、后台）走头像菜单，不再挤掉个人中心 */
const BOTTOM_ITEMS = [
  { key: "home", label: "首页", icon: "home", hash: "#/" },
  { key: "library", label: "资源库", icon: "book", hash: "#/library" },
  { key: "tasks", label: "任务中心", icon: "tasks", hash: "#/tasks" },
  { key: "pack", label: "美食卡牌", icon: "stack", hash: "#/pack" },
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
  if (!document.startViewTransition || prefersReducedMotion()) return apply();

  const rect = (e?.currentTarget || document.querySelector("[data-theme-toggle]"))?.getBoundingClientRect();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 60;
  const y = rect ? rect.top + rect.height / 2 : 40;
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const vt = document.startViewTransition(apply);
  vt.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 380, easing: "cubic-bezier(.22,1,.36,1)", pseudoElement: "::view-transition-new(root)" }
    );
  }).catch(() => {});
}

export function navigate(hash) {
  if (location.hash === hash) {
    if (state.user || state.guestMode) route();
    return;
  }
  else location.hash = hash;
}

export function setUser(user) {
  state.user = user;
  const slot = document.querySelector("[data-user-slot]");
  accountMenuHandle?.destroy();
  accountMenuHandle = null;
  if (slot && user) {
    slot.classList.remove("glass-on");
    slot.innerHTML = userButton(user);
    mountAccountGlass(slot);
  }
  bindUserMenu();
}

/** 账号菜单项：桌面独有入口（发布、后台）收在这里，退出登录单独成组 */
function accountMenuItems(user) {
  const items = [
    { key: "me", label: "个人中心", icon: icon("user", 18) },
    { key: "settings", label: "设置", icon: icon("settings", 18) },
  ];
  if (user.role !== "student") items.push({ key: "publish", label: "发布资源", icon: icon("upload", 18) });
  if (user.role === "admin") items.push({ key: "admin", label: "管理后台", icon: icon("settings", 18) });
  items.push({ key: "logout", label: "退出登录", icon: icon("logout", 18), destructive: true });
  return items;
}

/** 账号菜单 → 液态玻璃 GlassMenu（头像药丸就是菜单的玻璃；未就绪时保留原生头像按钮 + 卡片菜单） */
function mountAccountGlass(host) {
  const user = state.user;
  if (!host || !user || accountMenuHandle) return;
  accountMenuHandle = mountAccountMenu(host, {
    ariaLabel: "账号菜单",
    avatar: avatarHtml(user.displayName, { size: 34, avatar: user.avatar }),
    label: `${user.displayName} · ${roleLabel(user.role)}`,
    items: accountMenuItems(user),
    onSelect: (key) => handleAccountAction(key),
  });
}

/** 账号菜单里的每一项：原生卡片菜单与玻璃菜单共用 */
async function handleAccountAction(act) {
  if (act === "me") navigate("#/me");
  if (act === "settings") navigate("#/settings");
  if (act === "publish") navigate("#/publish");
  if (act === "admin") navigate("#/admin");
  if (act === "logout") {
    await auth.logout();
    // 与 resource.js 的静态导入保持同一个地址（不带 ?v=），否则会下载并实例化两份
    const { clearResourceCaches } = await import("./resource-cache.js").catch(() => ({}));
    await clearResourceCaches?.().catch(() => {});
    state.user = null;
    location.hash = "";
    await boot();
  }
}

function userButton(user) {
  return avatarHtml(user.displayName, {
    size: 34,
    cls: "avatar-btn",
    avatar: user.avatar,
    tag: "button",
    attrs: `type="button" data-user-menu aria-label="账号菜单"`,
  });
}

/** 外壳里的液态玻璃控件：挂载点里都留着原生按钮兜底，玻璃就绪后整块替换 */
function mountShellGlass() {
  const topbar = document.getElementById("topbar");
  // 顶栏里有 48px 的 GlassSearch：同一行控件统一取 48px（lg）；手机端搜索单独成行，第一行取 40px（md）
  const big = window.matchMedia("(min-width: 701px)").matches;
  const size = big ? "lg" : "md";
  const iconBtnClass = big ? "w-12 !px-0" : "w-10 !px-0";
  const brandTint = "bg-[#1967d2] text-white dark:bg-[#2b7de9]";

  const themeHost = document.querySelector("[data-glass-theme]");
  themeBtnHandle = themeHost
    ? mountButton(themeHost, {
        icon: icon(state.theme === "dark" ? "sun" : "moon", 20),
        ariaLabel: "切换主题",
        size,
        className: iconBtnClass,
        onClick: () => toggleTheme({ currentTarget: themeHost }),
      })
    : null;

  const pubHost = document.querySelector("[data-glass-publish]");
  if (pubHost) {
    mountButton(pubHost, {
      label: "发布",
      icon: icon("plus", 18),
      iconPosition: "start",
      material: "tinted",
      size,
      className: brandTint,
      onClick: () => navigate("#/publish"),
    });
  }

  const loginHost = document.querySelector("[data-glass-login]");
  if (loginHost) {
    mountButton(loginHost, {
      label: "登录 / 注册",
      material: "tinted",
      size,
      className: brandTint,
      onClick: () => leaveGuest(),
    });
  }

  const toggleHost = document.querySelector("[data-glass-search-toggle]");
  if (toggleHost) {
    mountButton(toggleHost, {
      icon: icon("search", 20),
      ariaLabel: "搜索",
      size,
      className: big ? "w-10 !px-0" : iconBtnClass,
      onClick: () => setSearchOpenRef?.(!topbar?.classList.contains("search-open")),
    });
  }

  const accountHost = document.querySelector("[data-user-slot]");
  if (accountHost && state.user) mountAccountGlass(accountHost);
}

/** 全局搜索的三个图层：页面 / 课件资源（接口异步） / 操作 */
function buildSearchLayers() {
  const guestMode = !state.user;
  const pages = [];
  const pushPage = (hash, label, iconName, keywords) =>
    pages.push({ value: hash, label, icon: icon(iconName, 16), ...(keywords ? { keywords } : {}) });
  pushPage("#/", "首页", "home", ["主页", "首页"]);
  if (guestMode) {
    if (state.guest.pages.includes("library")) pushPage("#/library", "资源库", "book", ["课件", "资源"]);
    if (state.guest.pages.includes("leaderboard")) pushPage("#/leaderboard", "学习排行榜", "trophy", ["排行", "榜单"]);
    if (state.guest.pages.includes("announcements")) pushPage("#/announcements", "校园公告", "megaphone", ["公告", "通知"]);
  } else {
    pushPage("#/library", "资源库", "book", ["课件", "资源"]);
    pushPage("#/tasks", "任务中心", "tasks", ["作业", "任务"]);
    pushPage("#/me", "个人中心", "user", ["我的", "资料"]);
    pushPage("#/assets", "我的资产", "stack", ["卡牌", "美食卡", "卡册", "收藏"]);
    pushPage("#/pack", "美食卡牌", "stack", ["抽卡", "卡包"]);
    pushPage("#/leaderboard", "学习排行榜", "trophy", ["排行", "榜单"]);
    pushPage("#/announcements", "校园公告", "megaphone", ["公告", "通知"]);
    pushPage("#/settings", "设置", "settings", ["偏好", "主题"]);
    if (state.user.role !== "student") pushPage("#/publish", "发布资源", "upload", ["上传", "发布"]);
    if (state.user.role === "admin") pushPage("#/admin", "管理后台", "settings", ["后台", "管理", "用户"]);
  }

  const actions = [];
  if (guestMode) {
    actions.push({
      value: "action:login",
      label: "登录 / 注册",
      icon: icon("user", 16),
      keywords: ["登陆", "账号", "密码"],
    });
  } else {
    actions.push({
      value: "action:theme",
      label: state.theme === "dark" ? "切换到浅色模式" : "切换到深色模式",
      icon: icon(state.theme === "dark" ? "sun" : "moon", 16),
      keywords: ["深色", "浅色", "主题", "夜间", "暗黑", "明亮"],
    });
    actions.push({
      value: "action:library",
      label: "在资源库里搜索",
      icon: icon("search", 16),
      keywords: ["全部", "更多"],
    });
  }

  const layers = [
    { value: "pages", label: "页面", icon: icon("compass", 16), items: pages },
    { value: "actions", label: "操作", icon: icon("sparkle", 16), items: actions },
  ];
  if (!guestMode || state.guest.pages.includes("library")) {
    layers.splice(1, 0, {
      value: "resources",
      label: "课件资源",
      icon: icon("book", 16),
      search: async (q) => {
        const query = { q: String(q || "").trim(), size: 8 };
        if (!query.q) return [];
        const data = guestMode ? await guest.resources(query) : await resources.list(query);
        return (data.items || []).map((r) => ({
          value: r.id,
          label: r.title,
          description: [KIND_LABELS[r.kind] || "资源", CATEGORY_LABELS[r.category] || "综合", r.author || "老师"].join(" · "),
          icon: icon(KIND_ICONS[r.kind] || "file", 16),
          keywords: r.summary ? [r.summary] : undefined,
        }));
      },
    });
  }
  return layers;
}

function runSearchAction(item, layerValue) {
  if (layerValue === "resources") return navigate("#/r/" + item.value);
  if (layerValue === "pages") return navigate(item.value);
  if (item.value === "action:login") return leaveGuest();
  if (item.value === "action:theme") return toggleTheme();
  if (item.value === "action:library") {
    const q = document.querySelector(".glass-search-host input")?.value?.trim?.() || "";
    return navigate(q ? "#/library?q=" + encodeURIComponent(q) : "#/library");
  }
}

function renderShell() {
  themeBtnHandle = null;
  focusGlobalSearch = null;
  setSearchOpenRef = null;
  railLens?.destroy();
  railLens = null;
  bottomLens?.destroy();
  bottomLens = null;
  accountMenuHandle?.destroy();
  accountMenuHandle = null;
  const user = state.user;
  const guest = !user;
  const allowed = guest ? state.guest.pages : [];
  const guestItems = GUEST_NAV.filter((n) => allowed.includes(n.key));
  const items = guest ? [] : NAV.filter((n) => !n.roles || n.roles.includes(user.role));
  const canSearch = !guest || allowed.includes("library");
  const app = document.getElementById("app");
  const firstPaint = app.classList.contains("boot-screen");
  app.className = "";
  app.innerHTML = `
    <a class="skip-link" href="#view">跳到主要内容</a>
    <header class="topbar" id="topbar">
      <a class="brand" href="#/">
        <span class="brand-mark"><img src="/favicon.svg?v=2" alt="" width="38" height="38" /></span>
        <span class="brand-name">${state.settings.appName || "云课堂"}</span>
      </a>
      ${
        canSearch
          ? `<div class="topbar-search" id="topbar-search">
              <div class="search" id="search-fallback">
                ${icon("search", 19)}
                <input id="global-search" type="search" placeholder="搜索课件、小游戏、知识点…" autocomplete="off"
                  aria-label="搜索课件、小游戏、知识点" />
                <button type="button" class="search-clear" id="search-clear" aria-label="清除搜索" hidden>${icon("close", 15)}</button>
                <kbd class="search-key" aria-hidden="true">/</kbd>
              </div>
              <div class="glass-search-host" data-glass-search hidden></div>
            </div>`
          : `<span class="search-placeholder"></span>`
      }
      <div class="top-actions">
        ${
          canSearch
            ? `<span class="search-toggle" data-glass-search-toggle><button class="icon-btn" id="search-toggle" aria-label="搜索" aria-expanded="false" aria-controls="global-search">${icon("search", 20)}</button></span>`
            : ""
        }
        ${
          !guest && user.role !== "student"
            ? `<span class="glass-slot desktop-only" data-glass-publish><button class="btn tonal" data-goto="#/publish">${icon("plus", 18)}<span>发布</span></button></span>`
            : ""
        }
        <span class="glass-slot" data-glass-theme><button class="icon-btn" data-theme-toggle aria-label="切换主题">${icon(state.theme === "dark" ? "sun" : "moon", 20)}</button></span>
        ${
          guest
            ? `<span class="glass-slot" data-glass-login><button class="btn sm" data-login-cta>登录 / 注册</button></span>`
            : `<span class="glass-account-host" data-user-slot>${userButton(user)}</span>`
        }
      </div>
    </header>
    <div class="layout">
      <aside class="rail-shell">
       <div class="rail" id="rail" role="radiogroup" aria-label="主导航" aria-orientation="vertical">
        <span class="rail-glide" aria-hidden="true"></span>
        ${
          guest
            ? `${guestItems
                .map(
                  (n) => `<button class="rail-item" role="radio" aria-checked="false" tabindex="-1" data-nav="${n.key}" data-goto="${n.hash}">${icon(n.icon, 21)}<span>${n.label}</span></button>`
                )
                .join("")}
              <div class="rail-label">登录后可用</div>
              <button class="rail-item locked" role="radio" aria-checked="false" tabindex="-1" data-need-login="任务中心">${icon("lock", 19)}<span>任务中心</span></button>
              <button class="rail-item locked" role="radio" aria-checked="false" tabindex="-1" data-need-login="个人中心">${icon("lock", 19)}<span>个人中心</span></button>`
            : `${items
                .map(
                  (n) => `<button class="rail-item" role="radio" aria-checked="false" tabindex="-1" data-nav="${n.key}" data-goto="${n.hash}">${icon(n.icon, 21)}<span>${n.label}</span></button>`
                )
                .join("")}
              <div class="rail-label">学习工具</div>
              <button class="rail-item" role="radio" aria-checked="false" tabindex="-1" data-nav="pack" data-goto="#/pack">${icon("stack", 21)}<span>美食卡牌</span></button>
              <button class="rail-item" role="radio" aria-checked="false" tabindex="-1" data-goto="#/library?kind=game">${icon("game", 21)}<span>小游戏专区</span></button>
              <button class="rail-item" role="radio" aria-checked="false" tabindex="-1" data-nav="leaderboard" data-goto="#/leaderboard">${icon("trophy", 21)}<span>学习排行榜</span></button>`
        }
        <div class="rail-foot">
          云课堂 v1.0<br />Powered by Cloudflare Workers
        </div>
       </div>
      </aside>
      <main class="main">
        <div class="container" id="view" tabindex="-1"></div>
      </main>
    </div>
    <nav class="bottom-nav" id="bottom-nav" role="radiogroup" aria-label="底部导航" aria-orientation="horizontal">
      <span class="bn-glide" aria-hidden="true"></span>
      ${
        guest
          ? `${guestItems
              .map(
                (n) => `<button class="item" role="radio" aria-checked="false" tabindex="-1" data-nav="${n.key}" data-goto="${n.hash}"><span class="ico-wrap">${icon(n.icon, 21)}</span><span>${n.label}</span></button>`
              )
              .join("")}
            <button class="item" role="radio" aria-checked="false" tabindex="-1" data-need-login="个人中心"><span class="ico-wrap">${icon("lock", 21)}</span><span>我的</span></button>`
          : `${BOTTOM_ITEMS.map(
              (n) => `<button class="item" role="radio" aria-checked="false" tabindex="-1" data-nav="${n.key}" data-goto="${n.hash}">
                <span class="ico-wrap">${icon(n.icon, 21)}</span><span>${n.label}</span></button>`
            ).join("")}`
      }
    </nav>
    <button type="button" class="to-top" id="to-top" aria-label="回到顶部">${icon("arrowUp", 19)}</button>`;

  const topbar = document.getElementById("topbar");
  const searchHost = document.querySelector("[data-glass-search]");
  const searchFallback = document.getElementById("search-fallback");
  const searchInput = document.getElementById("global-search");
  const searchClear = document.getElementById("search-clear");
  const nativeSearchToggle = document.getElementById("search-toggle");
  const mobileSearch = window.matchMedia("(max-width: 700px)");

  // “/” 与 Ctrl/Cmd+K 的落点：桌面直达输入框，手机展开搜索条
  focusGlobalSearch = canSearch
    ? () => {
        if (mobileSearch.matches) return setSearchOpen(true);
        const glassInput = topbar?.classList.contains("glass-search-ready") ? searchHost?.querySelector("input") : null;
        const target = glassInput || searchInput;
        if (!target) return;
        target.focus();
        target.select?.();
      }
    : null;

  // —— 液态玻璃：全站搜索（页面 / 课件资源 / 操作 三层） ——
  let glassSearch = null;
  const ensureGlassSearch = () => {
    if (glassSearch || !searchHost || !topbar) return;
    glassSearch = mountSearch(searchHost, {
      label: "全站搜索",
      placeholder: "搜索课件、小游戏、知识点…",
      className: "w-full",
      limit: 8,
      layersAfter: 1600,
      empty: "没有找到相关内容，换个关键词试试",
      layers: buildSearchLayers(),
      onAction: runSearchAction,
      onReady: () => {
        topbar.classList.add("glass-search-ready");
        searchHost.hidden = false;
        if (searchFallback) searchFallback.hidden = true;
      },
    });
  };
  if (searchHost && !mobileSearch.matches) ensureGlassSearch();

  const setSearchOpen = (open) => {
    if (!topbar) return;
    topbar.classList.toggle("search-open", open);
    document.querySelectorAll("#search-toggle, [data-glass-search-toggle] button").forEach((b) => {
      b.setAttribute("aria-expanded", String(open));
    });
    if (!open) {
      searchInput?.blur();
      return;
    }
    if (mobileSearch.matches) ensureGlassSearch();
    setTimeout(() => {
      const glassInput = topbar.classList.contains("glass-search-ready") ? searchHost?.querySelector("input") : null;
      (glassInput || searchInput)?.focus();
    }, 80);
  };
  setSearchOpenRef = setSearchOpen;
  nativeSearchToggle?.addEventListener("click", (e) => {
    e.stopPropagation();
    setSearchOpen(!topbar.classList.contains("search-open"));
  });
  searchInput?.addEventListener("blur", () => {
    setTimeout(() => {
      if (!searchInput.value.trim() && document.activeElement !== searchInput && mobileSearch.matches) setSearchOpen(false);
    }, 120);
  });
  // 手机上点搜索区域以外收起展开条（只绑一次，跨 renderShell 复用；玻璃搜索有自己的结果面板，不在此处误伤）
  if (!window.__ccSearchOutsideBound) {
    window.__ccSearchOutsideBound = true;
    document.addEventListener("click", (e) => {
      const bar = document.getElementById("topbar");
      if (!bar?.classList.contains("search-open")) return;
      if (bar.classList.contains("glass-search-ready")) return;
      if (e.target.closest("#topbar-search") || e.target.closest("[data-glass-search-toggle]")) return;
      const input = document.getElementById("global-search");
      if (input?.value.trim()) return;
      bar.classList.remove("search-open");
    });
  }
  if (searchInput) {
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
  }

  // “/” 与 Ctrl/Cmd+K 聚焦搜索，输入框中不劫持；只绑定一次
  if (!window.__ccSearchKeyBound) {
    window.__ccSearchKeyBound = true;
    document.addEventListener("keydown", (e) => {
      const tag = (e.target.tagName || "").toLowerCase();
      const typing = tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable;
      if ((e.key === "/" && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        if (!focusGlobalSearch) return;
        e.preventDefault();
        focusGlobalSearch();
      }
    });
  }

  // 单选组导航（侧栏 / 手机底栏 / 设置分区）的方向键与 Home / End：移动焦点并选中（漫游 tabindex）
  if (!window.__ccNavRadioKeys) {
    window.__ccNavRadioKeys = true;
    document.addEventListener("keydown", (e) => {
      const cur = e.target?.closest?.('[role="radio"]');
      const group = cur?.closest("#rail, #bottom-nav, .settings-side");
      if (!group) return;
      const items = [...group.querySelectorAll('[role="radio"]')].filter((el) => !el.disabled && !el.classList.contains("locked"));
      const i = items.indexOf(cur);
      if (i < 0) return;
      let j = -1;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") j = (i + 1) % items.length;
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") j = (i - 1 + items.length) % items.length;
      else if (e.key === "Home") j = 0;
      else if (e.key === "End") j = items.length - 1;
      if (j < 0) return;
      e.preventDefault();
      items.forEach((el, n) => el.setAttribute("tabindex", n === j ? "0" : "-1"));
      items[j].focus();
      items[j].click();
    });
  }

  const toTop = document.getElementById("to-top");
  let topVisible = false;
  const syncScrollUI = () => {
    const y = window.scrollY || 0;
    document.getElementById("topbar")?.classList.toggle("scrolled", y > 4);
    const show = y > 720;
    if (toTop && show !== topVisible) {
      topVisible = show;
      toTop.classList.toggle("on", show);
    }
  };
  window.onscroll = syncScrollUI;
  syncScrollUI();
  toTop?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  });

  document.querySelectorAll("[data-login-cta]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      leaveGuest();
    });
  });
  document.querySelectorAll("[data-need-login]").forEach((el) => {
    el.addEventListener("click", () => promptLogin(el.dataset.needLogin));
  });

  bindNav();
  bindUserMenu();
  activateRipples(document);
  mountShellGlass();
  const railEl = document.querySelector("#rail");
  if (railEl) railLens = mountLens(railEl, { value: railEl.querySelector(".rail-item.active")?.dataset.nav || null, orientation: "vertical" });
  const bnavEl = document.querySelector("#bottom-nav");
  if (bnavEl) bottomLens = mountLens(bnavEl, { value: bnavEl.querySelector(".item.active")?.dataset.nav || null, orientation: "horizontal" });
  // 第一次把启动屏换成正式界面：淡入而不是硬切
  if (firstPaint && !prefersReducedMotion()) {
    app.animate?.(
      [{ opacity: 0, transform: "translateY(8px) scale(.995)" }, { opacity: 1, transform: "none" }],
      { duration: 320, easing: "cubic-bezier(.22,1,.36,1)" }
    );
  }
}

function bindNav() {
  document.querySelectorAll("[data-goto]").forEach((el) => {
    if (el.dataset.bound) return;
    el.dataset.bound = "1";
    el.addEventListener("click", (e) => {
      e.preventDefault();
      // 手机上搜索框展开时，点任何导航都先收起来
      document.getElementById("topbar")?.classList.remove("search-open");
      document.getElementById("search-toggle")?.setAttribute("aria-expanded", "false");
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
        ${avatarHtml(u.displayName, { size: 40, avatar: u.avatar })}
        <div><div style="font-weight:600;font-size:13.5px">${u.displayName}</div>
        <div style="font-size:11.5px;color:var(--ink-3)">${roleLabel(u.role)}<span style="margin-left:6px;opacity:.8">${u.className || "未设置班级"}</span></div></div>
      </div>
      <button class="rail-item" data-menu="me" style="height:40px">${icon("user", 18)}<span>个人中心</span></button>
      <button class="rail-item" data-menu="settings" style="height:40px">${icon("settings", 18)}<span>设置</span></button>
      ${u.role !== "student" ? `<button class="rail-item" data-menu="publish" style="height:40px">${icon("upload", 18)}<span>发布资源</span></button>` : ""}
      ${u.role === "admin" ? `<button class="rail-item" data-menu="admin" style="height:40px">${icon("settings", 18)}<span>管理后台</span></button>` : ""}
      <button class="rail-item" data-menu="logout" style="height:40px;color:var(--danger-ink)">${icon("logout", 18)}<span>退出登录</span></button>`;
    document.body.appendChild(menu);
    menu.addEventListener("click", async (ev) => {
      const act = ev.target.closest("[data-menu]")?.dataset.menu;
      if (!act) return;
      menu.remove();
      await handleAccountAction(act);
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
  "/leaderboard": "排行榜",
  "/announcements": "公告",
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
    "/assets": "me",
    "/pack": "pack",
    "/leaderboard": "leaderboard",
    "/announcements": "announcements",
  };
  const key = path.startsWith("/r/") ? "library" : map[path] || (path.startsWith("/tasks") ? "tasks" : "");
  document.querySelectorAll("[data-nav]").forEach((el) => {
    const on = el.dataset.nav === key;
    el.classList.toggle("active", on);
    el.setAttribute("aria-checked", on ? "true" : "false");
    el.setAttribute("tabindex", on ? "0" : "-1");
    if (on) el.setAttribute("aria-current", "page");
    else el.removeAttribute("aria-current");
    // 玻璃透镜的静止高亮与落点：只在当前项里放一枚 [data-glass-highlight]
    const hl = el.querySelector(":scope > [data-glass-highlight]");
    if (on && !hl) {
      const span = document.createElement("span");
      span.className = "nav-lens-hl";
      span.setAttribute("data-glass-highlight", "");
      span.setAttribute("aria-hidden", "true");
      el.prepend(span);
    } else if (!on && hl) hl.remove();
  });
  // 整组都没有选中项时，让第一项可被 Tab 聚焦（单选组的漫游焦点不能全变 -1）
  document.querySelectorAll("#rail, #bottom-nav, .settings-side").forEach((group) => {
    if (!group.querySelector('[role="radio"][tabindex="0"]')) {
      const first = group.querySelector('[role="radio"]:not(.locked):not(:disabled)');
      if (first) first.setAttribute("tabindex", "0");
    }
  });
  railLens?.setValue(key || null);
  bottomLens?.setValue(key || null);
  requestAnimationFrame(syncGlides);
}

/** 把侧栏与底栏的选中滑块移到当前项，切换时是一段滑动而不是生硬换色 */
window.addEventListener("resize", () => requestAnimationFrame(syncGlides), { passive: true });

function syncGlides() {
  const rail = document.querySelector(".rail");
  const railGlide = rail && rail.querySelector(".rail-glide");
  if (rail && railGlide) {
    const act = rail.querySelector(".rail-item.active");
    if (rail.classList.contains("lens-on")) {
      // 液态玻璃透镜接管了滑动高亮，原生滑块让位
      railGlide.style.opacity = "0";
      rail.classList.remove("glide-on");
    } else if (act) {
      rail.classList.add("glide-on");
      railGlide.style.opacity = "1";
      railGlide.style.transform = `translateY(${act.offsetTop}px)`;
    } else {
      railGlide.style.opacity = "0";
      rail.classList.remove("glide-on");
    }
  }
  const nav = document.querySelector(".bottom-nav");
  const bnGlide = nav && nav.querySelector(".bn-glide");
  if (nav && bnGlide) {
    const act = nav.querySelector(".item.active");
    if (nav.classList.contains("lens-on")) {
      bnGlide.style.opacity = "0";
    } else if (act) {
      const w = 46;
      bnGlide.style.opacity = "1";
      bnGlide.style.transform = `translateX(${act.offsetLeft + (act.offsetWidth - w) / 2}px)`;
    } else {
      bnGlide.style.opacity = "0";
    }
  }
}

/* 顶部加载进度条 */
let lastDepth = 0;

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

/* 样式表是异步加载的：首屏骨架先出来，正式界面等样式到位再铺，避免裸样式闪一下 */
function waitForAppCss(timeout = 900) {
  const link = document.querySelector("link[data-app-css]");
  if (!link || link.sheet) return Promise.resolve();
  return Promise.race([
    new Promise((resolve) => link.addEventListener("load", resolve, { once: true })),
    new Promise((resolve) => setTimeout(resolve, timeout)),
  ]);
}

/* 还没加载完的图片先隐形，就位再淡入；已经加载好的不动，避免闪一下 */
function fadeInImages(root) {
  root.querySelectorAll("img").forEach((img) => {
    if (img.complete && img.naturalWidth > 0) return;
    img.classList.add("img-fade");
    const done = () => img.classList.add("img-ready");
    img.addEventListener("load", done, { once: true });
    img.addEventListener("error", done, { once: true });
  });
}

let routeSeq = 0;

/* 记住每个页面滚到哪了：从详情返回列表时不用重新找位置 */
const scrollMemo = new Map();
let lastRouteKey = "";

async function route() {
  const guest = !state.user;
  if (guest && !state.guestMode) return;
  // 换页时让顶栏搜索失去焦点：收起点亮的输入框与「露珠」图层，避免残留在新页面上
  const focusedEl = document.activeElement;
  if (focusedEl && focusedEl.closest && focusedEl.closest(".topbar-search")) focusedEl.blur();
  let { path, params } = currentRoute();

  // 历史遗留：部分入口曾拼出 #/home，统一归到首页
  if (path === "/home") {
    history.replaceState(null, "", "#/");
    path = "/";
  }

  if (path === "/login" || path === "/auth") {
    if (guest) return leaveGuest();
    history.replaceState(null, "", "#/");
    path = "/";
  }

  // 首页未开放时，直接落到第一个开放页面，避免访客一进来就撞提示
  if (guest && (path === "/" || path === "") && !state.guest.pages.includes("home")) {
    const first = state.guest.pages[0];
    if (first) {
      history.replaceState(null, "", "#/" + first);
      path = "/" + first;
    }
  }

  // 换页时收起手机搜索框（搜索跳资源库时保留）
  if (!location.hash.includes("/library")) {
    const tb = document.getElementById("topbar");
    if (tb?.classList.contains("search-open")) {
      tb.classList.remove("search-open");
      document.getElementById("search-toggle")?.setAttribute("aria-expanded", "false");
    }
  }

  // 卡牌游戏是独立页面，直接换页
  if (path === "/pack") {
    location.assign("/pack/");
    return;
  }

  const view = document.getElementById("view");
  if (!view) return;
  // 换页前收掉可能残留的浮层（卡牌详情等挂在 body 上的层），避免页面滚不动
  const floating = document.querySelectorAll(".card-detail");
  if (floating.length) {
    floating.forEach((el) => el.remove());
    if (document.body.style.overflow === "hidden") document.body.style.overflow = "";
  }
  const routeKey = location.hash || "#/";
  const sameRoute = routeKey === lastRouteKey;
  const keepY = window.scrollY || 0;
  if (lastRouteKey && !sameRoute) {
    scrollMemo.set(lastRouteKey, keepY);
    if (scrollMemo.size > 24) scrollMemo.delete(scrollMemo.keys().next().value);
  }
  setActiveNav(path);
  // 点击后立刻把旧页面压暗一档，模块或数据还没到也先有回应
  view.classList.add("view-switching");
  const pageName = path.startsWith("/r/") ? "资源" : PAGE_TITLES[path] || "";
  document.title = pageName ? `${pageName} · ${state.settings?.appName || "云课堂"}` : state.settings?.appName || "云课堂";
  const seq = ++routeSeq;
  startBar();

  const stage = document.createElement("div");
  stage.className = "view-stage";
  const ctx = {
    user: state.user,
    guest,
    guestPages: guest ? state.guest.pages : [],
    settings: state.settings,
    prefs: state.prefs,
    params,
    navigate,
    navigateWait: navigateAndWait,
    login: leaveGuest,
    setUser,
    savePrefs,
    refresh: route,
    refreshPoints(points) {
      if (typeof points !== "number") return;
      if (state.user) state.user.points = points;
      document.querySelectorAll(".hero-stat").forEach((el) => {
        if (el.querySelector("span")?.textContent.trim() === "我的积分") {
          const num = el.querySelector("b");
          if (num) num.textContent = points;
        }
      });
    },
  };

  const NEED = {
    "/tasks": ["任务中心需要登录", "任务、提交与成绩记录都跟着账号走，登录后就能看到老师布置的作业。"],
    "/publish": ["发布资源需要登录", "上传课件需要教师或管理员账号，登录后右侧会多出「发布」入口。"],
    "/admin": ["管理后台需要登录", "管理后台只对管理员开放，登录后才能管理用户和系统设置。"],
    "/me": ["个人中心需要登录", "学习档案、积分、徽章和设置都保存在账号里，登录后即可查看。"],
    "/settings": ["设置需要登录", "外观、提醒、隐私和开发者 API 都跟着账号保存，登录后才能修改。"],
  };

  try {
    if (guest) {
      const g = await lazyGuest();
      const renderLoginPrompt = g.renderLoginPrompt;
      if (path === "/" || path === "") await (await loadView.home()).renderHome(stage, ctx);
      else if (path === "/library") {
        if (!state.guest.pages.includes("library")) {
          renderLoginPrompt(stage, ctx, { title: "资源库没有对访客开放", message: "管理员关闭了访客浏览资源库。登录后可以正常进入。", feature: "资源库" });
        } else await (await loadView.library()).renderLibrary(stage, ctx);
      } else if (path.startsWith("/r/")) {
        if (!state.guest.pages.includes("library")) {
          renderLoginPrompt(stage, ctx, { title: "资源详情需要登录", message: "管理员没有对访客开放资源库。登录后即可查看并打开这份资源。" });
        } else await (await loadView.resource()).renderResource(stage, ctx, path.slice(3));
      } else if (path === "/leaderboard") {
        if (!state.guest.pages.includes("leaderboard")) {
          renderLoginPrompt(stage, ctx, { title: "排行榜没有对访客开放", message: "管理员关闭了访客查看排行榜。登录后可以看到完整榜单。", feature: "排行榜" });
        } else await g.renderLeaderboard(stage, ctx);
      } else if (path === "/announcements") {
        if (!state.guest.pages.includes("announcements")) {
          renderLoginPrompt(stage, ctx, { title: "公告没有对访客开放", message: "管理员关闭了访客查看公告。登录后可以查看全校与班级公告。", feature: "公告" });
        } else await g.renderNotices(stage, ctx);
      } else {
        const need = NEED[path];
        renderLoginPrompt(stage, ctx, {
          title: need ? need[0] : "这个页面需要登录",
          message: need ? need[1] : "访客可以浏览首页、资源库、排行榜和公告；其他页面登录后才可用。",
        });
      }
    } else if (path === "/" || path === "") await (await loadView.home()).renderHome(stage, ctx);
    else if (path === "/library") await (await loadView.library()).renderLibrary(stage, ctx);
    else if (path.startsWith("/r/")) await (await loadView.resource()).renderResource(stage, ctx, path.slice(3));
    else if (path === "/tasks") await (await loadView.tasks()).renderTasks(stage, ctx, params.get("id"));
    else if (path === "/publish") await (await loadView.publish()).renderPublish(stage, ctx, params.get("id"));
    else if (path === "/admin") await (await loadView.admin()).renderAdmin(stage, ctx);
    else if (path === "/me") await (await loadView.profile()).renderProfile(stage, ctx);
    else if (path === "/assets") await (await loadView.assets()).renderAssets(stage, ctx);
    else if (path === "/settings") await (await loadView.settings()).renderSettings(stage, ctx);
    else if (path === "/leaderboard") {
      const { renderLeaderboard } = await lazyGuest();
      await renderLeaderboard(stage, ctx);
    } else if (path === "/announcements") {
      const { renderNotices } = await lazyGuest();
      await renderNotices(stage, ctx);
    }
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
      if (guest) {
        const { renderLoginPrompt } = await lazyGuest();
        renderLoginPrompt(stage, ctx, { title: "登录状态已失效", message: "请重新登录后再试。" });
      } else {
        state.user = null;
        return boot();
      }
    } else {
      endBar();
      // 页面模块下载失败（断网 / 发版后旧 chunk 失效）时，单纯重跑路由没用，直接整页重载
      const rawMsg = String(err?.message || "");
      const chunkFailed = /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to fetch module/i.test(rawMsg);
      if (err.code === "offline") {
        stage.innerHTML = `<div class="empty" style="padding-top:9vh"><div class="ico">${icon("plug", 44)}</div>
          <p>当前没有网络</p>
          <p style="font-size:12.5px;color:var(--ink-3)">这台设备上缓存过的页面和课件都能打开，联网后这里会自动恢复。</p>
          <p><a class="btn tonal" href="#/library">看看缓存里的资源</a>
             <button class="btn" data-retry>重新加载</button></p></div>`;
      } else if (chunkFailed) {
        stage.innerHTML = `<div class="empty" style="padding-top:9vh"><div class="ico">${icon("refresh", 44)}</div>
          <p>页面资源没有加载完整</p>
          <p style="font-size:12.5px;color:var(--ink-3)">可能是网络波动，或者站点刚刚更新了版本。重新加载一次就好。</p>
          <p><button class="btn tonal" data-hard-reload>重新加载页面</button></p></div>`;
      } else {
        stage.innerHTML = `<div class="empty"><div class="ico">${icon("refresh", 44)}</div><p>${escapeHtml(err.code === "timeout" ? "请求超时，请检查网络后重试" : err.message || "加载失败")}</p>
          <p><button class="btn tonal" data-retry>重新加载</button></p></div>`;
      }
    }
  }
  if (seq !== routeSeq) return;
  view.replaceChildren(stage);
  fadeInImages(stage);
  requestAnimationFrame(() => view.classList.remove("view-switching"));
  const depth = path.startsWith("/r/") ? 2 : (!path || path === "/" ? 0 : 1);
  const dir = depth >= lastDepth ? 1 : -1;
  lastDepth = depth;
  if (!prefersReducedMotion()) {
    stage.animate?.(
      [{ opacity: .88, transform: `translateX(${dir * 14}px)` }, { opacity: 1, transform: "none" }],
      { duration: 210, easing: "cubic-bezier(.22,1,.36,1)" }
    );
  }
  [...stage.querySelectorAll(".res-card, .task-card, .asset-slot.got")].forEach((el, i) => {
    el.style.setProperty("--i", String(Math.min(i, 10)));
  });
  const restoreY = sameRoute ? keepY : scrollMemo.get(routeKey) || 0;
  window.scrollTo({ top: restoreY, behavior: "instant" });
  lastRouteKey = routeKey;
  endBar();
  // 供 view transition（如液态玻璃动作按钮的 sweep）等待新页面渲染完成
  window.dispatchEvent(new CustomEvent("cc:routed"));
}

/** 首屏内容渲染完成（或 2.2s 兜底）后，在浏览器空闲时放行液态玻璃组件岛 */
function scheduleGlassWake() {
  let woken = false;
  const wake = () => {
    if (woken) return;
    woken = true;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 300));
    idle(() => releaseGlass(), { timeout: 1000 });
  };
  window.addEventListener("cc:routed", wake, { once: true });
  // 登录 / 初始化 / 启动失败等非路由界面没有 cc:routed，用兜底轮询；还停在启动页（接口在路上）时先不抢带宽
  let armed = 0;
  const fallback = () => {
    if (woken) return;
    if (document.getElementById("app")?.classList.contains("boot-screen") && armed++ < 12) {
      setTimeout(fallback, 1200);
      return;
    }
    wake();
  };
  setTimeout(fallback, 2200);
}

async function boot() {
  // 先用本地缓存铺外观，避免深色用户看到浅色闪一下
  applyPrefs(state.prefs, { persist: false });
  // 玻璃组件岛不再和首屏抢跑：等首屏渲染完再放行（登录页 / 初始化页 / 慢接口由定时器兜底）
  scheduleGlassWake();
  const app = document.getElementById("app");

  let status = null;
  let booted = null;
  try {
    booted = await bootstrap();
    status = booted;
    state.settings = status;
  } catch (err) {
    app.className = "";
    app.innerHTML = `<div class="empty" style="padding-top:22vh"><div class="ico">${icon("plug", 40)}</div>
      <p>无法连接到服务</p><p style="font-size:12px">${escapeHtml(err.message || "请检查网络后重试")}</p>
      <p><button class="btn tonal" data-hard-reload>重试</button></p></div>`;
    return;
  }

  document.title = state.settings.appName || "云课堂";
  state.guest = { enabled: Boolean(status.guestAccess), pages: Array.isArray(status.guestPages) ? status.guestPages : [] };

  if (!status.installed) {
    const { renderSetup } = await lazySetup();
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

  state.user = booted.user || null;
  if (status.offline) {
    // 离线启动：界面和上次的偏好照常，数据部分由各页面自己兜底
    setTimeout(() => toast("离线模式：这里是上次同步的内容", "error"), 800);
  }
  // 服务端设置是准绳（换设备也能带走）
  if (booted.prefs) applyPrefs(booted.prefs);

  if (!state.user) {
    if (state.guest.enabled) {
      state.guestMode = true;
      renderShell();
      route();
      const oauthCode = new URLSearchParams(location.search).get("oauth");
      if (oauthCode) {
        const { OAUTH_ERRORS } = await lazyAuth();
        toast(OAUTH_ERRORS[oauthCode] || "第三方登录没有完成，请重试", "error");
        history.replaceState(null, "", location.pathname + location.hash);
      }
      return;
    }
    state.guestMode = false;
    const { renderAuth } = await lazyAuth();
    renderAuth(app, { settings: state.settings, onLogin: afterLoginAndWait });
    return;
  }

  await waitForAppCss();
  renderShell();
  route();
  // 空闲时预取常用页面，切页时不用再等网络
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
  idle(() => {
    loadView.library();
    loadView.tasks();
    loadView.assets();
  });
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

/** 跳到 hash 并等新页面渲染完成（供 sweep 的 change 使用）；超时也放行，不让动画卡住 */
export function navigateAndWait(hash, timeout = 2600) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener("cc:routed", finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, timeout);
    window.addEventListener("cc:routed", finish);
    if (location.hash === hash) route();
    else location.hash = hash;
  });
}

/** 登录成功：等首页渲染完再揭幕（sweep change 可 await） */
function afterLoginAndWait(user, prefs) {
  const wait = new Promise((resolve) => {
    const finish = () => {
      window.removeEventListener("cc:routed", finish);
      resolve();
    };
    window.addEventListener("cc:routed", finish);
    setTimeout(finish, 2600);
  });
  afterLogin(user, prefs);
  return wait;
}

function resumeGuest() {
  if (!state.guest.enabled) return;
  state.guestMode = true;
  renderShell();
  route();
}

function leaveGuest() {
  // 从受限页面去登录时，先把地址退回最近一个开放页，登录/随便看看都不会再撞提示
  if (state.guestMode) {
    const { path } = currentRoute();
    const allowed =
      path === "/" || path === "" ||
      (path === "/library" && state.guest.pages.includes("library")) ||
      (path === "/leaderboard" && state.guest.pages.includes("leaderboard")) ||
      (path === "/announcements" && state.guest.pages.includes("announcements")) ||
      (path.startsWith("/r/") && state.guest.pages.includes("library"));
    if (!allowed) {
      const first = state.guest.pages[0];
      history.replaceState(null, "", first ? "#/" + first : "#/");
    }
  }
  state.guestMode = false;
  const app = document.getElementById("app");
  lazyAuth().then(({ renderAuth }) =>
    renderAuth(app, {
      settings: state.settings,
      onLogin: afterLoginAndWait,
      onGuest: state.guest.enabled ? resumeGuest : null,
    })
  );
}

async function promptLogin(feature = "这个页面") {
  const labels = { home: "首页", library: "资源库", leaderboard: "排行榜", announcements: "公告" };
  const pages = state.guest.pages.map((p) => labels[p]).filter(Boolean);
  const allowed = pages.length ? `访客现在可以浏览${pages.join("、")}。` : "管理员暂时没有开放访客浏览。";
  const yes = await confirmDialog({
    title: "需要登录",
    message: `${feature}需要登录后才能使用。${allowed}`,
    okText: "去登录",
  });
  if (yes) leaveGuest();
}

// 页面内的"重新加载"只重跑当前路由，不整页刷新，快得多
document.addEventListener("click", (event) => {
  const hard = event.target.closest("[data-hard-reload]");
  if (hard) {
    event.preventDefault();
    hard.disabled = true;
    hard.textContent = "正在重新加载…";
    location.reload();
    return;
  }
  const btn = event.target.closest("[data-retry]");
  if (!btn) return;
  event.preventDefault();
  btn.disabled = true;
  btn.textContent = "正在重试…";
  route();
});

/* 「跳到主要内容」：只把焦点交给 #view，不改 hash —— hash 是 SPA 路由，改成 #view 会落到 404 */
document.addEventListener("click", (event) => {
  const skip = event.target.closest(".skip-link");
  if (!skip) return;
  event.preventDefault();
  const v = document.getElementById("view");
  if (!v) return;
  v.focus({ preventScroll: true });
  v.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
});

/* 悬停或键盘聚焦站内入口时顺手预取目标页面模块：
   首访时如果用户没等空闲预缓存就点进去，切页也不用再等一个网络来回 */
const prefetchView = (() => {
  const done = new Set();
  const pick = (path) => {
    if (path.startsWith("/r/")) return "resource";
    if (path.startsWith("/settings")) return "settings";
    if (path.startsWith("/tasks")) return "tasks";
    return {
      "/": "home",
      "/library": "library",
      "/publish": "publish",
      "/admin": "admin",
      "/me": "profile",
      "/assets": "assets",
    }[path] || "";
  };
  return (hash) => {
    if (!hash || !hash.startsWith("#/")) return;
    const path = hash.slice(1).split("?")[0] || "/";
    const name = pick(path);
    if (!name || done.has(name)) return;
    done.add(name);
    const loader = loadView[name];
    if (loader) loader().catch(() => done.delete(name));
  };
})();
const prefetchOnIntent = (event) => {
  const el = event.target?.closest?.("[data-goto], a[href^='#/']");
  if (el) prefetchView(el.dataset.goto || el.getAttribute("href"));
};
document.addEventListener("pointerover", prefetchOnIntent, { passive: true });
document.addEventListener("focusin", prefetchOnIntent);

// 路由只注册一次：登录 / 初始化完成后同样生效
window.addEventListener("hashchange", () => {
  // 记录站内跳转次数：资源页「返回」按钮据此决定 history.back() 还是回资源库
  window.__ccNavDepth = (window.__ccNavDepth || 0) + 1;
  if (state.user || state.guestMode) route();
});

registerSW();

// 断网/恢复时给一次明确反馈，避免以为页面卡住
window.addEventListener("offline", () => {
  if (!state.settings?.installed) return;
  toast("网络已断开，正在用本地缓存", "error");
});
window.addEventListener("online", () => toast("网络已恢复", "success"));

boot();
