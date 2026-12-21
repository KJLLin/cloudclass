import { resources } from "../api.js";
import { prepareResource, resourceEntryUrl, buildLocalDocument, clearResourceCache, localMediaAssets } from "../resource-cache.js";
import { escapeHtml, icon, toast, timeAgo, confirmDialog, avatarHtml, emptyState, CATEGORY_LABELS, KIND_LABELS, coverClass, KIND_ICONS, prefersReducedMotion } from "../ui.js";

import { mountButton } from "../glass.js";
const BRAND_TINT = "bg-[#1967d2] text-white dark:bg-[#2b7de9]";
const MEDIA_EXT = new Set(["mp4", "webm", "ogv", "ogg", "mp3", "m4a", "wav", "aac", "flac"]);
const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg"]);
const DOC_EXT = new Set(["pdf"]);

const FILE_TYPES = {
  html: ["HTML", "t-html"],
  css: ["CSS", "t-css"],
  js: ["JS", "t-js"],
  mjs: ["JS", "t-js"],
  json: ["JSON", "t-json"],
  png: ["IMG", "t-img"],
  jpg: ["IMG", "t-img"],
  jpeg: ["IMG", "t-img"],
  gif: ["IMG", "t-img"],
  svg: ["SVG", "t-img"],
  webp: ["IMG", "t-img"],
  pdf: ["PDF", "t-doc"],
  md: ["MD", "t-txt"],
  txt: ["TXT", "t-txt"],
  woff2: ["FONT", "t-font"],
  woff: ["FONT", "t-font"],
  mp3: ["AUDIO", "t-media"],
  wav: ["AUDIO", "t-media"],
  mp4: ["VIDEO", "t-media"],
};

function extOf(path) {
  const m = /\.([a-z0-9]+)$/i.exec(path || "");
  return m ? m[1].toLowerCase() : "";
}
function encodePath(path) {
  return (path || "").split("/").map(encodeURIComponent).join("/");
}

function fileTypeLabel(path) {
  return (FILE_TYPES[extOf(path)] || ["FILE"])[0];
}
function fileTypeClass(path) {
  return (FILE_TYPES[extOf(path)] || ["", "t-txt"])[1];
}

function fmtSize(n) {
  if (!n) return "—";
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
  return (n / 1048576).toFixed(1) + " MB";
}

function plIcoClass(path) {
  const ext = extOf(path);
  if (ext === "html" || ext === "htm") return "is-html";
  if (DOC_EXT.has(ext)) return "is-doc";
  if (MEDIA_EXT.has(ext)) return "is-video";
  if (IMAGE_EXT.has(ext)) return "is-img";
  return "is-txt";
}

/** 课件包先摆出内容清单：点哪张卡片就打开哪一个，不用先猜入口 */
function packageLauncherHtml(r) {
  const files = (r.files || []).slice();
  const total = files.reduce((sum, f) => sum + (Number(f.size) || 0), 0);
  return `<div class="pkg-launch" id="pkg-launch">
    <div class="pl-head">
      <div class="pl-head-main">
        <div class="pl-kicker">课件包 · ${files.length} 个内容</div>
        <div class="pl-title">想先打开哪一个？</div>
        <div class="pl-sub">共 ${fmtSize(total)}，点一张卡片就开始；看一半也能随时换。</div>
      </div>
      <div class="pl-cache">
        <span class="pl-cache-note" data-pl-note>准备保存…</span>
        <button type="button" class="pl-cache-btn" data-pl-cache>${icon("download", 14)} 本地缓存</button>
      </div>
    </div>
    <div class="pl-bar" data-pl-track hidden><i data-pl-bar></i></div>
    <div class="pl-stat" data-pl-stat hidden><span data-pl-size></span><span data-pl-speed></span></div>
    <div class="pl-grid">
      ${files
        .map(
          (f, i) => `<button type="button" class="pl-card" data-open-file="${escapeHtml(f.path)}" style="--i:${i}" aria-label="打开 ${escapeHtml(f.path)}">
        <span class="pl-ico ${plIcoClass(f.path)}">${fileTypeLabel(f.path)}</span>
        <span class="pl-name">${escapeHtml(f.path)}</span>
        <span class="pl-meta"><span>${fmtSize(f.size)}</span><span class="pl-state" data-pl-state="${escapeHtml(f.path)}"><i class="pl-dot"></i><em data-pl-text>在线</em></span></span>
      </button>`
        )
        .join("")}
    </div>
    <div class="pl-foot"><span>提示：点开任意内容会先把整套存到本机再播放，准备好后自动打开；也可以先点「本地缓存」提前存好。</span></div>
  </div>`;
}

function cacheFallbackText(reason) {
  if (reason === "unsupported") return "当前浏览器不支持本地缓存，正在在线播放";
  if (reason === "service-worker") return "本地缓存服务未就绪，正在在线播放";
  if (reason === "no-entry") return "资源入口缺失，正在在线播放";
  if (reason === "empty") return "资源没有可缓存的文件，正在在线播放";
  if (reason === "aborted") return "已跳过缓存，正在在线播放";
  return "本地空间不足或文件不可用，已改为在线播放";
}

