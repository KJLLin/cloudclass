import { social, auth, cards } from "../api.js";
import {
  escapeHtml,
  icon,
  toast,
  timeAgo,
  avatarHtml,
  roleLabel,
  coverClass,
  emptyState,
  BADGE_ICONS,
  KIND_ICONS,
  AVATAR_PRESETS,
  avatarImageSrc,
  initialAvatarValue,
  presetAvatarSrc,
  parseAvatar,
  dayKey,
} from "../ui.js";
import { mountButton } from "../glass.js";
const BRAND_TINT = "bg-[#1967d2] text-white dark:bg-[#2b7de9]";

function goalStrip(goal, weekMinutes) {
  if (!goal) return "";
  const pct = Math.min(100, Math.round((weekMinutes / goal) * 100));
  const done = weekMinutes >= goal;
  return `<div class="profile-goal">
    <div class="pg-line"><span>本周目标 ${goal} 分钟</span><b>${done ? "已达成" : `${pct}%`}</b></div>
    <div class="goal-bar"><i style="width:${pct}%"></i></div>
    <div class="pg-sub">已学习 ${weekMinutes} 分钟${done ? `，超出 ${weekMinutes - goal} 分钟` : `，还差 ${goal - weekMinutes} 分钟`}</div>
  </div>`;
}

