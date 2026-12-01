import { resources } from "../api.js";
import { escapeHtml, icon, toast, CATEGORY_LABELS, COVER_LIST, coverClass } from "../ui.js";

const CATS = Object.entries(CATEGORY_LABELS);

export async function renderPublish(view, ctx, editId) {
  if (ctx.user.role === "student") {
    view.innerHTML = `<div class="empty" style="padding-top:14vh"><div class="ico">🔒</div>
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

  const state = {
    kind: editing?.kind || "html",
    cover: editing?.cover || "blue",
    html: null,
    fileName: "",
    mode: "upload",
  };

  view.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">${editing ? "编辑资源" : "发布教学资源"}</h1>
        <p class="page-sub">上传一个 HTML 文件，学生点开就能在浏览器里直接使用</p>
      </div>
      <span class="spacer"></span>
      <a class="btn ghost" href="#/library">${icon("back", 17)} 返回资源库</a>
    </div>

    <div class="split" style="grid-template-columns:minmax(0,1.35fr) minmax(280px,.9fr)">
      <form class="card" id="pub-form" style="padding:24px">
        <div class="field">
          <label>资源标题 *</label>
          <input class="input" name="title" maxlength="60" placeholder="例如：函数图像实验室" required
            value="${escapeHtml(editing?.title || "")}" />
        </div>
        <div class="field">
          <label>一句话简介</label>
          <textarea class="textarea" name="summary" maxlength="200" style="min-height:72px"
            placeholder="告诉学生这个资源能做什么">${escapeHtml(editing?.summary || "")}</textarea>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
          <div class="field">
            <label>学科</label>
            <select class="select" name="category" style="width:100%;height:44px;border-radius:14px">
              ${CATS.map(([k, v]) => `<option value="${k}" ${editing?.category === k ? "selected" : ""}>${v}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>资源类型</label>
            <div class="segmented" id="kind-seg" style="width:100%">
              <button type="button" data-kind="html" class="${state.kind === "html" ? "active" : ""}">互动课件</button>
              <button type="button" data-kind="game" class="${state.kind === "game" ? "active" : ""}">小游戏</button>
              <button type="button" data-kind="link" class="${state.kind === "link" ? "active" : ""}">外链</button>
            </div>
          </div>
        </div>

        <div class="field">
          <label>标签（用逗号分隔）</label>
          <input class="input" name="tags" placeholder="例如：二次函数, 图像变换"
            value="${escapeHtml((editing?.tags || []).join(", "))}" />
        </div>

        <div class="field">
          <label>可见范围</label>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <label style="display:flex;gap:8px;align-items:center;font-size:13px;color:var(--ink-2);cursor:pointer">
              <input type="radio" name="visibility" value="public" ${editing?.visibility !== "class" ? "checked" : ""} style="accent-color:var(--brand)" /> 全校可见
            </label>
            <label style="display:flex;gap:8px;align-items:center;font-size:13px;color:var(--ink-2);cursor:pointer">
              <input type="radio" name="visibility" value="class" ${editing?.visibility === "class" ? "checked" : ""} style="accent-color:var(--brand)" /> 仅指定班级
            </label>
            <input class="input" name="className" placeholder="班级，例如 初二(3)班" style="max-width:200px;height:36px"
              value="${escapeHtml(editing?.className || ctx.user.className || "")}" />
          </div>
        </div>

        <div class="field" id="content-field">
          <label>资源内容 *</label>
          <div class="segmented" id="mode-seg" style="margin-bottom:12px">
            <button type="button" data-mode="upload" class="active">上传 HTML</button>
            <button type="button" data-mode="code">粘贴代码</button>
          </div>

          <div id="upload-pane">
            <div class="upload-zone" id="drop-zone">
              <div class="big">📄</div>
              <p><b>点击选择</b> 或把 HTML 文件拖到这里</p>
              <p style="font-size:11.5px">支持 .html / .htm，单个文件不超过 4MB</p>
              <p id="file-name" style="color:var(--brand);font-size:12.5px;margin-top:8px">${state.fileName}</p>
            </div>
            <input type="file" id="file-input" accept=".html,.htm,text/html" hidden />
          </div>

          <div id="code-pane" style="display:none">
            <textarea class="textarea" id="code-input" spellcheck="false" style="min-height:220px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12.5px"
              placeholder="<!doctype html>&#10;<html>..."></textarea>
          </div>

          <div class="field" id="link-field" style="display:none;margin-top:12px">
            <label>链接地址 *</label>
            <input class="input" name="linkUrl" placeholder="https://" value="${escapeHtml(editing?.linkUrl || "")}" />
          </div>
        </div>

        <div style="display:flex;gap:10px;margin-top:8px">
          <button class="btn lg" type="submit" id="submit-btn">${editing ? "保存修改" : "发布资源"}</button>
          <button class="btn ghost lg" type="button" id="preview-btn">${icon("eye", 18)} 预览</button>
        </div>
      </form>

      <div style="display:flex;flex-direction:column;gap:18px">
        <div class="card">
          <h3 class="section-title" style="font-size:14px;margin-bottom:12px">封面配色</h3>
          <div style="display:flex;gap:10px;flex-wrap:wrap" id="cover-picker">
            ${COVER_LIST.map(
              (c) => `<button type="button" class="cover-dot ${coverClass(c)}" data-cover="${c}"
                style="width:40px;height:40px;border-radius:12px;border:2px solid ${state.cover === c ? "var(--ink)" : "transparent"};cursor:pointer"></button>`
            ).join("")}
          </div>
        </div>

        <div class="card">
          <h3 class="section-title" style="font-size:14px;margin-bottom:10px">内容预览</h3>
          <div style="border-radius:16px;overflow:hidden;border:1px solid var(--line);background:#0f1420">
            <iframe id="preview" class="preview-frame" sandbox="allow-scripts"></iframe>
          </div>
          <p class="hint">预览使用沙箱渲染，与真实播放效果一致</p>
        </div>

        <div class="card" style="background:var(--surface-2)">
          <h3 class="section-title" style="font-size:14px;margin-bottom:8px">💡 上传小贴士</h3>
          <ul style="margin:0;padding-left:18px;font-size:12.5px;color:var(--ink-2);line-height:1.9">
            <li>建议把 CSS、JS 都写在一个 HTML 文件里</li>
            <li>不要引用需要登录的外部接口</li>
            <li>沙箱环境无法使用 Cookie / localStorage</li>
            <li>单个文件压缩后需小于 2MB</li>
          </ul>
        </div>
      </div>
    </div>`;

  const form = view.querySelector("#pub-form");
  const dropZone = view.querySelector("#drop-zone");
  const fileInput = view.querySelector("#file-input");
  const codeInput = view.querySelector("#code-input");
  const preview = view.querySelector("#preview");
  const linkField = view.querySelector("#link-field");
  const contentField = view.querySelector("#content-field");

  function currentHtml() {
    return state.mode === "upload" ? state.html : codeInput.value;
  }

  function updatePreview() {
    const html = currentHtml();
    if (html) preview.srcdoc = html;
  }

  function setKind(kind) {
    state.kind = kind;
    view.querySelectorAll("[data-kind]").forEach((b) => b.classList.toggle("active", b.dataset.kind === kind));
    contentField.style.display = kind === "link" ? "none" : "";
    linkField.style.display = kind === "link" ? "" : "none";
  }

  view.querySelectorAll("[data-kind]").forEach((b) => b.addEventListener("click", () => setKind(b.dataset.kind)));
  setKind(state.kind);

  view.querySelectorAll("[data-mode]").forEach((b) =>
    b.addEventListener("click", () => {
      state.mode = b.dataset.mode;
      view.querySelectorAll("[data-mode]").forEach((x) => x.classList.toggle("active", x === b));
      view.querySelector("#upload-pane").style.display = state.mode === "upload" ? "" : "none";
      view.querySelector("#code-pane").style.display = state.mode === "code" ? "" : "none";
      updatePreview();
    })
  );

  view.querySelectorAll("[data-cover]").forEach((b) =>
    b.addEventListener("click", () => {
      state.cover = b.dataset.cover;
      view.querySelectorAll("[data-cover]").forEach((x) => (x.style.borderColor = x === b ? "var(--ink)" : "transparent"));
    })
  );

  function readFile(file) {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) return toast("文件超过 4MB，请精简后重试", "error");
    const reader = new FileReader();
    reader.onload = () => {
      state.html = String(reader.result || "");
      state.fileName = file.name + " · " + (file.size / 1024).toFixed(1) + " KB";
      view.querySelector("#file-name").textContent = "✅ 已选择：" + state.fileName;
      updatePreview();
      toast("文件已读入，可以预览了", "success");
    };
    reader.readAsText(file);
  }

  dropZone.addEventListener("click", () => fileInput.click());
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

  view.querySelector("#preview-btn").addEventListener("click", () => {
    if (!currentHtml()) return toast("还没有内容可以预览", "error");
    const win = window.open("about:blank", "_blank");
    win.document.write(currentHtml());
    win.document.close();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const payload = {
      title: data.get("title"),
      summary: data.get("summary"),
      category: data.get("category"),
      tags: data.get("tags"),
      cover: state.cover,
      visibility: data.get("visibility"),
      className: data.get("className"),
      kind: state.kind,
      linkUrl: data.get("linkUrl") || "",
    };
    if (state.kind !== "link") {
      const html = currentHtml();
      if (!html || !html.trim()) return toast("请上传 HTML 文件或粘贴代码", "error");
      payload.html = html;
    }

    const btn = view.querySelector("#submit-btn");
    btn.disabled = true;
    btn.textContent = "正在保存…";
    try {
      if (editing) {
        delete payload.html;
        await resources.update(editing.id, payload);
        toast("修改已保存", "success");
        location.hash = "#/r/" + editing.id;
      } else {
        const res = await resources.create(payload);
        toast("发布成功！", "success");
        location.hash = "#/r/" + res.id;
      }
    } catch (err) {
      toast(err.message, "error");
      btn.disabled = false;
      btn.textContent = editing ? "保存修改" : "发布资源";
    }
  });
}