async function startResourceFrame(frameEl, wrap, resource, { ownerId, canCache, armFallback, pill, onPlay }) {
  const label = wrap.querySelector("[data-cache-label]");
  const track = wrap.querySelector(".cache-track");
  const bar = wrap.querySelector("[data-cache-bar]");
  const count = wrap.querySelector("[data-cache-count]");
  const skip = wrap.querySelector("[data-cache-skip]");
  const controller = new AbortController();
  let started = false;
  let skipped = false;

  const play = (mode, localHtml = "") => {
    if (started) return;
    started = true;
    window.removeEventListener("hashchange", abortOnLeave);
    if (pill) {
      pill.hidden = false;
      pill.textContent = mode === "cache" ? "本地缓存" : "在线播放";
      pill.classList.toggle("on", mode === "cache");
    }
    if (skip) skip.remove();
    if (bar) bar.style.width = "100%";
    if (localHtml) {
      frameEl.removeAttribute("src");
      frameEl.srcdoc = localHtml;
    } else {
      frameEl.removeAttribute("srcdoc");
      frameEl.src = frameEl.dataset.src;
    }
    onPlay?.(mode, localHtml || "");
    armFallback?.();
  };

  const abortOnLeave = () => controller.abort();
  window.addEventListener("hashchange", abortOnLeave, { once: true });

  if (!canCache) {
    if (label) label.textContent = `正在加载${KIND_LABELS[resource.kind] || "资源"}…`;
    if (track) track.hidden = true;
    if (count) count.hidden = true;
    if (skip) skip.hidden = true;
    play("online");
    return;
  }

  const onSkip = () => {
    skipped = true;
    controller.abort();
    if (label) label.textContent = "已跳过缓存，正在在线播放";
    play("online");
  };
  skip?.addEventListener("click", onSkip);

  try {
    const result = await prepareResource(resource, {
      ownerId,
      signal: controller.signal,
      onProgress: ({ doneFiles, totalFiles, doneBytes, totalBytes }) => {
        if (skipped) return;
        if (label) label.textContent = `正在缓存 ${doneFiles} / ${totalFiles}`;
        if (bar) {
          const pct = totalBytes ? (doneBytes / totalBytes) * 100 : (doneFiles / totalFiles) * 100;
          bar.style.width = `${Math.max(3, Math.round(pct))}%`;
        }
        if (count) {
          count.textContent = totalBytes
            ? `${fmtSize(doneBytes)} / ${fmtSize(totalBytes)}`
            : `${totalFiles} 个文件`;
        }
      },
    });
    if (result.mode === "cached" || result.mode === "fresh") {
      if (count) count.textContent = `${result.fileCount || 0} 个文件${result.bytes ? ` · ${fmtSize(result.bytes)}` : ""}`;
      if (controller.signal.aborted) return;
      if (label) label.textContent = "正在整理本地课件…";
      let localHtml = null;
      try {
        localHtml = await buildLocalDocument(resource);
      } catch {
        localHtml = null;
      }
      if (localHtml) {
        if (label) label.textContent = "已从本地缓存打开";
        play("cache", localHtml);
      } else {
        if (label) label.textContent = "已下载，但这份课件需要在线加载";
        play("online");
      }
    } else {
      if (!skipped && label) label.textContent = cacheFallbackText(result.reason);
      play("online");
    }
  } catch (err) {
    if (!skipped && label) {
      label.textContent = err?.name === "AbortError" ? "已跳过缓存，正在在线播放" : "本地缓存失败，正在在线播放";
    }
    play("online");
  }
}

