import { resources, guest } from "../api.js";
import { escapeHtml, icon, toast, skeletonGrid, CATEGORY_LABELS } from "../ui.js";
import { resourceCard, bindResourceCards } from "./components.js";

const KIND_TABS = [
  { key: "", label: "全部" },
  { key: "html", label: "互动课件" },
  { key: "pkg", label: "课件包" },
  { key: "game", label: "小游戏" },
  { key: "link", label: "外部链接" },
];

/* 学科下拉直接跟全站 CATEGORY_LABELS 走，发布页能选的这里都能筛 */
const CATS = ["", ...Object.keys(CATEGORY_LABELS)];

export async function renderLibrary(view, ctx) {
  const { params, user } = ctx;
  const isGuest = ctx.guest || !user;
  const role = user ? user.role : "guest";
  const state = {
    q: params.get("q") || "",
    kind: params.get("kind") || "",
    category: params.get("category") || "",
    sort: params.get("sort") || "latest",
    mine: params.get("mine") === "1",
    page: 1,
    total: 0,
    loaded: [],
  };

  view.innerHTML = `
    <div class="page-head library-head">
      <div>
        <h1 class="page-title">资源库</h1>
        <p class="page-sub">${
          isGuest
            ? "公开课件与小游戏，访客可以查看简介；登录后才能在浏览器里打开学习。"
            : "老师上传的互动课件、多文件课件包、小游戏与学习链接，点开即用，无需下载"
        }</p>
      </div>
      <span class="spacer"></span>
      ${!isGuest && role !== "student" ? `<button class="btn" data-go="#/publish">${icon("upload", 18)} 发布资源</button>` : ""}
    </div>

    <div class="toolbar">
      <div class="chips" id="kind-tabs">
        ${KIND_TABS.map(
          (t) => `<button class="chip ${state.kind === t.key ? "active" : ""}" data-kind="${t.key}">${t.label}</button>`
        ).join("")}
      </div>
      <span class="spacer"></span>
      <select class="select" id="cat-select">
        ${CATS.map((c) => `<option value="${c}" ${state.category === c ? "selected" : ""}>${c ? CATEGORY_LABELS[c] : "全部学科"}</option>`).join("")}
      </select>
      <select class="select" id="sort-select">
        <option value="latest" ${state.sort === "latest" ? "selected" : ""}>最新发布</option>
        <option value="popular" ${state.sort === "popular" ? "selected" : ""}>最多浏览</option>
        <option value="liked" ${state.sort === "liked" ? "selected" : ""}>最多点赞</option>
      </select>
      ${!isGuest && role !== "student" ? `<button class="chip ${state.mine ? "active" : ""}" id="mine-tab">${icon("user", 15)} 我发布的</button>` : ""}
    </div>

    <div id="result-meta" class="result-meta"></div>
    <div id="grid">${skeletonGrid(8)}</div>
    <div style="text-align:center;margin-top:24px" id="more-wrap"></div>`;

  const grid = view.querySelector("#grid");
  const meta = view.querySelector("#result-meta");
  const moreWrap = view.querySelector("#more-wrap");

  function syncUrl() {
    const p = new URLSearchParams();
    if (state.q) p.set("q", state.q);
    if (state.kind) p.set("kind", state.kind);
    if (state.category) p.set("category", state.category);
    if (state.sort !== "latest") p.set("sort", state.sort);
    if (state.mine) p.set("mine", "1");
    const qs = p.toString();
    history.replaceState(null, "", "#/library" + (qs ? "?" + qs : ""));
  }

  let loadSeq = 0;

  async function load(reset = false) {
    const seq = ++loadSeq;
    if (reset) {
      state.page = 1;
      state.loaded = [];
      grid.innerHTML = skeletonGrid(8);
    }
    const query = {
      page: state.page,
      size: 24,
      sort: state.sort,
    };
    if (state.q) query.q = state.q;
    if (state.kind) query.kind = state.kind;
    if (state.category) query.category = state.category;
    if (state.mine) query.mine = "1";

    const data = isGuest ? await guest.resources(query) : await resources.list(query);
    // 连续切换筛选时，晚到的旧响应直接丢掉，别把新结果盖回去
    if (seq !== loadSeq) return;
    state.total = data.total;
    state.loaded = state.loaded.concat(data.items);

    meta.innerHTML = `<span>共 ${data.total} 个资源</span>${
      state.q
        ? `<button class="search-tag" id="clear-q" title="清除搜索">搜索「${escapeHtml(state.q)}」${icon("close", 12)}</button>`
        : ""
    }`;
    meta.querySelector("#clear-q")?.addEventListener("click", () => {
      state.q = "";
      const gs = document.querySelector("#global-search");
      if (gs) gs.value = "";
      syncUrl();
      load(true).catch((e) => toast(e.message, "error"));
    });
    const pristine = !state.q && !state.kind && !state.category && !state.mine && data.total === 0;
    // 加载更多只把新卡片接在后面，已经看过的卡片不再重播入场动画
    const appendMode = !reset && state.loaded.length > data.items.length && data.items.length > 0;
    const box = appendMode ? grid.querySelector(".grid") : null;
    if (box) {
      const tmp = document.createElement("div");
      tmp.innerHTML = data.items.map(resourceCard).join("");
      [...tmp.children].forEach((el, i) => {
        el.style.setProperty("--i", String(Math.min(i, 10)));
        box.appendChild(el);
      });
    } else grid.innerHTML = state.loaded.length
      ? `<div class="grid">${state.loaded.map(resourceCard).join("")}</div>`
      : pristine
        ? `<div class="empty">
             <div class="ico">${icon("folder", 44)}</div>
             <p>${isGuest ? "还没有公开资源" : role === "student" ? "还没有可用的资源" : "资源库还是空的"}</p>
             <p style="font-size:12px">${
               isGuest
                 ? "等老师发布第一份公开课件，就能在这里预览"
                 : role === "student"
                 ? "等老师上传第一节课件，就能在这里点开使用"
                 : "上传第一个课件（单个 HTML 或整个 zip 课件包），学生就能在这里点开使用"
             }</p>
             ${
               isGuest || role === "student"
                 ? ""
                 : `<a class="btn" href="#/publish" style="margin-top:16px;display:inline-flex">${icon("upload", 16)} 发布第一个资源</a>`
             }
           </div>`
        : `<div class="empty">
             <div class="ico">${icon("search", 40)}</div>
             <p>${state.q ? `没有找到「${escapeHtml(state.q)}」` : "这个分类还没有资源"}</p>
             <p style="font-size:12px">换个关键词，或者清除筛选看全部</p>
             <button class="btn tonal" id="clear-filters" style="margin-top:14px">清除筛选</button>
           </div>`;

    bindResourceCards(grid);
    grid.querySelector("#clear-filters")?.addEventListener("click", () => {
      state.q = "";
      state.kind = "";
      state.category = "";
      state.mine = false;
      const gs = document.querySelector("#global-search");
      if (gs) gs.value = "";
      view.querySelectorAll("[data-kind]").forEach((b) => b.classList.toggle("active", b.dataset.kind === ""));
      view.querySelector("#cat-select").value = "";
      view.querySelector("#mine-tab")?.classList.remove("active");
      syncUrl();
      load(true).catch((e) => toast(e.message, "error"));
    });

    moreWrap.innerHTML =
      state.loaded.length < state.total
        ? `<button class="btn tonal" id="more-btn">加载更多（${state.loaded.length}/${state.total}）</button>`
        : "";
    const moreBtn = moreWrap.querySelector("#more-btn");
    if (moreBtn) {
      moreBtn.addEventListener("click", async () => {
        moreBtn.disabled = true;
        moreBtn.textContent = "加载中…";
        state.page += 1;
        try {
          await load();
        } catch (err) {
          state.page -= 1;
          toast(err.message, "error");
          moreBtn.disabled = false;
          moreBtn.textContent = `加载更多（${state.loaded.length}/${state.total}）`;
        }
      });
    }
  }

  view.querySelectorAll("[data-kind]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.kind = btn.dataset.kind;
      view.querySelectorAll("[data-kind]").forEach((b) => b.classList.toggle("active", b === btn));
      syncUrl();
      load(true).catch((e) => toast(e.message, "error"));
    });
  });

  view.querySelector("#cat-select").addEventListener("change", (e) => {
    state.category = e.target.value;
    syncUrl();
    load(true).catch((err) => toast(err.message, "error"));
  });

  view.querySelector("#sort-select").addEventListener("change", (e) => {
    state.sort = e.target.value;
    syncUrl();
    load(true).catch((err) => toast(err.message, "error"));
  });

  const mineTab = view.querySelector("#mine-tab");
  if (mineTab) {
    mineTab.addEventListener("click", () => {
      state.mine = !state.mine;
      mineTab.classList.toggle("active", state.mine);
      syncUrl();
      load(true).catch((e) => toast(e.message, "error"));
    });
  }

  view.querySelectorAll("[data-go]").forEach((el) => el.addEventListener("click", () => (location.hash = el.dataset.go)));

  await load(true);
}
