import { social, auth } from "../api.js";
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
  AVATAR_THEMES,
  AVATAR_GLYPHS,
  composeAvatar,
  parseAvatar,
} from "../ui.js";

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

  const { stats, badges, history, heat } = await social.profile();
  const user = ctx.user;

  const heatMap = new Map(heat.map((h) => [h.day, h.seconds]));
  const days = [];
  for (let i = 27; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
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
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn outline" id="edit-profile">${icon("edit", 17)} 编辑资料</button>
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

  view.querySelector("#edit-profile").addEventListener("click", () => openEditProfile(ctx));
  view.querySelector("#change-pwd").addEventListener("click", () => openChangePassword(ctx));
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
  const value = composeAvatar(parsed.theme.key, parsed.glyph);
  return `<div class="avatar-editor" data-avatar-editor>
    <input type="hidden" name="avatar" value="${escapeHtml(value)}" />
    <div class="ae-preview" data-ae-preview>${avatarHtml(user.displayName, {
      size: 72,
      cls: "avatar-xl",
      avatar: value,
    })}</div>
    <div class="ae-controls">
      <span class="ae-label">底色 <small>选一个，全站同步</small></span>
      <div class="ae-swatches" role="radiogroup" aria-label="头像底色">
        ${AVATAR_THEMES.map(
          (t) => `<button type="button" class="ae-swatch" data-theme="${t.key}" style="background:${t.bg};color:${t.ink}"
            role="radio" aria-checked="${t.key === parsed.theme.key}" aria-label="${t.label}" title="${t.label}">
            ${icon("check", 13)}
          </button>`
        ).join("")}
      </div>
      <label class="ae-label" for="ae-glyph">字符或表情 <small>最多 2 个，留空就用昵称首字</small></label>
      <input class="input ae-glyph" id="ae-glyph" maxlength="2" value="${escapeHtml(parsed.glyph)}"
        placeholder="例如 🌱" autocomplete="off" />
      <div class="ae-quick" aria-label="快捷字符">
        ${AVATAR_GLYPHS.map(
          (g) => `<button type="button" class="ae-quick-btn ${g === parsed.glyph ? "on" : ""}" data-glyph="${escapeHtml(
            g
          )}" aria-pressed="${g === parsed.glyph}">${g || "首字"}</button>`
        ).join("")}
      </div>
    </div>
  </div>`;
}

function bindAvatarEditor(root, fallbackName = "") {
  const editor = root.querySelector("[data-avatar-editor]");
  if (!editor || editor.dataset.bound) return;
  editor.dataset.bound = "1";
  const hidden = editor.querySelector('input[name="avatar"]');
  const preview = editor.querySelector("[data-ae-preview]");
  const glyphInput = editor.querySelector(".ae-glyph");
  const nameInput = root.querySelector('[name="displayName"]');
  let theme = parseAvatar(hidden.value, nameInput?.value || fallbackName).theme.key;
  let glyph = parseAvatar(hidden.value, nameInput?.value || fallbackName).glyph;

  const paint = () => {
    const name = nameInput?.value || fallbackName;
    hidden.value = composeAvatar(theme, glyph);
    preview.innerHTML = avatarHtml(name, { size: 72, cls: "avatar-xl", avatar: hidden.value });
    editor.querySelectorAll(".ae-swatch").forEach((btn) => {
      const on = btn.dataset.theme === theme;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-checked", String(on));
    });
    editor.querySelectorAll(".ae-quick-btn").forEach((btn) => {
      const on = (btn.dataset.glyph || "") === glyph;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
    });
  };

  editor.querySelectorAll(".ae-swatch").forEach((btn) => {
    btn.addEventListener("click", () => {
      theme = btn.dataset.theme;
      paint();
    });
  });
  editor.querySelectorAll(".ae-quick-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      glyph = btn.dataset.glyph || "";
      glyphInput.value = glyph;
      paint();
    });
  });
  glyphInput.addEventListener("input", () => {
    glyph = [...glyphInput.value].slice(0, 2).join("");
    if ([...glyphInput.value].length > 2) glyphInput.value = glyph;
    paint();
  });
  if (nameInput) nameInput.addEventListener("input", paint);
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