export async function renderProfile(view, ctx) {
  view.innerHTML = `<div class="skeleton" style="height:220px;border-radius:24px"></div>`;

  const [{ stats, badges, history, heat }, cardSummary] = await Promise.all([
    social.profile(),
    cards.summary().catch(() => null),
  ]);
  const user = ctx.user;
  const assets = cardSummary?.summary || null;

  const heatMap = new Map(heat.map((h) => [h.day, h.seconds]));
  const days = [];
  for (let i = 27; i >= 0; i--) {
    // 与服务端 activities.day 一致，按北京时间切日
    const d = dayKey(-i);
    days.push({ day: d, seconds: heatMap.get(d) || 0 });
  }
  const maxSec = Math.max(1, ...days.map((d) => d.seconds));
  const totalMin = Math.round(days.reduce((sum, d) => sum + d.seconds, 0) / 60);
  let runDays = 0, bestRun = 0;
  for (const d of days) {
    if (d.seconds > 0) { runDays += 1; bestRun = Math.max(bestRun, runDays); } else runDays = 0;
  }

  view.innerHTML = `
    <div class="card" style="padding:26px">
      <div class="profile-head">
        ${avatarHtml(user.displayName, { size: 76, cls: "avatar-xl", avatar: user.avatar })}
        <div style="flex:1;min-width:200px">
          <h1 style="margin:0;font-size:24px;letter-spacing:-.4px">${escapeHtml(user.displayName)}</h1>
          <div class="head-meta">
            <span>${roleLabel(user.role)}</span><i class="meta-sep"></i><span>${escapeHtml(user.className || "未设置班级")}</span><i class="meta-sep"></i><span>加入于 ${timeAgo(user.createdAt)}</span>
          </div>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
            <span class="tag brand">${icon("star", 13)} ${user.points} 积分</span>
            <span class="tag">${icon("flame", 13)} 连续 ${stats.streak} 天</span>
          </div>
        </div>
        <div class="profile-actions">
          <span class="glass-btn-host" data-edit-profile-host><button class="btn outline" id="edit-profile">${icon("edit", 17)} 编辑资料</button></span>
          <button class="btn ghost" id="change-pwd">修改密码</button>
          <a class="btn ghost" href="#/settings">${icon("settings", 17)} 设置</a>
        </div>
      </div>

      <div class="profile-stats">
        <div><b>${stats.minutes}</b><span>累计学习（分钟）</span></div>
        <div><b>${stats.views}</b><span>体验过的资源</span></div>
        <div><b>${stats.submissions}</b><span>提交的作业</span></div>
        <div><b>${stats.highScores}</b><span>90 分以上次数</span></div>
      </div>
      ${goalStrip(ctx.prefs.weeklyGoal, Math.round(days.slice(-7).reduce((s, d) => s + d.seconds, 0) / 60))}
    </div>

    ${
      assets
        ? `<a class="card asset-entry" href="#/assets">
            <div class="ae-mark">${icon("stack", 20)}</div>
            <div class="ae-copy">
              <b>我的资产</b>
              <span>已收集 ${assets.owned}/${assets.total} 张 · 共 ${assets.copies} 张美食卡</span>
            </div>
            <div class="ae-side">
              <span>${assets.points} 积分</span>
              ${icon("chevron", 16)}
            </div>
          </a>`
        : ""
    }

    <div class="profile-split">
      <div class="card">
        <div class="section-head">
          <h2 class="section-title" style="font-size:15px">${icon("flame", 17)} 最近 28 天学习热力</h2>
          <span class="spacer"></span>
          <span class="heat-legend">少<i></i><i style="background:var(--heat-1)"></i><i style="background:var(--heat-2)"></i><i style="background:var(--heat-3)"></i><i style="background:var(--heat-4)"></i>多</span>
        </div>
        <div class="heat-wrap">
        <div class="heat">
          ${days
            .map((d, i) => {
              const level = d.seconds === 0 ? 0 : Math.ceil((d.seconds / maxSec) * 4);
              const colors = ["var(--heat-0)", "var(--heat-1)", "var(--heat-2)", "var(--heat-3)", "var(--heat-4)"];
              const isToday = i === days.length - 1 ? " today" : "";
              return `<i class="${isToday.trim()}" title="${d.day}${isToday ? "（今天）" : ""} · ${Math.round(d.seconds / 60)} 分钟" style="background:${colors[level]}"></i>`;
            })
            .join("")}
        </div>
        <div class="heat-aside">
          <div><b>${totalMin}</b><span>28 天累计分钟</span></div>
          <div><b>${bestRun}</b><span>最长连续天数</span></div>
        </div>
        </div>
        <div style="display:flex;justify-content:space-between;max-width:456px;font-size:11px;color:var(--ink-3);margin-top:8px">
          <span>${days[0].day}</span><span>今天</span>
        </div>
      </div>

      <div class="card">
        <div class="section-head"><h2 class="section-title" style="font-size:15px">最近学习</h2>
          <span class="spacer"></span><a class="link-more" href="#/library">去学习</a></div>
        ${
          history.length
            ? history
                .map(
                  (h) => `<a class="recent-row" href="#/r/${h.id}">
                    <div class="mini-cover ${coverClass(h.cover)}">${icon(KIND_ICONS[h.kind] || "file", 20)}</div>
                    <div style="min-width:0;flex:1">
                      <div style="font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(h.title)}</div>
                      <div style="font-size:11px;color:var(--ink-3)">${timeAgo(h.at)}</div>
                    </div>
                    <span class="chev">${icon("chevron", 15)}</span>
                  </a>`
                )
                .join("")
            : emptyState("还没有学习记录", "去资源库挑一个感兴趣的吧")
        }
      </div>
    </div>

    <div class="card" style="margin-top:20px">
      <div class="section-head"><h2 class="section-title" style="font-size:15px">${icon("star", 17)} 成就徽章</h2></div>
      <div class="badge-grid">
        ${badges
          .map(
            (b) => `<div class="badge-card ${b.earned ? "" : "off"}">
              <div class="ico">${icon(BADGE_ICONS[b.key] || "star", 22)}</div>
              <div class="nm">${escapeHtml(b.name)}</div>
              <div class="ds">${escapeHtml(b.desc)}</div>
            </div>`
          )
          .join("")}
      </div>
    </div>
`;

  const editProfile = () => openEditProfile(ctx);
  view.querySelector("#edit-profile").addEventListener("click", editProfile);
  view.querySelector("#change-pwd").addEventListener("click", () => openChangePassword(ctx));
  const editHost = view.querySelector("[data-edit-profile-host]");
  if (editHost) {
    mountButton(editHost, {
      label: "编辑资料",
      icon: icon("edit", 17),
      iconPosition: "start",
      material: "tinted",
      size: "md",
      className: BRAND_TINT,
      onClick: editProfile,
    });
  }
}

function modalShell(title, inner) {
  const dlg = document.createElement("dialog");
  dlg.className = "modal";
  dlg.innerHTML = `<div class="modal-inner"><div class="modal-head"><h3>${escapeHtml(title)}</h3><span class="spacer"></span>
    <button type="button" class="icon-btn modal-x" data-close aria-label="关闭">${icon("close", 18)}</button></div>${inner}</div>`;
  document.body.appendChild(dlg);
  dlg.showModal();
  dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
  const first = dlg.querySelector("input:not([type=hidden]), textarea");
  if (first) {
    first.focus();
    if (first.value) first.select?.();
  }
  dlg.addEventListener("close", () => setTimeout(() => dlg.remove(), 60));
  return dlg;
}