export async function renderResource(view, ctx, id) {
  view.innerHTML = `<div class="skeleton" style="height:420px;border-radius:28px"></div>`;

  let data;
  try {
    data = await resources.get(id);
  } catch (err) {
    view.innerHTML = `<div class="empty" style="padding-top:12vh"><div class="ico">${icon("lock", 40)}</div>
      <p>${escapeHtml(err.message)}</p><p><a class="btn tonal" href="#/library">返回资源库</a></p></div>`;
    return;
  }

  const r = data.resource;
  if (ctx.guest) return renderGuestResource(view, ctx, r);
  const canEdit = ctx.user.role === "admin" || r.authorId === ctx.user.id;
  const canDownload = Boolean(r.canDownload);
  // 评论与同类资源互不依赖，并行请求少等一个来回
  const [commentsData, related] = await Promise.all([
    resources.comments(id).catch(() => ({ items: [] })),
    resources.list({ category: r.category, size: 4, sort: "popular" }).catch(() => ({ items: [] })),
  ]);

  const entryUrl = resourceEntryUrl(r);
  const frameInner = (src, canCache = true, { hidden = false } = {}) =>
    `<div class="frame-wrap"${hidden ? " hidden" : ""}>
       <div class="frame-skeleton" data-cache-panel>
         <div class="fs-ring"></div>
         <span data-cache-label aria-live="polite">${canCache ? "正在检查本地缓存…" : "正在加载…"}</span>
         ${canCache ? `<div class="cache-track"><i data-cache-bar></i></div>
         <span class="cache-count" data-cache-count></span>
         ${r.nested?.length ? "" : `<button type="button" class="cache-skip" data-cache-skip>直接在线播放</button>`}` : ""}
       </div>
       <iframe data-src="${escapeHtml(src)}" title="${escapeHtml(r.title)}"
         sandbox="allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock allow-downloads"
         allow="fullscreen" allowfullscreen loading="lazy" referrerpolicy="no-referrer"></iframe>
     </div>`;

  const pkgFiles = r.files || [];
  // 有独立入口（上传时自动生成或用户 index）时，整包都走选择界面
  const pkgMulti =
    r.kind === "pkg" &&
    pkgFiles.length > 0 &&
    !(pkgFiles.length === 1 && pkgFiles[0].path === r.entry);
  const player =
    r.kind === "link"
      ? `<div style="padding:56px 24px;text-align:center">
           <div class="link-empty-ico">${icon("link", 40)}</div>
           <h3 style="margin:0 0 6px">这是一个外部学习链接</h3>
           <p style="color:var(--ink-3);font-size:13px;margin:0 0 18px">${escapeHtml(r.linkUrl)}</p>
           <a class="btn" href="${escapeHtml(r.linkUrl)}" target="_blank" rel="noopener">在新窗口打开 ${icon("link", 16)}</a>
         </div>`
      : pkgMulti
        ? frameInner("", true, { hidden: true })
        : frameInner(entryUrl || (r.kind === "pkg" ? `/pkg/${r.id}/` : `/files/${r.id}`), Boolean(entryUrl));

  // 选择界面直接摆在资源页上，不套播放器窗口
  const launcher = pkgMulti ? packageLauncherHtml(r) : "";

  view.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px">
      <span class="glass-btn-host" data-back-host><button class="icon-btn" data-back aria-label="返回">${icon("back", 20)}</button></span>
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
            ${r.kind === "pkg" ? `<span class="tag green">${icon("folder", 12)} ${r.files?.length || 0} 个文件</span>` : ""}
            ${(r.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}
            ${r.visibility === "class" ? `<span class="tag amber">仅 ${escapeHtml(r.className || "本班")} 可见</span>` : ""}
            <span style="font-size:12px;color:var(--ink-3);margin-left:4px">由 ${escapeHtml(r.author)} 发布于 ${timeAgo(r.createdAt)}</span>
          </div>
        </div>

        ${launcher}

        <div class="player"${pkgMulti ? " hidden" : ""}>
          <div class="player-bar">
            <span class="dot-red"></span>
            <span class="player-title">${escapeHtml(r.title)}</span>
            <span class="spacer"></span>
            <span class="pill kind-pill">${KIND_LABELS[r.kind] || "资源"}</span>
            ${pkgMulti ? `<button class="pill" id="switch-file" style="border:0;cursor:pointer" hidden>切换内容</button>` : ""}
            ${pkgMulti ? `<span class="pill cache-bg" id="cache-bg" hidden></span>` : ""}
            ${r.kind !== "link" ? `<span class="pill cache-pill" id="cache-pill" hidden></span>` : ""}
            ${r.kind !== "link" ? `<button class="pill" id="fullscreen" style="border:0;cursor:pointer">全屏</button>` : ""}
          </div>
          ${player}
          ${r.kind !== "link" ? `<div class="file-view" id="file-view" hidden></div>` : ""}
        </div>

        <div class="card" style="margin-top:16px;padding:14px 18px">
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            <span class="glass-btn-host" data-like-host><button class="btn ${r.liked ? "tonal" : "outline"}" id="like-btn">
              ${icon("heart", 17)} <span id="like-count">${r.likes}</span> 人觉得有用
            </button></span>
            ${ctx.user.role !== "student" ? `<button class="btn outline" id="assign-btn">${icon("tasks", 17)} 作为任务发布</button>` : ""}
            ${canEdit ? `<button class="btn ghost" id="edit-btn">${icon("edit", 17)} 编辑</button>
            <button class="btn ghost" id="del-btn" style="color:var(--danger-ink)">${icon("trash", 17)} 删除</button>` : ""}
            <div class="act-group">
              ${canDownload && r.kind !== "link" ? `<button class="btn ghost" id="download-btn">${icon("download", 17)} 下载</button>` : ""}
              <button class="btn ghost" id="copy-link">${icon("link", 17)} 复制链接</button>
              <a class="btn ghost" href="${r.kind === "pkg" ? `/pkg/${r.id}/` : `/files/${r.id}`}" target="_blank" rel="noopener">${icon("play", 17)} 新窗口</a>
            </div>
          </div>
        </div>

        <div class="card" style="margin-top:20px">
          <div class="section-head" style="margin-bottom:8px">
            <h2 class="section-title" style="font-size:15px">${icon("message", 18)} 讨论 <span id="comment-count">(${commentsData.items.length})</span></h2>
          </div>
          <div id="comments">${renderComments(commentsData.items, ctx)}</div>
          <div class="comment-box">
            ${avatarHtml(ctx.user.displayName, { size: 34, avatar: ctx.user.avatar })}
            <textarea class="textarea" id="comment-input" rows="1" maxlength="500"
              placeholder="说点什么…"></textarea>
            <button class="btn" id="comment-btn">发送</button>
          </div>
          <p class="comment-hint">Enter 发送，Shift + Enter 换行</p>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:20px">
        <div class="card">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
            ${avatarHtml(r.author, { size: 44, avatar: r.authorAvatar })}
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
            ${r.kind === "pkg" ? `<div class="meta-row"><span class="k">文件数量</span><span class="v">${r.files?.length || 0}</span></div>` : ""}
            ${r.size ? `<div class="meta-row"><span class="k">${r.kind === "pkg" ? "解压后大小" : "文件大小"}</span><span class="v">${fmtSize(r.size)}</span></div>` : ""}
          </div>
        </div>

        ${
          r.kind === "pkg" && r.files?.length
            ? `<div class="card">
                <h2 class="section-title" style="font-size:15px;margin-bottom:10px">${icon("folder", 17)} 包含文件</h2>
                <div class="pkg-tree compact">
                  ${r.files
                    .slice(0, 40)
                    .map(
                      (f) => `<button type="button" class="pkg-row" data-open="${escapeHtml(f.path)}" title="在预览区打开 ${escapeHtml(f.path)}">
                        <span class="ftype ${fileTypeClass(f.path)}">${fileTypeLabel(f.path)}</span>
                        <span class="pn">${escapeHtml(f.path)}</span>
                        <span class="sz">${fmtSize(f.size)}</span>
                        ${canDownload ? `<span class="dl-ico" data-dl="${escapeHtml(f.path)}" title="下载这个文件">${icon("download", 13)}</span>` : ""}
                      </button>`
                    )
                    .join("")}
                  ${r.files.length > 40 ? `<div class="pkg-row"><span class="pn" style="color:var(--ink-3)">还有 ${r.files.length - 40} 个文件…</span></div>` : ""}
                </div>
              </div>`
            : ""
        }

        ${
          r.kind === "pkg" && (r.nested?.length || r.nestedIn?.length)
            ? `<div class="card nest-card">
                <h2 class="section-title" style="font-size:15px;margin-bottom:10px">${icon("package", 17)} ${
                  r.nested?.length ? "引用的资源包" : "被这些资源包引用"
                }</h2>
                <div class="nest-rows">
                  ${(r.nested?.length ? r.nested : r.nestedIn)
                    .map(
                      (n) => `<a class="nest-row" href="#/r/${n.id}">
                        <span class="nest-row-ico">${icon("package", 15)}</span>
                        <span class="nest-row-txt">
                          <b>${escapeHtml(n.title)}</b>
                          <em>${n.fileCount ? `${n.fileCount} 个文件` : r.nested?.length ? "空包" : "收录了本资源包"}</em>
                        </span>
                        <span class="nest-row-go">${icon("chevron", 15)}</span>
                      </a>`
                    )
                    .join("")}
                </div>
                ${
                  r.nested?.length && r.nestedIn?.length
                    ? `<p class="nest-note">这个包同时被「${escapeHtml(r.nestedIn[0].title)}」收录，嵌套只支持一层。</p>`
                    : ""
                }
              </div>`
            : ""
        }

        ${
          related.items.filter((x) => x.id !== r.id).length
            ? `<div class="card">
                <h2 class="section-title" style="font-size:15px;margin-bottom:10px">${icon("stack", 17)} 同类资源</h2>
                ${related.items
                  .filter((x) => x.id !== r.id)
                  .slice(0, 4)
                  .map(
                    (x) => `<a href="#/r/${x.id}" style="display:flex;gap:12px;align-items:center;padding:9px 0;border-bottom:1px solid var(--line)">
                      <div class="mini-cover ${coverClass(x.cover)}">${icon(
                        KIND_ICONS[x.kind] || "file",
                        20
                      )}</div>
                      <div style="min-width:0"><div style="font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(x.title)}</div>
                      <div style="font-size:11px;color:var(--ink-3)">${x.views} 次观看<span style="margin:0 6px;opacity:.45">/</span>${escapeHtml(x.author)}</div></div>
                    </a>`
                  )
                  .join("")}
              </div>`
            : ""
        }
      </div>
    </div>`;

  // 学习时长统计（每 30 秒上报一次；离开页面或标签页隐藏时不计时）
  if (r.kind !== "link") {
    const tick = setInterval(() => {
      if (!view.isConnected) {
        clearInterval(tick);
        return;
      }
      if (document.hidden) return;
      resources.progress(r.id, 30).catch(() => {});
    }, 30000);
    window.addEventListener("hashchange", () => clearInterval(tick), { once: true });
  }

  const goBack = () => {
    // 站内有跳转历史就退回上一页（列表滚动位置还在），直接打开的链接回资源库
    if (window.__ccNavDepth > 0) history.back();
    else location.hash = "#/library";
  };
  view.querySelectorAll("[data-back]").forEach((btn) => btn.addEventListener("click", goBack));
  view.querySelectorAll("[data-back-host]").forEach((host) => {
    mountButton(host, { icon: icon("back", 20), ariaLabel: "返回", size: "md", className: "w-10 !px-0", onClick: goBack });
  });

  const frameEl = view.querySelector(".frame-wrap iframe");
  let localHtml = "";
  let overlay = null;
  let overlayFrame = null;
  const mediaMap = new Map();
  let mediaWarming = false;

  // 媒体是第二批：先让页面用本地文档秒开，再把视频/音频补进同一个 iframe，不重载、不打断播放。
  const pushMedia = (frame) => {
    if (!frame?.contentWindow || !mediaMap.size) return;
    try {
      frame.contentWindow.postMessage({ ccMedia: Object.fromEntries(mediaMap) }, "*");
    } catch {}
  };
  const publishMedia = () => {
    pushMedia(frameEl);
    pushMedia(overlayFrame);
  };
  const warmMedia = () => {
    if (mediaWarming) return;
    mediaWarming = true;
    localMediaAssets(r, (path, dataUrl) => {
      mediaMap.set(path, dataUrl);
      publishMedia();
    }).catch(() => {});
  };

  const showOverlay = (html, src) => {
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.className = "cc-fs";
      overlay.innerHTML = `<div class="cc-fs-bar">
          <span class="cc-fs-dot"></span>
          <span class="cc-fs-title"></span>
          <span class="cc-fs-state"></span>
          <span class="cc-fs-spacer"></span>
          <button type="button" class="cc-fs-exit">退出全屏</button>
        </div>
        <iframe allow="fullscreen" allowfullscreen
          sandbox="allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock allow-downloads"
          referrerpolicy="no-referrer"></iframe>`;
      document.body.appendChild(overlay);
      overlayFrame = overlay.querySelector("iframe");
      overlayFrame.addEventListener("message", onLocalNav);
      overlay.querySelector(".cc-fs-exit").addEventListener("click", () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        closeOverlay();
      });
    }
    overlay.querySelector(".cc-fs-title").textContent = r.title;
    overlay.querySelector(".cc-fs-state").textContent = html ? "本地缓存" : "在线播放";
    overlay.querySelector(".cc-fs-state").classList.toggle("on", Boolean(html));
    if (html) {
      overlayFrame.removeAttribute("src");
      overlayFrame.srcdoc = html;
    } else {
      overlayFrame.removeAttribute("srcdoc");
      overlayFrame.src = src || (r.kind === "pkg" ? `/pkg/${r.id}/` : `/files/${r.id}`);
    }
    overlay.classList.add("on");
    if (html) {
      overlayFrame.addEventListener("load", () => pushMedia(overlayFrame), { once: true });
      pushMedia(overlayFrame);
    }
  };

  const closeOverlay = () => {
    if (!overlay) return;
    overlay.classList.remove("on");
    overlayFrame?.removeAttribute("srcdoc");
    overlayFrame?.removeAttribute("src");
  };

  const onLocalNav = async (event) => {
    const path = event?.data?.ccLocalNav;
    if (!path || typeof path !== "string") return;
    const html = await buildLocalDocument(r, path).catch(() => null);
    if (!html) {
      toast("这个页面没有缓存，需要联网打开", "error");
      return;
    }
    localHtml = html;
    if (frameEl) {
      frameEl.removeAttribute("src");
      frameEl.srcdoc = html;
    }
    if (overlayFrame && overlay?.classList.contains("on")) {
      overlayFrame.removeAttribute("src");
      overlayFrame.srcdoc = html;
    }
    setTimeout(publishMedia, 400);
  };

  const onMediaRequest = (event) => {
    if (event?.data?.ccMediaRequest) publishMedia();
  };

  const onFullscreenChange = () => {
    if (!document.fullscreenElement && overlay) closeOverlay();
  };
  document.addEventListener("fullscreenchange", onFullscreenChange);
  window.addEventListener("message", onLocalNav);
  window.addEventListener("message", onMediaRequest);
  window.addEventListener(
    "hashchange",
    () => {
      window.removeEventListener("message", onLocalNav);
      window.removeEventListener("message", onMediaRequest);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      overlay?.remove();
    },
    { once: true }
  );

  if (frameEl) {
    const wrap = frameEl.closest(".frame-wrap");
    let settled = false;
    const reveal = () => {
      if (settled || (!frameEl.src && !frameEl.srcdoc) || frameEl.src === "about:blank") return;
      settled = true;
      setTimeout(() => wrap.classList.add("loaded"), 220);
    };
    const armFallback = () => setTimeout(reveal, 9000); // 从真正开始播放时计时
    frameEl.addEventListener("load", reveal);
    const entry = frameEl.dataset.src;
    if (entry) {
      startResourceFrame(frameEl, wrap, r, {
        ownerId: ctx.user?.id || "guest",
        canCache: Boolean(entryUrl),
        armFallback,
        pill: view.querySelector("#cache-pill"),
        onPlay: (mode, html) => {
          if (mode !== "cache" || !html) return;
          localHtml = html;
          warmMedia();
        },
      });
    } else {
      armFallback();
    }
  }

  /* ---------- 右侧文件列表：就地打开，优先本地缓存 ---------- */
  const fileView = view.querySelector("#file-view");
  const frameWrap = view.querySelector(".frame-wrap");
  const objectUrls = [];
  let viewingFile = false;

  const revokeObjects = () => {
    while (objectUrls.length) {
      try {
        URL.revokeObjectURL(objectUrls.pop());
      } catch {}
    }
  };

  const closeFileView = () => {
    if (!fileView) return;
    fileView.hidden = true;
    fileView.replaceChildren();
    revokeObjects();
    if (frameWrap) frameWrap.style.removeProperty("display");
  };

  const setPill = (label, on) => {
    const pill = view.querySelector("#cache-pill");
    if (!pill) return;
    pill.hidden = false;
    pill.textContent = label;
    pill.classList.toggle("on", Boolean(on));
  };

  const cachedBlobUrl = async (path) => {
    if (typeof caches === "undefined") return "";
    try {
      const cache = await caches.open(`cc-res-v1-${r.id}`);
      const hit = await cache.match(`/pkg/${r.id}/${encodePath(path)}`, { ignoreSearch: true });
      if (!hit) return "";
      const url = URL.createObjectURL(await hit.blob());
      objectUrls.push(url);
      return url;
    } catch {
      return "";
    }
  };

  const fileChip = (path) => `<span class="fv-name">${escapeHtml(path)}</span>`;

  const showFileView = (inner) => {
    viewingFile = true;
    if (frameWrap) frameWrap.style.display = "none";
    fileView.hidden = false;
    fileView.innerHTML = inner;
  };

  // 回到入口页：重新用缓存重建一份主文档，避免停在刚看过的子页面
  const restoreLesson = async () => {
    if (!frameEl || !entryUrl) return;
    closeFileView();
    if (frameWrap) frameWrap.hidden = false;
    const html = await buildLocalDocument(r).catch(() => null);
    if (html) {
      localHtml = html;
      frameEl.removeAttribute("src");
      frameEl.srcdoc = html;
      setPill("本地缓存", true);
      warmMedia();
    } else {
      frameEl.removeAttribute("srcdoc");
      frameEl.src = entryUrl;
      setPill("在线播放", false);
    }
  };

  const downloadUrl = (path) =>
    `/api/resources/${encodeURIComponent(r.id)}/download${
      path ? `?path=${encodeURIComponent(path)}` : r.kind === "pkg" ? "?all=1" : ""
    }`;

  const triggerDownload = (path) => {
    if (!canDownload) {
      toast("上传者没有开放这份资源的下载", "error");
      return;
    }
    location.href = downloadUrl(path || "");
  };

  let viewingFromLaunch = false;
  let openSeq = 0;
  let fallbackNotified = false;

  const markPending = (path, labelText = "准备中") => {
    view.querySelectorAll("[data-open-file]").forEach((card) => {
      const on = card.dataset.openFile === path;
      card.classList.toggle("pending", on);
      if (!on) return;
      const state = card.querySelector("[data-pl-state]");
      if (state) {
        state.classList.remove("on");
        const t = state.querySelector("[data-pl-text]");
        if (t) t.textContent = labelText;
      }
    });
  };
  const clearPending = () => {
    view.querySelectorAll(".pl-card.pending").forEach((c) => c.classList.remove("pending"));
  };

  const openPackageFile = async (path, { fromLaunch = false } = {}) => {
    if (!frameEl || !path) return;
    const seq = ++openSeq;
    const ext = extOf(path);
    const online = `/pkg/${r.id}/${encodePath(path)}`;
    const backLabel = fromLaunch ? "返回选择" : "返回课件";
    const focusPlayer = () => {
      setTimeout(() => view.querySelector(".player")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
    };

    // 先等整套存到本机，再播放；失败才退回在线
    if (!cacheReady) {
      if (fromLaunch) markPending(path, "准备中");
      const ok = await autoCache();
      if (seq !== openSeq) return;
      if (!ok && !fallbackNotified) {
        fallbackNotified = true;
        toast("整套课件没存成功，先在线打开", "error");
      }
    }
    clearPending();
    if (launchEl && !launchEl.hidden) hideLaunch();
    setPlayer(true);
    if (switchBtn) switchBtn.hidden = false;

    // 课件页面 / 子页面：缓存里有就重建本地文档；没有先在线打开，后台再补缓存
    if (ext === "html" || ext === "htm") {
      closeFileView();
      showFrame();
      const html = await buildLocalDocument(r, path).catch(() => null);
      frameEl.dataset.src = online;
      frameEl.removeAttribute("src");
      if (html) {
        localHtml = html;
        frameEl.srcdoc = html;
        setPill("本地缓存", true);
        warmMedia();
      } else {
        frameEl.removeAttribute("srcdoc");
        frameEl.src = online;
        setPill("在线播放", false);
      }
      frameWrap?.classList.add("loaded");
      focusPlayer();
      return;
    }

    // 视频 / 音频：缓存里有就直接播本地 blob，没有先在线播并顺手存一份
    if (MEDIA_EXT.has(ext)) {
      const local = await cachedBlobUrl(path);
      if (!local) cacheOne(path);
      const src = local || online;
      const isVideo = ext !== "mp3" && ext !== "wav" && ext !== "m4a" && ext !== "aac" && ext !== "flac" && ext !== "ogg" && ext !== "ogv";
      viewingFromLaunch = fromLaunch;
      showFileView(`<div class="fv-head">${fileChip(path)}<span class="fv-badge ${local ? "on" : ""}">${local ? "本地缓存" : "在线文件"}</span><button type="button" class="fv-back" data-fv-back>${backLabel}</button></div>
        <div class="fv-media">${
          isVideo
            ? `<video controls autoplay playsinline src="${src}"></video>`
            : `<audio controls autoplay src="${src}"></audio>`
        }</div>`);
      setPill(local ? "本地缓存" : "在线播放", Boolean(local));
      focusPlayer();
      return;
    }

    if (IMAGE_EXT.has(ext)) {
      const local = await cachedBlobUrl(path);
      if (!local) cacheOne(path);
      viewingFromLaunch = fromLaunch;
      showFileView(`<div class="fv-head">${fileChip(path)}<span class="fv-badge ${local ? "on" : ""}">${local ? "本地缓存" : "在线文件"}</span><button type="button" class="fv-back" data-fv-back>${backLabel}</button></div>
        <div class="fv-media"><img alt="${escapeHtml(path)}" src="${local || online}" /></div>`);
      focusPlayer();
      return;
    }

    if (DOC_EXT.has(ext)) {
      const local = await cachedBlobUrl(path);
      if (!local) cacheOne(path);
      viewingFromLaunch = fromLaunch;
      showFileView(`<div class="fv-head">${fileChip(path)}<span class="fv-badge ${local ? "on" : ""}">${local ? "本地缓存" : "在线文件"}</span><button type="button" class="fv-back" data-fv-back>${backLabel}</button></div>
        <iframe class="fv-doc" title="${escapeHtml(path)}" src="${local || online}"></iframe>`);
      focusPlayer();
      return;
    }

    // 其余类型（docx / xlsx / zip 等）浏览器没法就地预览，只能下载
    viewingFromLaunch = fromLaunch;
    showFileView(`<div class="fv-head">${fileChip(path)}<span class="fv-badge">需要下载</span><button type="button" class="fv-back" data-fv-back>${backLabel}</button></div>
      <div class="fv-note">
        <p>${canDownload ? "这类文件不能在网页里预览，可以下载后用本地软件打开。" : "这类文件不能在网页里预览，上传者也没有开放下载。"}</p>
        ${canDownload ? `<button type="button" class="btn" data-fv-dl="${escapeHtml(path)}">${icon("download", 16)} 下载这个文件</button>` : ""}
      </div>`);
    focusPlayer();
  };

  /* ---------- 选择界面：打开 / 切换 / 离线保存 ---------- */
  const launchEl = view.querySelector("#pkg-launch");
  const switchBtn = view.querySelector("#switch-file");
  let cacheComplete = false;
  let cacheReady = false;
  let cacheFailed = false;
  let caching = false;
  let progressPct = 0;

  const fmtSpeed = (n) => {
    if (!n || n < 1024) return "正在连接…";
    if (n < 1048576) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB/s`;
    return `${(n / 1048576).toFixed(1)} MB/s`;
  };

  // 选择界面摆在资源页上，播放器和它是同一块位置的两态：一显一隐
  const playerEl = view.querySelector(".player");
  const setPlayer = (on) => {
    if (!playerEl) return;
    playerEl.hidden = !on;
  };

  const hideLaunch = () => {
    if (!launchEl || launchEl.hidden) return;
    launchEl.hidden = true;
    launchEl.classList.remove("out");
    setPlayer(true);
  };

  const showLaunch = () => {
    if (!launchEl) return;
    launchEl.hidden = false;
    setPlayer(false);
    requestAnimationFrame(() => launchEl.classList.remove("out"));
  };

  const showFrame = () => {
    if (!frameWrap) return;
    frameWrap.hidden = false;
    frameWrap.style.removeProperty("display");
    frameWrap.classList.remove("frame-enter");
    void frameWrap.offsetWidth;
    frameWrap.classList.add("frame-enter");
    setTimeout(() => frameWrap.classList.remove("frame-enter"), 340);
    if (fileView) fileView.hidden = true;
  };

  const stopFrame = () => {
    if (!frameEl) return;
    frameEl.removeAttribute("srcdoc");
    frameEl.removeAttribute("src");
    frameEl.dataset.src = "";
    localHtml = "";
    if (frameWrap) {
      frameWrap.hidden = true;
      frameWrap.classList.remove("loaded");
      const label = frameWrap.querySelector("[data-cache-label]");
      if (label) label.textContent = "正在加载…";
      const bar = frameWrap.querySelector("[data-cache-bar]");
      if (bar) bar.style.width = "0";
    }
    const pill = view.querySelector("#cache-pill");
    if (pill) { pill.hidden = true; pill.textContent = ""; pill.classList.remove("on"); }
  };

  const backToLaunch = () => {
    closeFileView();
    stopFrame();
    showLaunch();
    if (switchBtn) switchBtn.hidden = true;
    refreshCacheState();
    setTimeout(() => view.querySelector(".player")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  };

  const cachedPaths = async () => {
    const have = new Set();
    try {
      const cache = await caches.open(`cc-res-v1-${r.id}`);
      for (const req of await cache.keys()) {
        const pathname = new URL(req.url).pathname;
        const prefix = `/pkg/${r.id}/`;
        if (pathname.startsWith(prefix)) {
          try {
            have.add(decodeURIComponent(pathname.slice(prefix.length)));
          } catch {}
        }
      }
    } catch {}
    return have;
  };

  const refreshCacheState = async () => {
    if (!launchEl) return;
    const total = (r.files || []).length;
    const have = await cachedPaths();
    cacheComplete = total > 0 && have.size >= total;
    if (cacheComplete) cacheReady = true;
    if (!caching) {
      view.querySelectorAll("[data-pl-state]").forEach((el) => {
        const on = have.has(el.dataset.plState);
        el.classList.toggle("on", on);
        const t = el.querySelector("[data-pl-text]");
        if (t) t.textContent = on ? "已缓存" : "在线";
      });
    }
    const note = view.querySelector("[data-pl-note]");
    const btn = view.querySelector("[data-pl-cache]");
    const stat = view.querySelector("[data-pl-stat]");
    const sizeEl = view.querySelector("[data-pl-size]");
    const speedEl = view.querySelector("[data-pl-speed]");
    const track = view.querySelector("[data-pl-track]");
    const bar = view.querySelector("[data-pl-bar]");
    if (cacheComplete) {
      if (note) note.textContent = "整套已保存，断网可看";
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `${icon("check", 14)} 已保存`;
      }
      if (track) track.hidden = true;
      if (bar) bar.style.width = "100%";
      if (stat) stat.hidden = false;
      if (sizeEl) sizeEl.textContent = `${fmtSize(r.size || 0)} · ${total} 个文件`;
      if (speedEl) speedEl.textContent = "已在本机";
    } else if (!caching) {
      if (note) {
        note.textContent = cacheFailed
          ? "本地保存失败，卡片可以直接在线打开"
          : have.size
            ? `本地已存 ${have.size} / ${total}`
            : "还没保存到本地";
      }
      if (btn && !caching) {
        btn.disabled = false;
        btn.innerHTML = `${icon("download", 14)} ${cacheFailed ? "重试缓存" : "本地缓存"}`;
      }
    }
  };

  const cacheOne = async (path) => {
    try {
      const key = `/pkg/${r.id}/${encodePath(path)}`;
      const cache = await caches.open(`cc-res-v1-${r.id}`);
      if (await cache.match(key, { ignoreSearch: true })) return;
      const res = await fetch(key, { credentials: "same-origin" });
      if (res.ok) {
        await cache.put(key, res.clone());
        refreshCacheState();
      }
    } catch {}
  };

  /** 整套存到本机：进度条按字节走，带速度和剩余时间；返回是否成功 */
  let cachePromise = null;
  const autoCache = ({ announce = false, retry = false } = {}) => {
    if (!launchEl) return Promise.resolve(false);
    if (retry) cacheFailed = false;
    if (cacheReady) return Promise.resolve(true);
    if (cacheFailed) return Promise.resolve(false);
    if (cachePromise) return cachePromise;
    const run = async () => {
      caching = true;
      const track = view.querySelector("[data-pl-track]");
      const bar = view.querySelector("[data-pl-bar]");
      const stat = view.querySelector("[data-pl-stat]");
      const sizeEl = view.querySelector("[data-pl-size]");
      const speedEl = view.querySelector("[data-pl-speed]");
      const note = view.querySelector("[data-pl-note]");
      const btn = view.querySelector("[data-pl-cache]");
      if (track) track.hidden = false;
      if (stat) stat.hidden = false;
      if (btn) {
        btn.disabled = true;
        btn.textContent = "保存中…";
      }
      if (note) note.textContent = "正在检查本地缓存…";
      let lastT = 0;
      let lastB = 0;
      let speed = 0;
      try {
        const result = await prepareResource(r, {
          ownerId: ctx.user?.id || "guest",
          onProgress: ({ doneFiles, totalFiles, doneBytes, totalBytes }) => {
            if (!view.isConnected) return;
            const now = performance.now();
            if (!lastT) {
              lastT = now;
              lastB = doneBytes;
            }
            const dt = (now - lastT) / 1000;
            if (dt >= 0.25) {
              const inst = (doneBytes - lastB) / dt;
              speed = speed ? speed * 0.7 + inst * 0.3 : inst;
              lastT = now;
              lastB = doneBytes;
            }
            const pct = totalBytes
              ? Math.min(100, (doneBytes / totalBytes) * 100)
              : totalFiles
                ? ((doneFiles + 0.2) / totalFiles) * 100
                : 0;
            progressPct = Math.round(pct);
            if (bar) bar.style.width = `${Math.max(2, progressPct)}%`;
            if (note) note.textContent = `正在保存 ${Math.min(doneFiles + 1, totalFiles)} / ${totalFiles}`;
            if (sizeEl) sizeEl.textContent = `${doneBytes ? fmtSize(doneBytes) : "0 B"} / ${fmtSize(totalBytes)}`;
            const bg = view.querySelector("#cache-bg");
            if (bg) {
              bg.hidden = false;
              bg.textContent = `本地缓存 ${Math.min(doneFiles + 1, totalFiles)}/${totalFiles}`;
            }
            if (speedEl) {
              const enough = totalBytes && doneBytes > totalBytes * 0.02;
              if (speed > 0 && enough && totalBytes > doneBytes) {
                const remain = (totalBytes - doneBytes) / speed;
                const label = remain < 60 ? `还剩 ${Math.max(1, Math.round(remain))} 秒` : `还剩 ${Math.round(remain / 60)} 分`;
                speedEl.textContent = `${fmtSpeed(speed)} · ${label}`;
              } else {
                speedEl.textContent = fmtSpeed(speed);
              }
            }
          },
        });
        if (result.mode === "cached" || result.mode === "fresh") {
          cacheReady = true;
          cacheComplete = true;
          cacheFailed = false;
          if (bar) bar.style.width = "100%";
          if (announce) toast(`整套课件已保存到本地（${result.fileCount || 0} 个文件），下次秒开`, "success");
          const bgDone = view.querySelector("#cache-bg");
          if (bgDone) {
            bgDone.textContent = `已保存 ${result.fileCount || totalFiles} 个文件`;
            setTimeout(() => {
              if (bgDone) bgDone.hidden = true;
            }, 2600);
          }
        } else {
          cacheFailed = true;
          if (note) note.textContent = cacheFallbackText(result.reason);
          if (speedEl) speedEl.textContent = "改为在线打开";
          const bgFail = view.querySelector("#cache-bg");
          if (bgFail) bgFail.hidden = true;
        }
      } catch {
        cacheFailed = true;
        if (note) note.textContent = "本地保存失败，卡片可以直接在线打开";
      } finally {
        caching = false;
        const btn2 = view.querySelector("[data-pl-cache]");
        if (btn2 && !cacheComplete) {
          btn2.disabled = false;
          btn2.innerHTML = `${icon("download", 14)} ${cacheFailed ? "重试缓存" : "本地缓存"}`;
        }
        if (cacheFailed) {
          const bgFail2 = view.querySelector("#cache-bg");
          if (bgFail2) bgFail2.hidden = true;
        }
        await refreshCacheState();
      }
      return cacheReady;
    };
    cachePromise = run().finally(() => {
      cachePromise = null;
    });
    return cachePromise;
  };

  const openCard = (card) => {
    const path = card.dataset.openFile;
    if (!path) return;
    openPackageFile(path, { fromLaunch: true });
  };

  view.querySelectorAll("[data-open-file]").forEach((card) => {
    card.addEventListener("click", () => openCard(card));
  });
  view.querySelector("[data-pl-cache]")?.addEventListener("click", () => autoCache({ announce: true, retry: true }));
  switchBtn?.addEventListener("click", backToLaunch);
  if (launchEl) refreshCacheState();

  view.querySelectorAll("[data-open]").forEach((row) => {
    row.addEventListener("click", (e) => {
      if (e.target.closest("[data-dl]")) return;
      openPackageFile(row.dataset.open);
    });
  });

  view.querySelectorAll("[data-dl]").forEach((chip) => {
    chip.addEventListener("click", (e) => {
      e.stopPropagation();
      triggerDownload(chip.dataset.dl);
    });
  });
  fileView?.addEventListener("click", (e) => {
    const back = e.target.closest("[data-fv-back]");
    if (back) {
      if (launchEl) backToLaunch();
      else restoreLesson();
      return;
    }
    const dl = e.target.closest("[data-fv-dl]");
    if (dl) triggerDownload(dl.dataset.fvDl);
  });
  window.addEventListener("hashchange", revokeObjects, { once: true });

  const fsBtn = view.querySelector("#fullscreen");
  if (fsBtn) {
    fsBtn.addEventListener("click", () => {
      if (r.kind === "link") return;
      if (launchEl && !launchEl.hidden) {
        toast("先选一个内容打开，再全屏", "info");
        return;
      }
      const html = localHtml || (frameEl?.srcdoc ?? "");
      if (!html && !frameEl?.dataset.src) {
        toast("课件还在准备，稍等一下再全屏", "info");
        return;
      }
      showOverlay(html, frameEl?.dataset.src);
      overlay?.requestFullscreen?.().catch(() => {});
    });
  }

  view.querySelector("#download-btn")?.addEventListener("click", () => triggerDownload(""));

  view.querySelector("#copy-link")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast("链接已复制", "success");
    } catch {
      toast("复制失败，请手动复制地址栏", "error");
    }
  });

  const likeBtn = view.querySelector("#like-btn");
  const likeHost = view.querySelector("[data-like-host]");
  let likeHandle = null;
  let likeBusy = false;
  const paintLikeGlass = () =>
    likeHandle?.update({
      label: `${r.likes} 人觉得有用`,
      icon: icon("heart", 17),
      material: r.liked ? "tinted" : "clear",
      className: r.liked ? BRAND_TINT : "",
    });
  async function toggleLike() {
    if (likeBusy) return;
    likeBusy = true;
    try {
      const res = await resources.like(r.id);
      r.liked = res.liked;
      r.likes += res.liked ? 1 : -1;
      const count = view.querySelector("#like-count");
      if (count) count.textContent = r.likes;
      if (likeBtn) {
        likeBtn.classList.toggle("tonal", r.liked);
        likeBtn.classList.toggle("outline", !r.liked);
        likeBtn.classList.remove("pop");
        void likeBtn.offsetWidth;
        likeBtn.classList.add("pop");
      }
      paintLikeGlass();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      likeBusy = false;
      if (likeBtn) likeBtn.disabled = false;
    }
  }
  likeBtn?.addEventListener("click", async () => {
    if (likeBtn.disabled) return;
    likeBtn.disabled = true;
    await toggleLike();
  });
  if (likeHost) {
    likeHandle = mountButton(likeHost, {
      label: `${r.likes} 人觉得有用`,
      icon: icon("heart", 17),
      iconPosition: "start",
      material: r.liked ? "tinted" : "clear",
      size: "md",
      className: r.liked ? BRAND_TINT : "",
      onClick: toggleLike,
    });
  }

  const commentInput = view.querySelector("#comment-input");
  const commentBtn = view.querySelector("#comment-btn");
  const autoGrow = () => {
    if (!commentInput) return;
    commentInput.style.height = "auto";
    commentInput.style.height = Math.min(120, commentInput.scrollHeight) + "px";
  };
  commentInput?.addEventListener("input", autoGrow);

  commentBtn?.addEventListener("click", async () => {
    if (!commentInput || commentBtn.disabled) return;
    const content = commentInput.value.trim();
    if (!content) {
      commentInput.focus();
      return;
    }
    commentBtn.disabled = true;
    commentBtn.textContent = "发送中…";
    try {
      await resources.comment(r.id, content);
      commentInput.value = "";
      autoGrow();
      const fresh = await resources.comments(r.id);
      view.querySelector("#comments").innerHTML = renderComments(fresh.items, ctx);
      bindCommentDelete(view, ctx);
      const count = view.querySelector("#comment-count");
      if (count) count.textContent = `(${fresh.items.length})`;
      toast("评论成功", "success");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      commentBtn.disabled = false;
      commentBtn.textContent = "发送";
    }
  });

  commentInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      commentBtn.click();
    }
  });

  view.querySelector("#edit-btn")?.addEventListener("click", () => (location.hash = "#/publish?id=" + r.id));

  view.querySelector("#del-btn")?.addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "删除资源", message: `确定删除「${r.title}」吗？该操作不可恢复。`, okText: "删除", danger: true });
    if (!ok) return;
    try {
      await resources.remove(r.id);
      await clearResourceCache(r.id).catch(() => {});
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
        ${avatarHtml(c.author, { size: 32, avatar: c.avatar })}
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
      if (btn.disabled) return;
      const ok = await confirmDialog({ title: "删除评论", message: "删除后无法恢复，确定吗？", okText: "删除", danger: true });
      if (!ok) return;
      btn.disabled = true;
      try {
        await resources.removeComment(btn.dataset.delComment);
        const comment = btn.closest(".comment");
        comment?.remove();
        const count = view.querySelector("#comment-count");
        if (count) {
          const n = view.querySelectorAll("#comments .comment").length;
          count.textContent = `(${n})`;
        }
        if (!view.querySelector("#comments .comment")) {
          view.querySelector("#comments").innerHTML = renderComments([], ctx);
        }
      } catch (err) {
        btn.disabled = false;
        toast(err?.status === 401 ? "登录状态已失效，请重新登录后再试" : err?.message || "删除失败", "error");
      }
    };
  });
}

