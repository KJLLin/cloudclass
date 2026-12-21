import { resources } from "../api.js";
import { escapeHtml, icon, toast, CATEGORY_LABELS, COVER_LIST, coverClass } from "../ui.js";
import { mountTabs, mountButton, mountActionButton, mountSelect, mountCheckbox } from "../glass.js";
const BRAND_TINT = "bg-[#1967d2] text-white dark:bg-[#2b7de9]";
const COVER_NAMES = { blue: "蓝", indigo: "靛青", violet: "紫", green: "绿", cyan: "青", amber: "琥珀", rose: "粉", slate: "灰" };
import { unzip, pickEntry, fileKind, formatSize } from "../unzip.js";

const CATS = Object.entries(CATEGORY_LABELS);

const FILE_ICON = {
  html: "code",
  css: "palette",
  js: "code",
  image: "image",
  data: "file",
  media: "play",
  file: "file",
};

export async function renderPublish(view, ctx, editId) {
  if (ctx.user.role === "student") {
    view.innerHTML = `<div class="empty" style="padding-top:14vh"><div class="ico">${icon("shield", 44)}</div>
      <p>只有教师和管理员可以发布资源</p><p><a class="btn tonal" href="#/library">去资源库看看</a></p></div>`;
    return;
  }

  let editing = null;
  if (editId) {
    try {
      editing = (await resources.get(editId)).resource;
    } catch (err) {
      toast(err.message, "error");
    }
  }

  // 学科下拉的玻璃值（原生 <select> 仍留在表单里做回退；组件岛接管后由这里作为提交来源）
  let glassCategory = "";
  // 可见范围 / 下载权限的玻璃状态（原生控件保留作回退，提交以这里为准）
  let visibility = editing?.visibility === "class" ? "class" : "public";
  let allowDownload = Boolean(editing?.allowDownload);

  const state = {
    kind: editing?.kind || "html",
    cover: editing?.cover || "blue",
    mode: "upload",
    html: null,
    fileName: "",
    zipFile: null,
    nested: new Set(),
    nestLoaded: false,
    zipFiles: null,
    zipEntry: null,
    zipError: "",
  };

  view.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">${editing ? "编辑资源" : "发布教学资源"}</h1>
        <p class="page-sub">单文件课件直接上传 HTML；多文件项目打包成 zip，学生照样一点即用</p>
      </div>
      <span class="spacer"></span>
      <a class="btn ghost page-back" href="#/library">${icon("back", 17)} 返回资源库</a>
    </div>

    <div class="split publish-split">
      <form class="card" id="pub-form" style="padding:24px">
        <div class="field">
          <label for="f-title">资源标题 *</label>
          <input class="input" id="f-title" name="title" maxlength="60" placeholder="例如：函数图像实验室" required
            value="${escapeHtml(editing?.title || "")}" />
        </div>
        <div class="field">
          <label for="f-summary">一句话简介</label>
          <textarea class="textarea" id="f-summary" name="summary" maxlength="200" style="min-height:72px"
            placeholder="告诉学生这个资源能做什么">${escapeHtml(editing?.summary || "")}</textarea>
        </div>

        <div class="form-row">
          <div class="field">
            <label for="f-cat">学科</label>
            <span class="glass-select-host block" data-cat-host>
              <select class="select" id="f-cat" name="category" style="width:100%;height:44px;border-radius:14px">
                ${CATS.map(([k, v]) => `<option value="${k}" ${editing?.category === k ? "selected" : ""}>${v}</option>`).join("")}
              </select>
            </span>
          </div>
          <div class="field">
            <label>资源类型</label>
            ${
              editing
                ? `<div class="segmented is-static" aria-disabled="true">
                    <button type="button" data-kind="html" class="${state.kind === "html" ? "active" : ""}" disabled>课件</button>
                    <button type="button" data-kind="game" class="${state.kind === "game" ? "active" : ""}" disabled>小游戏</button>
                    <button type="button" data-kind="pkg" class="${state.kind === "pkg" ? "active" : ""}" disabled>课件包</button>
                    <button type="button" data-kind="link" class="${state.kind === "link" ? "active" : ""}" disabled>外链</button>
                  </div>`
                : `<div class="glass-tabs-host pub-kind-host" data-kind-host>
                    <div class="segmented" id="kind-seg">
                      <button type="button" data-kind="html" class="${state.kind === "html" ? "active" : ""}">课件</button>
                      <button type="button" data-kind="game" class="${state.kind === "game" ? "active" : ""}">小游戏</button>
                      <button type="button" data-kind="pkg" class="${state.kind === "pkg" ? "active" : ""}">课件包</button>
                      <button type="button" data-kind="link" class="${state.kind === "link" ? "active" : ""}">外链</button>
                    </div>
                  </div>`
            }
            ${editing ? `<p class="hint" style="margin:6px 0 0">资源类型和内容在发布后不可更改，这里只能修改标题、简介、学科等信息。</p>` : ""}
          </div>
        </div>

        <div class="field">
          <label for="f-tags">标签（用逗号分隔）</label>
          <input class="input" id="f-tags" name="tags" placeholder="例如：二次函数, 图像变换"
            value="${escapeHtml((editing?.tags || []).join(", "))}" />
        </div>

        <div class="field">
          <label>可见范围</label>
          <div class="pub-vis-row">
            <div class="glass-tabs-host pub-vis-host" data-vis-host>
              <div class="segmented" id="vis-seg" role="radiogroup" aria-label="可见范围">
                <button type="button" role="radio" data-vis="public" aria-checked="${visibility === "public"}" class="${visibility === "public" ? "active" : ""}">全校可见</button>
                <button type="button" role="radio" data-vis="class" aria-checked="${visibility === "class"}" class="${visibility === "class" ? "active" : ""}">仅指定班级</button>
              </div>
            </div>
            <input class="input" name="className" aria-label="班级名称" placeholder="班级，例如 初二(3)班" style="max-width:200px;height:40px;border-radius:14px"
              value="${escapeHtml(editing?.className || ctx.user.className || "")}" />
          </div>
        </div>

        <div class="field">
          <label>下载权限</label>
          <div class="glass-check-host" data-download-host>
            <label class="check-line">
              <input type="checkbox" name="allowDownload" value="1" ${allowDownload ? "checked" : ""} />
              <span>允许其他同学下载原文件<em>关闭时只能在站内浏览，原文件不对他人开放</em></span>
            </label>
          </div>
        </div>

        <div class="field" id="content-field">
          <label>资源内容 *</label>

          <div id="single-pane">
            <div class="glass-tabs-host pub-mode-host" data-mode-host style="margin-bottom:12px">
              <div class="segmented" id="mode-seg">
                <button type="button" data-mode="upload" class="active">上传 HTML</button>
                <button type="button" data-mode="code">粘贴代码</button>
              </div>
            </div>

            <div id="upload-pane">
              <div class="upload-zone" id="drop-zone" tabindex="0" role="button">
                <div class="upz-ico">${icon("upload", 26)}</div>
                <p><b>点击选择</b> 或把 HTML 文件拖到这里</p>
                <p class="hint">支持 .html / .htm，原文件不超过 4MB，压缩后需小于 2MB</p>
                <p id="file-name" style="color:var(--brand);font-size:12.5px;margin-top:8px">${state.fileName}</p>
              </div>
              <input type="file" id="file-input" accept=".html,.htm,text/html" hidden />
            </div>

            <div id="code-pane" style="display:none">
              <textarea class="textarea" id="code-input" spellcheck="false" aria-label="HTML 代码"
                style="min-height:220px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12.5px"
                placeholder="<!doctype html>&#10;<html>..."></textarea>
            </div>
          </div>

          <div id="pkg-pane" style="display:none">
            <div class="pkg-drop" id="pkg-drop" tabindex="0" role="button" aria-label="上传 zip 课件包">
              <input type="file" id="pkg-input" accept=".zip,application/zip,application/x-zip-compressed" hidden />

              <div id="pkg-idle">
                <div class="pkg-ico">${icon("folder", 30)}</div>
                <p><b>把 .zip 拖进来</b> 或点击选择</p>
                <p class="hint">把 index.html、CSS、JS、图片一起打包，学生打开就是完整项目</p>
                <div class="pkg-chips">
                  <span>压缩包 ≤ 24MB</span><span>≤ 120 个文件</span><span>自动解压校验</span>
                </div>
              </div>

              <div id="pkg-loading" hidden>
                <div class="pkg-spinner"></div>
                <p style="margin:10px 0 0;font-size:13px;color:var(--ink-2)">正在解压并校验文件…</p>
              </div>

              <div id="pkg-ready" hidden></div>
            </div>
            <div id="pkg-msg" class="pkg-msg" hidden></div>

            <div class="nest-pick" id="nest-pick" hidden>
              <div class="nest-head">
                <div>
                  <b>引用其他资源包</b>
                  <span>可选，只支持一层，最多 12 个 · 课件里用 /embed/&lt;资源包&gt;/文件名 嵌入</span>
                </div>
                <span class="nest-count" id="nest-count">未选择</span>
              </div>
              <div class="nest-list" id="nest-list"></div>
            </div>
          </div>

          <div class="field" id="link-field" style="display:none;margin-top:12px">
            <label for="f-link">链接地址 *</label>
            <input class="input" id="f-link" name="linkUrl" placeholder="https://" value="${escapeHtml(editing?.linkUrl || "")}" />
          </div>
        </div>

        <div class="pub-actions" style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap">
          <span class="glass-btn-host" data-submit-host><button class="btn lg" type="submit" id="submit-btn">${editing ? "保存修改" : "发布资源"}</button></span>
          <span class="glass-btn-host" data-preview-host><button class="btn ghost lg" type="button" id="preview-btn">${icon("eye", 18)} 预览</button></span>
        </div>
      </form>

      <div style="display:flex;flex-direction:column;gap:18px">
        <div class="card">
          <h3 class="section-title" style="font-size:14px;margin-bottom:12px">封面配色</h3>
          <div style="display:flex;gap:10px;flex-wrap:wrap" id="cover-picker">
            ${COVER_LIST.map(
              (c) => `<button type="button" class="cover-dot ${coverClass(c)}" data-cover="${c}" aria-label="封面配色${COVER_NAMES[c] || ""}"
                aria-pressed="${state.cover === c}"></button>`
            ).join("")}
          </div>
        </div>

        <div class="card">
          <h3 class="section-title" style="font-size:14px;margin-bottom:10px">内容预览</h3>
          <div style="border-radius:16px;overflow:hidden;border:1px solid var(--line);background:#0f1420;position:relative">
            <iframe id="preview" class="preview-frame" sandbox="allow-scripts" title="预览"></iframe>
            <div id="preview-empty" class="preview-empty">
              ${icon("eye", 26)}
              <span>发布后在播放页查看效果</span>
            </div>
          </div>
          <p class="hint">预览使用沙箱渲染，与真实播放效果一致</p>
        </div>

        <div class="card" style="background:var(--surface-2)">
          <h3 class="section-title" style="font-size:14px;margin-bottom:8px">${icon("info", 16)} 上传小贴士</h3>
          <ul class="tip-list" id="upload-tips"></ul>
        </div>
      </div>
    </div>`;

  const $ = (sel) => view.querySelector(sel);
  const form = $("#pub-form");
  const dropZone = $("#drop-zone");
  const fileInput = $("#file-input");
  const codeInput = $("#code-input");
  const preview = $("#preview");
  const previewEmpty = $("#preview-empty");
  const linkField = $("#link-field");
  const contentField = $("#content-field");
  const singlePane = $("#single-pane");
  const pkgPane = $("#pkg-pane");
  const pkgDrop = $("#pkg-drop");
  const pkgInput = $("#pkg-input");
  const pkgIdle = $("#pkg-idle");
  const pkgLoading = $("#pkg-loading");
  const pkgReady = $("#pkg-ready");
  const pkgMsg = $("#pkg-msg");

  function currentHtml() {
    return state.mode === "upload" ? state.html : codeInput.value;
  }

  function updatePreview() {
    const html = currentHtml();
    if (html && state.kind !== "pkg" && state.kind !== "link") {
      preview.srcdoc = html;
      previewEmpty.hidden = true;
    } else {
      preview.srcdoc = "";
      previewEmpty.hidden = false;
    }
  }

  const TIPS = {
    html: [
      "把 CSS、JS 都写进同一个 HTML 最省事",
      "课件跑在沙箱里，只加载本站素材",
      "压缩后需小于 2MB，超出请拆成课件包",
    ],
    game: [
      "游戏同样跑在沙箱里，键盘和触摸事件都可用",
      "请求外部素材时记得允许跨域",
      "压缩后需小于 2MB，音频建议换成小体积格式",
    ],
    pkg: [
      "根目录必须有 <code>index.html</code>",
      "用相对路径引用本包 CSS、JS、图片",
      "要嵌入别的资源包，写 <code>/embed/&lt;资源包 id&gt;/文件名</code>，并在下方声明引用",
      "整包需小于 24MB，最多 120 个文件",
    ],
    link: [
      "只支持 https 开头的地址",
      "点击后在新标签页打开",
      "站外页面的学习时长无法统计",
    ],
  };

  function updateNestCount() {
    const el = view.querySelector("#nest-count");
    if (!el) return;
    const n = state.nested.size;
    el.textContent = n ? `已选 ${n} / 12` : "未选择";
    el.classList.toggle("on", n > 0);
  }

  async function loadNestCandidates() {
    if (state.nestLoaded) return;
    state.nestLoaded = true;
    const box = view.querySelector("#nest-list");
    if (!box) return;
    box.innerHTML = `<div class="nest-tip">正在读取课件包…</div>`;
    let items = [];
    try {
      const data = await resources.list({ kind: "pkg", size: 60 });
      items = (data.items || []).filter((x) => x.kind === "pkg");
    } catch (err) {
      box.innerHTML = `<div class="nest-tip">读取失败：${escapeHtml(err.message || "请稍后重试")}</div>`;
      return;
    }
    if (!items.length) {
      box.innerHTML = `<div class="nest-tip">还没有别的课件包可以引用</div>`;
      return;
    }
    box.innerHTML = items
      .map((r) => {
        const locked = (r.nestedCount || 0) > 0;
        const meta = locked
          ? "已在别处被引用，不能再作为被引用方"
          : r.fileCount
            ? `${r.fileCount} 个文件`
            : "空包";
        return `<${locked ? "div" : "label"} class="nest-item${locked ? " is-locked" : ""}"${locked ? "" : ` data-nest="${r.id}"`}>
          ${locked ? `<span class="nest-lock">${icon("lock", 14)}</span>` : `<input type="checkbox" value="${r.id}" />`}
          <span class="nest-txt"><b>${escapeHtml(r.title)}</b><em>${meta} · <code class="nest-id">${r.id}</code></em></span>
        </${locked ? "div" : "label"}>`;
      })
      .join("");
    box.querySelectorAll("[data-nest]").forEach((el) => {
      const id = el.dataset.nest;
      const cb = el.querySelector("input");
      cb.checked = state.nested.has(id);
      el.classList.toggle("on", cb.checked);
      cb.addEventListener("change", () => {
        if (cb.checked) {
          if (state.nested.size >= 12) {
            cb.checked = false;
            toast("最多引用 12 个资源包", "error");
            return;
          }
          state.nested.add(id);
        } else {
          state.nested.delete(id);
        }
        el.classList.toggle("on", cb.checked);
        updateNestCount();
      });
    });
    updateNestCount();
  }

  let kindHandle = null;
  let modeHandle = null;
  let submitHandle = null;

  function setKind(kind) {
    state.kind = kind;
    const tips = view.querySelector("#upload-tips");
    if (tips) tips.innerHTML = (TIPS[kind] || TIPS.html).map((t) => `<li>${t}</li>`).join("");
    view.querySelectorAll("[data-kind]").forEach((b) => b.classList.toggle("active", b.dataset.kind === kind));
    kindHandle?.setValue(kind);
    submitHandle?.update({
      pendingLabel: kind === "pkg" && !editing ? "正在上传并解析" : "正在保存",
    });
    contentField.style.display = kind === "link" ? "none" : "";
    linkField.style.display = kind === "link" ? "" : "none";
    singlePane.style.display = kind === "pkg" ? "none" : "";
    pkgPane.style.display = kind === "pkg" && !editing ? "" : "none";
    const nestPick = view.querySelector("#nest-pick");
    if (nestPick) {
      nestPick.hidden = !(kind === "pkg" && !editing);
      if (!nestPick.hidden) loadNestCandidates();
    }
    if (editing && kind === "pkg") {
      pkgPane.style.display = "";
      pkgIdle.innerHTML = `<div class="pkg-locked">${icon("shield", 26)}
        <p><b>这是一个多文件课件包</b></p>
        <p class="hint">已包含 ${editing.files?.length || 0} 个文件，无法在此替换内容；如需更新请重新发布</p></div>`;
    }
    updatePreview();
  }

  function setMode(mode) {
    state.mode = mode;
    view.querySelectorAll("[data-mode]").forEach((x) => x.classList.toggle("active", x.dataset.mode === mode));
    modeHandle?.setValue(mode);
    $("#upload-pane").style.display = mode === "upload" ? "" : "none";
    $("#code-pane").style.display = mode === "code" ? "" : "none";
    updatePreview();
  }

  view.querySelectorAll("[data-kind]").forEach((b) => {
    if (editing) { b.disabled = true; return; } // 编辑时类型不可改，避免切到外链/课件包后保存出空内容
    b.addEventListener("click", () => setKind(b.dataset.kind));
  });
  setKind(state.kind);

  const kindHost = view.querySelector("[data-kind-host]");
  if (kindHost) {
    kindHandle = mountTabs(kindHost, {
      options: [
        { value: "html", label: "课件" },
        { value: "game", label: "小游戏" },
        { value: "pkg", label: "课件包" },
        { value: "link", label: "外链" },
      ],
      value: state.kind,
      size: "lg", // 与左侧学科下拉同一行，统一 48px
      ariaLabel: "资源类型",
      onChange: (v) => setKind(v),
    });
  }

  /* 学科下拉 → GlassSelect（整张表单只此一个拉伸玻璃列表，其余输入框仍保持原生，避免表单变噪音） */
  const catNative = view.querySelector("#f-cat");
  glassCategory = catNative?.value || editing?.category || CATS[0]?.[0] || "";
  const catHost = view.querySelector("[data-cat-host]");
  if (catHost) {
    mountSelect(catHost, {
      label: "学科",
      width: "full",
      value: glassCategory,
      options: CATS.map(([k, v]) => ({ value: k, label: v })),
      onChange: (v) => {
        glassCategory = v ?? "";
      },
    });
  }

  /* 可见范围 → GlassTabs（40px 行高，与右侧班级输入框齐平） */
  let visHandle = null;
  const setVisibility = (v) => {
    visibility = v === "class" ? "class" : "public";
    view.querySelectorAll("[data-vis]").forEach((b) => {
      const on = b.dataset.vis === visibility;
      b.classList.toggle("active", on);
      b.setAttribute("aria-checked", String(on));
    });
    visHandle?.setValue(visibility);
  };
  view.querySelectorAll("[data-vis]").forEach((b) =>
    b.addEventListener("click", () => setVisibility(b.dataset.vis))
  );
  const visHost = view.querySelector("[data-vis-host]");
  if (visHost) {
    visHandle = mountTabs(visHost, {
      options: [
        { value: "public", label: "全校可见" },
        { value: "class", label: "仅指定班级" },
      ],
      value: visibility,
      size: "md",
      ariaLabel: "可见范围",
      onChange: (v) => {
        visibility = v === "class" ? "class" : "public";
      },
    });
  }

  /* 下载权限 → Glass Checkbox */
  const dlNative = view.querySelector('input[name="allowDownload"]');
  dlNative?.addEventListener("change", () => {
    allowDownload = dlNative.checked;
  });
  const dlHost = view.querySelector("[data-download-host]");
  if (dlHost) {
    mountCheckbox(dlHost, {
      checked: allowDownload,
      label: "允许其他同学下载原文件",
      description: "关闭时只能在站内浏览，原文件不对他人开放",
      size: "md",
      color: "#1967d2",
      onChange: (next) => {
        allowDownload = next;
      },
    });
  }

  view.querySelectorAll("[data-mode]").forEach((b) =>
    b.addEventListener("click", () => setMode(b.dataset.mode))
  );
  const modeHost = view.querySelector("[data-mode-host]");
  if (modeHost) {
    modeHandle = mountTabs(modeHost, {
      options: [
        { value: "upload", label: "上传 HTML" },
        { value: "code", label: "粘贴代码" },
      ],
      value: state.mode,
      size: "md",
      ariaLabel: "录入方式",
      onChange: (v) => setMode(v),
    });
  }

  view.querySelectorAll("[data-cover]").forEach((b) =>
    b.addEventListener("click", () => {
      state.cover = b.dataset.cover;
      view.querySelectorAll("[data-cover]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    })
  );

  /* ---------- 单文件 HTML ---------- */
  function readFile(file) {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) return toast("文件超过 4MB，请精简后重试", "error");
    const reader = new FileReader();
    reader.onload = () => {
      fileInput.value = ""; // 允许再次选择同一个文件
      state.html = String(reader.result || "");
      state.fileName = file.name + " · " + (file.size / 1024).toFixed(1) + " KB";
      $("#file-name").textContent = "已选择：" + state.fileName;
      updatePreview();
      toast("文件已读入，可以预览了", "success");
    };
    reader.readAsText(file);
  }

  dropZone.addEventListener("click", () => fileInput.click());
  dropZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener("change", (e) => readFile(e.target.files[0]));
  ["dragover", "dragenter"].forEach((ev) =>
    dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropZone.classList.add("drag");
    })
  );
  ["dragleave", "drop"].forEach((ev) =>
    dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropZone.classList.remove("drag");
    })
  );
  dropZone.addEventListener("drop", (e) => readFile(e.dataTransfer.files[0]));
  codeInput.addEventListener("input", () => {
    clearTimeout(codeInput._t);
    codeInput._t = setTimeout(updatePreview, 500);
  });

  /* ---------- 多文件课件包 ---------- */
  const MAX_ZIP = 24 * 1024 * 1024;

  function showMsg(text, type = "error") {
    pkgMsg.hidden = false;
    pkgMsg.className = "pkg-msg " + type;
    pkgMsg.innerHTML = `${icon(type === "error" ? "close" : "check", 15)}<span>${escapeHtml(text)}</span>`;
  }

  function renderReady() {
    const files = state.zipFiles || [];
    const total = files.reduce((s, f) => s + f.size, 0);
    state.zipEntry = pickEntry(files);
    const rows = files
      .map((f, i) => {
        const isEntry = f.path === state.zipEntry;
        const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/") + 1) : "";
        const base = f.path.slice(dir.length);
        return `<div class="pkg-row ${isEntry ? "entry" : ""}" style="--i:${Math.min(i, 24)}">
          <span class="pi">${icon(FILE_ICON[fileKind(f.path)] || "file", 15)}</span>
          <span class="pn"><span class="dir">${escapeHtml(dir)}</span>${escapeHtml(base)}</span>
          ${isEntry ? '<span class="tag brand" style="height:19px">入口</span>' : ""}
          <span class="sz">${formatSize(f.size)}</span>
        </div>`;
      })
      .join("");

    pkgReady.hidden = false;
    pkgReady.innerHTML = `
      <div class="pkg-head">
        <div class="pkg-file">
          <span class="pkg-file-ico">${icon("folder", 18)}</span>
          <div style="min-width:0">
            <div class="pkg-name">${escapeHtml(state.zipFile.name)}</div>
            <div class="pkg-sub"><span>${files.length} 个文件</span><span class="muted">解压后 ${formatSize(total)}</span></div>
          </div>
        </div>
        <button type="button" class="btn text sm" id="pkg-reset">${icon("refresh", 15)} 换一个</button>
      </div>
      <div class="pkg-tree">${rows}</div>
      ${
        state.zipEntry
          ? `<div class="pkg-entry-note">${icon("check", 14)} 入口页面：<code>${escapeHtml(state.zipEntry)}</code>，发布后不列入内容清单</div>`
          : `<div class="pkg-entry-note">${icon("check", 14)} 没有入口页面，发布会自动生成一份入口（不占内容清单）</div>`
      }`;
    pkgIdle.hidden = true;
    pkgLoading.hidden = true;
    pkgDrop.classList.add("ready");
    $("#pkg-reset")?.addEventListener("click", (e) => {
      e.stopPropagation();
      resetPkg();
    });
    if (!state.zipEntry) showMsg("没有入口页面，发布会自动生成入口，内容照常打开", "ok");
    else if (files.length > 60) showMsg("文件较多，首次加载可能需要几秒", "ok");
    else pkgMsg.hidden = true;
  }

  function resetPkg() {
    state.zipFile = null;
    state.zipFiles = null;
    state.zipEntry = null;
    pkgReady.hidden = true;
    pkgReady.innerHTML = "";
    pkgLoading.hidden = true;
    pkgDrop.classList.remove("ready");
    pkgIdle.hidden = false;
    pkgMsg.hidden = true;
    pkgInput.value = "";
  }

  async function readZip(file) {
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) return showMsg("请选择 .zip 格式的压缩包");
    if (file.size > MAX_ZIP) return showMsg(`压缩包超过 ${MAX_ZIP / 1048576}MB，请精简后再试`);
    state.zipFile = file;
    pkgIdle.hidden = true;
    pkgReady.hidden = true;
    pkgLoading.hidden = false;
    pkgMsg.hidden = true;
    try {
      const files = await unzip(await file.arrayBuffer(), { maxFiles: 120, maxTotal: 20 * 1024 * 1024, maxFile: 4 * 1024 * 1024 });
      state.zipFiles = files;
      renderReady();
    } catch (err) {
      resetPkg();
      showMsg(err.message || "压缩包解析失败");
    } finally {
      pkgLoading.hidden = true;
    }
  }

  pkgDrop.addEventListener("click", (e) => {
    if (e.target.closest("#pkg-reset")) return;
    pkgInput.click();
  });
  pkgDrop.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pkgInput.click();
    }
  });
  pkgInput.addEventListener("change", (e) => readZip(e.target.files[0]));
  ["dragover", "dragenter"].forEach((ev) =>
    pkgDrop.addEventListener(ev, (e) => {
      e.preventDefault();
      pkgDrop.classList.add("drag");
    })
  );
  ["dragleave", "drop"].forEach((ev) =>
    pkgDrop.addEventListener(ev, (e) => {
      e.preventDefault();
      pkgDrop.classList.remove("drag");
    })
  );
  pkgDrop.addEventListener("drop", (e) => readZip(e.dataTransfer.files[0]));

  /* ---------- 预览 / 提交 ---------- */
  function openPreview() {
    if (state.kind === "pkg") {
      if (!state.zipFile) return toast("先选择一个 zip 课件包", "error");
      return toast("课件包在发布后即可在线预览", "info");
    }
    if (!currentHtml()) return toast("还没有内容可以预览", "error");
    const win = window.open("about:blank", "_blank");
    if (!win) return toast("浏览器拦截了新窗口，请允许弹出窗口后再预览", "error");
    win.document.write(currentHtml());
    win.document.close();
  }

  view.querySelector("#preview-btn").addEventListener("click", openPreview);
  const previewHost = view.querySelector("[data-preview-host]");
  if (previewHost) {
    mountButton(previewHost, {
      label: "预览",
      icon: icon("eye", 18),
      iconPosition: "start",
      material: "clear",
      size: "lg",
      onClick: openPreview,
    });
  }

  /** 校验并提交；返回 { hash }，校验不通过时抛出带说明的错误 */
  async function submitWork() {
    const data = new FormData(form);
    const catEl = form.querySelector("#f-cat");
    const payload = {
      title: data.get("title"),
      summary: data.get("summary"),
      category: catEl ? data.get("category") : glassCategory,
      tags: data.get("tags"),
      cover: state.cover,
      visibility,
      className: data.get("className"),
      allowDownload: allowDownload ? "1" : "0",
      kind: state.kind,
      linkUrl: data.get("linkUrl") || "",
      nested: state.kind === "pkg" ? [...state.nested].join(",") : "",
    };
    if (state.kind === "pkg" && !editing) {
      if (!state.zipFile) throw new Error("请上传一个 zip 课件包");
    }
    if (state.kind !== "link" && state.kind !== "pkg") {
      const html = currentHtml();
      if (!html || !html.trim()) throw new Error("请上传 HTML 文件或粘贴代码");
      payload.html = html;
    }
    if (editing) {
      delete payload.html;
      delete payload.linkUrl;
      await resources.update(editing.id, payload);
      toast("修改已保存", "success");
      return { hash: "#/r/" + editing.id };
    }
    if (state.kind === "pkg") {
      const fd = new FormData();
      Object.entries(payload).forEach(([k, v]) => v != null && fd.append(k, v));
      fd.append("file", state.zipFile, state.zipFile.name);
      const res = await resources.createPackage(fd);
      toast(`发布成功，已保存 ${res.files} 个文件`, "success");
      return { hash: "#/r/" + res.id };
    }
    const res = await resources.create(payload);
    toast("发布成功！", "success");
    return { hash: "#/r/" + res.id };
  }

  // 玻璃发布按钮：保存 → 已发布 → 色带扫过整页 → 落到新资源页
  let createdHash = "";
  const submitHost = view.querySelector("[data-submit-host]");
  if (submitHost) {
    const go = (hash) => (ctx.navigateWait ? ctx.navigateWait(hash) : (location.hash = hash));
    submitHandle = mountActionButton(submitHost, {
      label: editing ? "保存修改" : "发布资源",
      pendingLabel: state.kind === "pkg" && !editing ? "正在上传并解析" : "正在保存",
      successLabel: editing ? "已保存" : "已发布",
      material: "tinted",
      size: "lg",
      className: BRAND_TINT + " pub-submit-btn",
      sweep: { change: () => (createdHash ? go(createdHash) : undefined) },
      onAction: async () => {
        const res = await submitWork();
        createdHash = res.hash;
        return res;
      },
      onActionError: (err) => toast((err && err.message) || "发布失败，请稍后再试", "error"),
    });
  }

  let submitting = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    // 玻璃按钮接管时：在输入框里按回车也走同一套提交逻辑
    if (submitHost && submitHost.classList.contains("glass-on")) {
      if (submitting) return;
      submitting = true;
      try {
        const res = await submitWork();
        location.hash = res.hash;
      } catch (err) {
        toast((err && err.message) || "发布失败", "error");
      } finally {
        submitting = false;
      }
      return;
    }
    const btn = $("#submit-btn");
    const restore = () => {
      if (!btn) return;
      btn.disabled = false;
      btn.textContent = editing ? "保存修改" : "发布资源";
    };
    if (btn) {
      btn.disabled = true;
      btn.textContent = state.kind === "pkg" && !editing ? "正在上传并解析…" : "正在保存…";
    }
    try {
      const res = await submitWork();
      location.hash = res.hash;
    } catch (err) {
      toast(err.message, "error");
      restore();
    }
  });
}