function avatarEditorHtml(user) {
  const parsed = parseAvatar(user.avatar, user.displayName);
  const initialValue = initialAvatarValue(user.displayName);
  const initialSelected = parsed.kind === "initial";
  const value = parsed.kind === "initial" && !parsed.glyph ? initialValue : user.avatar || initialValue;
  return `<div class="avatar-editor" data-avatar-editor>
    <input type="hidden" name="avatar" value="${escapeHtml(value)}" />
    <div class="ae-preview" data-ae-preview>${avatarHtml(user.displayName, {
      size: 84,
      cls: "avatar-xl",
      avatar: value,
    })}</div>
    <div class="ae-controls">
      <div class="ae-headline">
        <span class="ae-label">头像库 <small>选一个，或用昵称首字</small></span>
        <span class="ae-source" data-ae-source></span>
      </div>
      <div class="ae-library" role="radiogroup" aria-label="头像库">
        <button type="button" class="ae-tile ae-initial ${initialSelected ? "on" : ""}" data-initial
          role="radio" aria-checked="${initialSelected}" aria-label="使用昵称首字" title="昵称首字">
          <img src="${escapeHtml(avatarImageSrc(user.displayName, initialValue))}" alt="" draggable="false" />
          <span class="ae-tick">${icon("check", 12)}</span>
        </button>
        ${AVATAR_PRESETS.map(
          (item) => `<button type="button" class="ae-tile ${parsed.kind === "preset" && parsed.preset.key === item.key ? "on" : ""}"
            data-preset="${item.key}" role="radio" aria-checked="${parsed.kind === "preset" && parsed.preset.key === item.key}"
            aria-label="${item.label}" title="${item.label}">
            <img src="${escapeHtml(presetAvatarSrc(item.key))}" alt="" draggable="false" />
            <span class="ae-tick">${icon("check", 12)}</span>
          </button>`
        ).join("")}
      </div>
      <div class="ae-upload-row">
        <button type="button" class="btn outline sm" data-ae-upload>${icon("upload", 15)}<span data-ae-upload-label>上传图片</span></button>
        <input type="file" accept="image/png,image/jpeg,image/webp" data-ae-file hidden />
        <span class="ae-upload-note">JPG / PNG / WebP，自动裁成方形</span>
      </div>
      <span class="ae-status" data-ae-status role="status" aria-live="polite"></span>
    </div>
  </div>`;
}

async function decodeAvatarFile(file) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      try { return await createImageBitmap(file); } catch { /* 继续走 Image 回退 */ }
    }
  }
  return await new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("图片读取失败，请换一张")); };
    img.src = url;
  });
}

async function prepareAvatarFile(file) {
  if (!file.type.startsWith("image/")) throw new Error("请选择图片文件");
  if (file.size > 8 * 1024 * 1024) throw new Error("图片超过 8MB，请换一张");
  const bitmap = await decodeAvatarFile(file);
  const width = bitmap.width || bitmap.naturalWidth;
  const height = bitmap.height || bitmap.naturalHeight;
  if (!width || !height) throw new Error("图片读取失败，请换一张");

  const side = Math.min(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = 200;
  canvas.height = 200;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器无法处理这张图片");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (width - side) / 2, (height - side) / 2, side, side, 0, 0, 200, 200);
  bitmap.close?.();

  for (const [type, quality] of [["image/webp", 0.78], ["image/jpeg", 0.72], ["image/jpeg", 0.55]]) {
    const data = canvas.toDataURL(type, quality);
    if (data.startsWith("data:image/") && data.length <= 58000) return data;
  }
  throw new Error("图片压缩后仍然过大，请换一张更简单的图片");
}

function bindAvatarEditor(root, fallbackName = "") {
  const editor = root.querySelector("[data-avatar-editor]");
  if (!editor || editor.dataset.bound) return;
  editor.dataset.bound = "1";
  const hidden = editor.querySelector('input[name="avatar"]');
  const preview = editor.querySelector("[data-ae-preview]");
  const source = editor.querySelector("[data-ae-source]");
  const status = editor.querySelector("[data-ae-status]");
  const uploadLabel = editor.querySelector("[data-ae-upload-label]");
  const fileInput = editor.querySelector("[data-ae-file]");
  const nameInput = root.querySelector('[name="displayName"]');
  let current = hidden.value || initialAvatarValue(nameInput?.value || fallbackName);

  const paint = () => {
    const name = nameInput?.value.trim() || fallbackName;
    if (current.startsWith("initial:")) current = initialAvatarValue(name);
    const parsed = parseAvatar(current, name);
    hidden.value = current;
    preview.innerHTML = avatarHtml(name, { size: 84, cls: "avatar-xl", avatar: current });
    source.textContent = parsed.kind === "preset"
      ? `当前 · 头像库「${parsed.preset.label}」`
      : parsed.kind === "upload" ? "当前 · 上传的图片" : "当前 · 昵称首字";
    uploadLabel.textContent = parsed.kind === "upload" ? "重新上传" : "上传图片";
    editor.querySelectorAll(".ae-tile").forEach((tile) => {
      const on = tile.hasAttribute("data-initial")
        ? parsed.kind === "initial"
        : parsed.kind === "preset" && tile.dataset.preset === parsed.preset.key;
      tile.classList.toggle("on", on);
      tile.setAttribute("aria-checked", String(on));
    });
  };

  editor.querySelector("[data-initial]").addEventListener("click", () => {
    current = initialAvatarValue(nameInput?.value.trim() || fallbackName);
    status.textContent = "";
    paint();
  });
  editor.querySelectorAll("[data-preset]").forEach((tile) => {
    tile.addEventListener("click", () => {
      current = `preset:${tile.dataset.preset}`;
      status.textContent = "";
      paint();
    });
  });

  const uploadButton = editor.querySelector("[data-ae-upload]");
  uploadButton.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    status.textContent = "正在处理图片…";
    status.classList.remove("is-error");
    uploadButton.disabled = true;
    try {
      current = await prepareAvatarFile(file);
      status.textContent = "图片已裁成方形，保存后生效";
      paint();
    } catch (err) {
      status.textContent = err.message;
      status.classList.add("is-error");
    } finally {
      uploadButton.disabled = false;
      fileInput.value = "";
    }
  });

  if (nameInput) {
    nameInput.addEventListener("input", () => {
      if (current.startsWith("initial:")) current = initialAvatarValue(nameInput.value.trim() || fallbackName);
      paint();
    });
  }
  paint();
}