function renderGuestResource(view, ctx, r) {
  const kind = KIND_LABELS[r.kind] || "资源";
  view.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px">
      <span class="glass-btn-host" data-back-host><button class="icon-btn" data-back aria-label="返回">${icon("back", 20)}</button></span>
      <div style="font-size:12.5px;color:var(--ink-3)">
        <a href="#/library">资源库</a> / ${CATEGORY_LABELS[r.category] || "综合"} / ${escapeHtml(r.title)}
      </div>
    </div>

    <div class="guest-detail">
      <div class="gd-band">
        <span class="gd-kind">${icon(r.kind === "game" ? "game" : r.kind === "pkg" ? "folder" : r.kind === "link" ? "link" : "file", 15)} ${kind}</span>
        <h1>${escapeHtml(r.title)}</h1>
        <p>${escapeHtml(r.summary || "老师还没有写简介。")}</p>
        <div class="gd-meta">
          <span>${escapeHtml(r.author)}</span>
          <span>${CATEGORY_LABELS[r.category] || "综合"}</span>
          <span>${icon("eye", 14)} ${r.views}</span>
          <span>${icon("heart", 14)} ${r.likes}</span>
          <span>${timeAgo(r.createdAt)}发布</span>
        </div>
      </div>

      <div class="gd-body">
        <div class="gd-main">
          <h2>这份资源里有什么</h2>
          ${(r.tags || []).length ? `<div class="gd-tags">${r.tags.map((t) => `<span>${escapeHtml(t)}</span>`).join("")}</div>` : ""}
          ${
            r.fileCount
              ? `<ul class="gd-files">${(r.files || [])
                  .slice(0, 12)
                  .map((f) => `<li>${icon("file", 14)} <span>${escapeHtml(f.path)}</span></li>`)
                  .join("")}</ul>
                ${r.fileCount > 12 ? `<p class="guest-fineprint">还有 ${r.fileCount - 12} 个文件，登录后可查看完整目录。</p>` : ""}`
              : `<p class="gd-text">${
                  r.kind === "link" ? "这是一个外部学习链接资源，登录后可以在新窗口打开。" : "登录后即可在浏览器里直接打开这份课件。"
                }</p>`
          }
        </div>
        <aside class="gd-cta">
          <h2>登录后打开</h2>
          <p>访客可以看简介和文件清单；登录后才能在浏览器里直接上课件、保存学习进度，并让老师看到你的记录。</p>
          <button class="btn" data-login-cta>登录 / 注册</button>
          <span class="gd-safe">${icon("shield", 14)} 班级资源不会向访客开放</span>
        </aside>
      </div>
    </div>`;
  view.querySelectorAll("[data-login-cta]").forEach((b) => b.addEventListener("click", () => ctx.login && ctx.login()));
  const guestBack = () => {
    if (window.__ccNavDepth > 0) history.back();
    else location.hash = "#/library";
  };
  view.querySelector("[data-back]")?.addEventListener("click", guestBack);
  view.querySelectorAll("[data-back-host]").forEach((host) => {
    mountButton(host, { icon: icon("back", 20), ariaLabel: "返回", size: "md", className: "w-10 !px-0", onClick: guestBack });
  });
}