function avatarValue(root) {
  return root.querySelector("[data-avatar-editor] input[name='avatar']")?.value || "";
}

function openEditProfile(ctx) {
  const u = ctx.user;
  const dlg = modalShell(
    "编辑资料",
    `<form id="pf-form">
      ${avatarEditorHtml(u)}
      <div class="field"><label>昵称</label><input class="input" name="displayName" value="${escapeHtml(u.displayName)}" maxlength="20" required /></div>
      <div class="field"><label>班级</label><input class="input" name="className" value="${escapeHtml(u.className || "")}" maxlength="30" /></div>
      <div class="field"><label>个性签名</label><input class="input" name="bio" value="${escapeHtml(u.bio || "")}" maxlength="120" placeholder="一句话介绍自己" /></div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-cancel>取消</button>
        <button class="btn" type="submit">保存</button></div>
    </form>`
  );
  bindAvatarEditor(dlg, u.displayName);
  dlg.querySelector("[data-cancel]").addEventListener("click", () => dlg.close());
  dlg.querySelector("#pf-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "保存中…";
    try {
      const payload = Object.fromEntries(new FormData(e.target));
      payload.avatar = avatarValue(dlg);
      const res = await auth.updateMe(payload);
      ctx.setUser(res.user);
      toast("资料已更新", "success");
      dlg.close();
      ctx.refresh();
    } catch (err) {
      toast(err.message, "error");
      btn.disabled = false;
      btn.textContent = "保存";
    }
  });
}

export function openAvatarStudio(ctx) {
  const u = ctx.user;
  const dlg = modalShell(
    "更换头像",
    `<form id="av-form">
      ${avatarEditorHtml(u)}
      <p class="ae-foot">头像会出现在账号菜单、个人主页、评论、排行榜和作业提交里。</p>
      <div class="modal-foot">
        <button type="button" class="btn ghost" data-cancel>取消</button>
        <button class="btn" type="submit">保存头像</button>
      </div>
    </form>`
  );
  bindAvatarEditor(dlg, u.displayName);
  dlg.querySelector("[data-cancel]").addEventListener("click", () => dlg.close());
  dlg.querySelector("#av-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "保存中…";
    try {
      const res = await auth.updateMe({ avatar: avatarValue(dlg) });
      ctx.setUser(res.user);
      toast("头像已更新", "success");
      dlg.close();
      ctx.refresh();
    } catch (err) {
      toast(err.message, "error");
      btn.disabled = false;
      btn.textContent = "保存头像";
    }
  });
}

export function openChangePassword(ctx) {
  const dlg = modalShell(
    "修改密码",
    `<form id="pwd-form">
      <div class="field"><label>原密码</label><input class="input" type="password" name="oldPassword" required autocomplete="current-password" /></div>
      <div class="field"><label>新密码</label><input class="input" type="password" name="newPassword" required minlength="6" autocomplete="new-password" placeholder="至少 6 位" /></div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-cancel>取消</button>
        <button class="btn" type="submit">确认修改</button></div>
    </form>`
  );
  dlg.querySelector("[data-cancel]").addEventListener("click", () => dlg.close());
  dlg.querySelector("#pwd-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "修改中…";
    try {
      await auth.password(Object.fromEntries(new FormData(e.target)));
      toast("密码已修改，其他设备已退出登录", "success");
      dlg.close();
    } catch (err) {
      toast(err.message, "error");
      btn.disabled = false;
      btn.textContent = "确认修改";
    }
  });
}
