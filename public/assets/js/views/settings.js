import { auth, me, social } from "../api.js";
import { icon, escapeHtml, toast, confirmDialog, formDialog, roleLabel, timeAgo, formatDate, avatarHtml } from "../ui.js";
import { openChangePassword, openAvatarStudio } from "./profile.js";
import { mountTabs, mountSwitch, mountRangeSlider } from "../glass.js";

const GOAL_MAX = 900;
const GOAL_STEP = 30;

function weekMinutes(heat) {
  const since = Date.now() - 6 * 86400000;
  return Math.round(
    (heat || [])
      .filter((h) => new Date(h.day + "T00:00:00").getTime() >= new Date(since).setHours(0, 0, 0, 0))
      .reduce((sum, h) => sum + (h.seconds || 0), 0) / 60
  );
}

function segmented(key, current, options, label) {
  return `<div class="glass-tabs-host set-seg-host" data-seg="${key}" data-seg-label="${escapeHtml(label || key)}">
    <div class="segmented set-seg" role="radiogroup" aria-label="${escapeHtml(label || key)}">
      ${options
        .map(
          (o) => `<button type="button" role="radio" data-value="${o.value}" aria-checked="${
            current === o.value
          }" class="${current === o.value ? "active" : ""}">${
            o.icon ? icon(o.icon, 15) : ""
          }<span>${o.label}</span></button>`
        )
        .join("")}
    </div>
  </div>`;
}

function switchRow(key, title, desc, checked) {
  return `<div class="set-row set-switch-row" data-switch-row="${key}" data-switch-title="${escapeHtml(title)}" data-switch-desc="${escapeHtml(desc)}">
    <div class="copy"><b>${title}</b><span>${desc}</span></div>
    <label class="switch">
      <input type="checkbox" data-pref="${key}" ${checked ? "checked" : ""} aria-label="${title}" />
      <span class="track" aria-hidden="true"></span>
      <span class="thumb" aria-hidden="true"></span>
    </label>
  </div>`;
}

export async function renderSettings(view, ctx) {
  view.innerHTML = `<div class="skeleton" style="height:320px;border-radius:24px"></div>`;
  const prefs = { ...ctx.prefs };
  const user = ctx.user;

  const [profile, tokenData, oauth] = await Promise.all([
    social.profile().catch(() => ({ heat: [] })),
    me.apiTokens().catch(() => ({ items: [], max: 5 })),
    auth.oauth().catch(() => null),
  ]);
  const week = weekMinutes(profile.heat);
  const tokens = tokenData.items || [];
  const tokenMax = tokenData.max || 5;
  const oauthNotice = new URLSearchParams(location.hash.split("?")[1] || "").get("oauth");
  if (oauthNotice) history.replaceState(null, "", "#/settings");

  const sections = [
    { key: "appearance", label: "外观与操作", icon: "palette" },
    { key: "focus", label: "学习提醒", icon: "clock" },
    { key: "privacy", label: "隐私", icon: "shield" },
    { key: "dev", label: "开发者 API", icon: "code" },
    { key: "data", label: "数据", icon: "folder" },
    { key: "account", label: "账号", icon: "user" },
  ];

  view.innerHTML = `
  <div class="settings-head">
    <div>
      <h1 class="page-title">设置</h1>
      <p class="page-sub">外观、提醒和数据都跟着账号走，换台电脑登录还是这一套。</p>
    </div>
    <span class="spacer"></span>
    <span class="save-pill" id="save-pill" role="status" aria-live="polite">${icon("check", 13)} 已同步</span>
  </div>

  <div class="settings-layout">
    <nav class="settings-side" aria-label="设置分区" role="radiogroup">
      <span class="side-glider" data-side-glider aria-hidden="true"></span>
      ${sections
        .map(
          (s, i) =>
            `<button type="button" role="radio" aria-checked="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-jump="${s.key}" ${
              i === 0 ? 'aria-current="true"' : ""
            }>${icon(s.icon, 17)}<span>${s.label}</span></button>`
        )
        .join("")}
    </nav>

    <div class="settings-main">
      <section class="set-card" id="s-appearance" data-section="appearance">
        <div class="set-head">
          <h2>外观与操作</h2>
          <p>先让界面顺手，再谈别的。</p>
        </div>
        <div class="set-row">
          <div class="copy"><b>主题</b><span>“跟随系统”会随设备的深色模式自动切换，晚上打开不刺眼。</span></div>
          <div class="set-ctl">
            ${segmented("theme", prefs.theme, [
              { value: "light", label: "浅色", icon: "sun" },
              { value: "dark", label: "深色", icon: "moon" },
              { value: "system", label: "跟随系统", icon: "monitor" },
            ], "主题")}
          </div>
        </div>
        <div class="set-row">
          <div class="copy"><b>头像</b><span>从头像库挑一枚插画，或上传自己的图片。评论、排行榜和账号菜单都会同步。</span></div>
          <div class="set-ctl">
            <div class="avatar-setting">
              ${avatarHtml(user.displayName, { size: 38, avatar: user.avatar })}
              <button class="btn sm outline" id="avatar-open">更换头像</button>
            </div>
          </div>
        </div>
        <div class="set-row">
          <div class="copy"><b>列表密度</b><span>紧凑模式收紧卡片与列表的留白，一屏能看到更多课件。</span></div>
          <div class="set-ctl">
            ${segmented("density", prefs.density, [
              { value: "comfortable", label: "舒适" },
              { value: "compact", label: "紧凑" },
            ], "列表密度")}
          </div>
        </div>
      </section>

      <section class="set-card" id="s-focus" data-section="focus">
        <div class="set-head">
          <h2>学习提醒</h2>
          <p>给自己一个能完成的目标，别让提醒变成噪音。</p>
        </div>
        <div class="goal-block">
          <div class="copy">
            <b>每周学习目标</b>
            <span>按分钟计。目标只影响这里和个人中心的进度条，不参与排名。</span>
          </div>
          <div class="goal-line">
            <span id="goal-out">${prefs.weeklyGoal ? `${prefs.weeklyGoal} 分钟 / 周` : "不设目标"}</span>
            <span id="goal-week">本周已学习 ${week} 分钟</span>
          </div>
          <div class="goal-slider-host" data-goal-slider>
            <input class="range" id="goal-range" type="range" min="0" max="${GOAL_MAX}" step="${GOAL_STEP}"
              value="${prefs.weeklyGoal}" aria-label="每周学习目标（分钟）"
              style="--fill:${(prefs.weeklyGoal / GOAL_MAX) * 100}%" />
          </div>
          <div class="goal-hint" id="goal-hint">${goalHint(prefs.weeklyGoal, week)}</div>
        </div>
        ${switchRow(
          "dueReminder",
          "任务截止提醒",
          "有任务在 24 小时内截止时，首页顶部会给出提示，并列出最近的标题。",
          prefs.dueReminder
        )}
      </section>

      <section class="set-card" id="s-privacy" data-section="privacy">
        <div class="set-head">
          <h2>隐私</h2>
          <p>控制别人在学习榜上能看到多少。作业与成绩不受影响。</p>
        </div>
        ${switchRow(
          "anonymousBoard",
          "榜单匿名",
          "学习榜里显示为“匿名同学”。老师批改作业、发公告仍用你的真实姓名。",
          prefs.anonymousBoard
        )}
        ${switchRow("hideClass", "隐藏班级", "学习榜不再显示你所在班级，名字照常显示。", prefs.hideClass)}
      </section>

      <section class="set-card" id="s-dev" data-section="dev">
        <div class="set-head">
          <h2>开发者 API</h2>
          <p>给脚本或 AI 客户端的 Bearer 令牌，权限跟随你的账号角色：${tokenScope(user.role)}</p>
        </div>
        <div class="token-panel">
          <div class="set-row">
            <div class="copy"><b>我的令牌</b><span>最多 ${tokenMax} 枚同时有效，超出需要先撤销。<span id="token-count">${tokens.length} / ${tokenMax}</span> 枚在用。令牌只在生成时完整显示一次。</span></div>
            <div class="set-ctl">
              <button class="btn sm" id="new-token">${icon("plus", 15)} 生成令牌</button>
            </div>
          </div>
          <div id="token-new" class="token-new" hidden>
            <div class="token-new-head"><b>令牌已生成</b><span>关闭后无法再次查看，请现在复制</span></div>
            <div class="token-value"><code id="token-value"></code><button class="btn sm" id="token-copy">复制</button></div>
            <p class="token-tip">请求时带上 <code>Authorization: Bearer &lt;令牌&gt;</code>。令牌不能登录网页、修改密码或进入管理后台。</p>
            <div class="connector" id="token-connector" hidden>
              <div class="connector-head">
                <div class="connector-icon">${icon("link", 16)}</div>
                <div class="connector-title"><b>让 AI 帮你接上 MCP</b><span>把下面这段发给 Claude Desktop、Cursor 或其他支持 MCP 的 AI。</span></div>
                <a class="link-more" href="https://github.com/KJLLin/cloudclass/blob/main/docs/MCP-SETUP.md" target="_blank" rel="noopener">配置方法 ${icon("chevron", 13)}</a>
              </div>
              <div class="connector-prompt">
                <pre class="connector-text" id="token-prompt"></pre>
                <button class="btn tonal connector-copy" id="token-prompt-copy" type="button">
                  <span class="copy-label">${icon("copy", 15)} 复制提示词</span>
                  <span class="copy-done">${icon("check", 15)} 已复制</span>
                </button>
              </div>
              <div class="connector-foot">${icon("shield", 13)} 令牌只用于本机 MCP 配置，别提交到 Git 或发到公开群聊。</div>
            </div>
          </div>
          <div class="token-list">
            ${
              tokens.length
                ? tokens.map(tokenRow).join("")
                : `<div class="mini-empty">还没有令牌。生成一枚后，脚本或 AI 就能通过 <code>/api/v1</code> 读取和上传资源。</div>`
            }
          </div>
          <div class="api-foot">
            <span>接口基址 <code>${location.origin}/api/v1</code></span>
            <a class="link-more" href="https://github.com/KJLLin/cloudclass/blob/main/docs/API.md" target="_blank" rel="noopener">API 文档 ${icon("chevron", 13)}</a>
          </div>
        </div>
      </section>

      <section class="set-card" id="s-data" data-section="data">
        <div class="set-head">
          <h2>数据</h2>
          <p>你的学习记录归你所有，随时能带走，也能清掉。</p>
        </div>
        <div class="set-row">
          <div class="copy"><b>导出我的数据</b><span>下载一个 JSON：账号资料、学习记录、作业与评分、点赞、评论、发布过的资源。</span></div>
          <div class="set-ctl">
            <button class="btn outline" id="export-data">${icon("download", 16)} 下载 JSON</button>
          </div>
        </div>
        <div class="set-row">
          <div class="copy"><b>离线缓存</b><span id="cache-usage">统计本地缓存占用…</span></div>
          <div class="set-ctl">
            <button class="btn outline" id="clear-site-cache">${icon("trash", 16)} 清空缓存</button>
          </div>
        </div>
        <div class="set-row">
          <div class="copy"><b>清空学习记录</b><span>学习时长、热力图、连续天数会归零；积分、作业成绩和已发布资源保留。清空后无法恢复。</span></div>
          <div class="set-ctl">
            <button class="btn danger" id="clear-activity">${icon("trash", 16)} 清空记录</button>
          </div>
        </div>
      </section>

      <section class="set-card" id="s-account" data-section="account">
        <div class="set-head">
          <h2>账号</h2>
          <p>登录信息与安全相关的操作。</p>
        </div>
        <div class="acct-grid">
          <div><span>账号</span><b>${escapeHtml(user.username)}</b></div>
          <div><span>姓名</span><b>${escapeHtml(user.displayName)}</b></div>
          <div><span>角色</span><b>${roleLabel(user.role)}</b></div>
          <div><span>班级</span><b>${escapeHtml(user.className || "未设置")}</b></div>
          <div><span>加入时间</span><b>${formatDate(user.createdAt)}（${timeAgo(user.createdAt)}）</b></div>
        </div>
        ${oauthRow(oauth)}
        <div class="set-row">
          <div class="copy"><b>修改密码</b><span>改完会退出其他设备上的登录，这台设备保持在线。</span></div>
          <div class="set-ctl">
            <button class="btn outline" id="change-pwd">${icon("lock", 16)} 修改密码</button>
          </div>
        </div>
        <div class="set-row">
          <div class="copy"><b>退出登录</b><span>在这台设备上结束当前会话。</span></div>
          <div class="set-ctl">
            <button class="btn ghost" id="logout">${icon("logout", 16)} 退出登录</button>
          </div>
        </div>
      </section>
    </div>
  </div>`;

  bindSettings(view, ctx, prefs, week);
  bindTokenPanel(view, ctx, tokenMax);
  if (oauthNotice === "bound") toast("GitHub 账号已绑定", "success");
  if (oauthNotice === "conflict") toast("这个 GitHub 账号已绑定其他账号，请先解绑", "error");
}

function oauthRow(status) {
  if (!status) return "";
  let desc;
  let ctl;
  if (!status.enabled) {
    desc = "管理员还没有开放 GitHub 登录。开放后可以在这里绑定，登录页也会多一个入口。";
    ctl = `<span class="tag">未开放</span>`;
  } else if (!status.configured) {
    desc = "站点已经开启入口，但还缺 OAuth 应用配置，暂时不能绑定。请联系管理员。";
    ctl = `<span class="tag amber">待配置</span>`;
  } else if (status.account) {
    desc = `已绑定 <b>@${escapeHtml(status.account.login)}</b>，之后可以直接用 GitHub 登录这个账号。`;
    ctl = `<button class="btn outline" id="oauth-unbind">解除绑定</button>`;
  } else {
    desc = "绑定后可以用 GitHub 一键登录；首次绑定会跳到 GitHub 授权页。";
    ctl = `<button class="btn outline" id="oauth-bind">绑定 GitHub</button>`;
  }
  return `<div class="set-row">
    <div class="copy"><b>GitHub 账号</b><span>${desc}</span></div>
    <div class="set-ctl">${ctl}</div>
  </div>`;
}

function tokenScope(role) {
  if (role === "admin") return "管理员令牌与账号同权，可改任意资源，只放在可信脚本里。";
  if (role === "teacher") return "教师令牌可读取、上传、修改和删除自己发布的资源。";
  return "学生令牌只能读取资源列表与详情，不能上传、修改或删除。";
}

function tokenRow(t) {
  return `<div class="token-row" data-token-row="${t.id}">
    <div class="token-main">
      <b>${escapeHtml(t.name)}</b>
      <span class="token-meta"><span>${escapeHtml(t.prefix)}</span><span>${
        timeAgo(t.createdAt) === "刚刚" ? "刚刚创建" : `创建于 ${timeAgo(t.createdAt)}`
      }</span><span>${t.lastUsedAt ? `最近使用 ${timeAgo(t.lastUsedAt)}` : "未使用"}</span></span>
    </div>
    <button class="btn text sm" style="color:var(--danger-ink)" data-revoke="${t.id}">撤销</button>
  </div>`;
}

function mcpPrompt(token) {
  return `请帮我按这份配置方法文档把云课堂接入 MCP：

https://github.com/KJLLin/cloudclass/blob/main/docs/MCP-SETUP.md

站点地址：${location.origin}
自动化令牌：${token}

请阅读文档后完成安装、客户端配置和连接验证。`;
}
function bindTokenPanel(view, ctx, tokenMax) {
  const list = view.querySelector(".token-list");
  const box = view.querySelector("#token-new");
  const code = view.querySelector("#token-value");
  const count = view.querySelector("#token-count");
  const promptEl = view.querySelector("#token-prompt");
  const connector = view.querySelector("#token-connector");
  const promptCopy = view.querySelector("#token-prompt-copy");
  let shownTokenId = "";

  const refreshCount = () => {
    count.textContent = `${list.querySelectorAll("[data-token-row]").length} / ${tokenMax}`;
  };

  function bindRevoke(row) {
    row.querySelector("[data-revoke]")?.addEventListener("click", async (e) => {
      const id = e.currentTarget.dataset.revoke;
      const yes = await confirmDialog({
        title: "撤销这枚令牌？",
        message: "使用它的脚本或 AI 会立即失去访问权限，重新生成一枚才能恢复。",
        okText: "撤销令牌",
        danger: true,
      });
      if (!yes) return;
      try {
        await me.revokeApiToken(id);
        row.remove();
        refreshCount();
        if (shownTokenId && id === shownTokenId) {
          shownTokenId = "";
          box.hidden = true;
          if (connector) connector.hidden = true;
          if (promptEl) promptEl.textContent = "";
        }
        if (!list.querySelector("[data-token-row]")) {
          list.innerHTML = `<div class="mini-empty">还没有令牌。生成一枚后，脚本或 AI 就能通过 <code>/api/v1</code> 读取和上传资源。</div>`;
        }
        toast("令牌已撤销", "success");
      } catch (err) {
        toast(err.message, "error");
      }
    });
  }

  view.querySelectorAll("[data-token-row]").forEach(bindRevoke);

  view.querySelector("#new-token").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const data = await formDialog({
      title: "生成 API 令牌",
      fields: [{ name: "name", label: "用途备注", placeholder: "例如：课件自动上传", value: "AI 自动化", required: true }],
      okText: "生成",
    });
    if (!data) return;
    const name = String(data.name || "").trim();
    if (!name) return toast("请填写用途备注", "error");
    btn.disabled = true;
    try {
      const res = await me.createApiToken({ name });
      box.hidden = false;
      shownTokenId = res.id;
      code.textContent = res.token;
      if (promptEl) promptEl.textContent = mcpPrompt(res.token);
      if (connector) connector.hidden = false;
      const empty = list.querySelector(".mini-empty");
      if (empty) empty.remove();
      const row = document.createElement("div");
      row.className = "token-row";
      row.dataset.tokenRow = res.id;
      row.innerHTML = `<div class="token-main"><b>${escapeHtml(res.name)}</b>
        <span class="token-meta"><span>${escapeHtml(res.prefix)}</span><span>刚刚创建</span><span>未使用</span></span></div>
        <button class="btn text sm" style="color:var(--danger-ink)" data-revoke="${res.id}">撤销</button>`;
      list.prepend(row);
      bindRevoke(row);
      refreshCount();
      toast("令牌已生成", "success");
      box.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (err) {
      toast(err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

  view.querySelector("#token-copy").addEventListener("click", async () => {
    const text = code.textContent;
    try {
      await navigator.clipboard.writeText(text);
      toast("已复制，请存到安全的地方", "success");
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      toast("已选中，请按 Ctrl/Cmd + C", "info");
    }
  });

  promptCopy?.addEventListener("click", async () => {
    const text = promptEl?.textContent || "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      promptCopy.classList.add("is-copied");
      setTimeout(() => promptCopy.classList.remove("is-copied"), 1800);
      toast("MCP 提示词已复制", "success");
    } catch {
      const range = document.createRange();
      range.selectNodeContents(promptEl);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      toast("已选中提示词，请按 Ctrl/Cmd + C", "info");
    }
  });
}

function goalHint(goal, week) {
  if (!goal) return "不设目标也可以，进度条只在你设了目标后才出现。";
  if (week >= goal) return `本周目标已达成，多学了 ${week - goal} 分钟。`;
  const left = goal - week;
  return `还差 ${left} 分钟，平均每天 ${Math.ceil(left / Math.max(1, 7 - new Date().getDay()))} 分钟就够。`;
}

function bindSettings(view, ctx, prefs, week) {
  const pill = view.querySelector("#save-pill");
  let pillTimer = null;

  function setPill(state, text) {
    clearTimeout(pillTimer);
    pill.className = "save-pill" + (state ? " " + state : "");
    pill.innerHTML = `${icon(state === "err" ? "info" : state === "busy" ? "clock" : "check", 13)} ${text}`;
    if (state === "ok") {
      pillTimer = setTimeout(() => setPill("", "已同步"), 2400);
    }
  }

  async function persist(patch) {
    setPill("busy", "保存中…");
    try {
      await ctx.savePrefs(patch);
      setPill("ok", "已保存");
    } catch {
      setPill("err", "未保存");
      syncControls();
    }
  }

  // 玻璃控件句柄（就绪后由它们同步状态）
  const segHandles = {};
  const switchHandles = {};

  function syncControls() {
    const current = ctx.prefs;
    view.querySelectorAll("[data-seg]").forEach((seg) => {
      const key = seg.dataset.seg;
      segHandles[key]?.setValue(current[key]);
      seg.querySelectorAll("button[data-value]").forEach((btn) => {
        const on = btn.dataset.value === current[key];
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-checked", String(on));
        btn.setAttribute("tabindex", on ? "0" : "-1");
      });
    });
    view.querySelectorAll("[data-pref]").forEach((input) => {
      const key = input.dataset.pref;
      input.checked = Boolean(current[key]);
    });
    Object.entries(switchHandles).forEach(([key, h]) => h.update({ checked: Boolean(current[key]) }));
  }

  view.querySelectorAll("[data-seg]").forEach((seg) => {
    const key = seg.dataset.seg;
    seg.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-value]");
      if (!btn || !seg.contains(btn)) return;
      const value = btn.dataset.value;
      if (prefs[key] === value) return;
      prefs[key] = value;
      seg.querySelectorAll("button[data-value]").forEach((b) => {
        const on = b === btn;
        b.classList.toggle("active", on);
        b.setAttribute("aria-checked", String(on));
        b.setAttribute("tabindex", on ? "0" : "-1");
      });
      persist({ [key]: value });
    });
    seg.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const buttons = [...seg.querySelectorAll("button[data-value]")];
      const idx = buttons.indexOf(document.activeElement);
      if (idx === -1) return;
      e.preventDefault();
      const next = buttons[(idx + (e.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length];
      next.focus();
      next.click();
    });
  });

  view.querySelectorAll("[data-pref]").forEach((input) => {
    input.addEventListener("change", () => {
      const key = input.dataset.pref;
      const value = input.checked;
      prefs[key] = value;
      persist({ [key]: value });
    });
  });

  /* 分段切换 → 液态玻璃 GlassTabs（原生按钮是未就绪时的回退） */
  view.querySelectorAll(".set-seg-host").forEach((host) => {
    const key = host.dataset.seg;
    const options = [...host.querySelectorAll("button[data-value]")].map((b) => ({
      value: b.dataset.value,
      label: b.querySelector("span")?.textContent?.trim() || b.textContent.trim(),
      icon: b.querySelector("svg")?.outerHTML || undefined,
    }));
    segHandles[key] = mountTabs(host, {
      options,
      value: prefs[key],
      size: "md",
      ariaLabel: host.dataset.segLabel || key,
      onChange: (v) => {
        if (prefs[key] === v) return;
        prefs[key] = v;
        persist({ [key]: v });
      },
    });
  });

  /* 开关行 → 液态玻璃 Switch（带标题与说明，整行可点） */
  view.querySelectorAll("[data-switch-row]").forEach((row) => {
    const key = row.dataset.switchRow;
    if (!switchHandles[key]) {
      switchHandles[key] = mountSwitch(row, {
        checked: Boolean(prefs[key]),
        label: row.dataset.switchTitle || "",
        description: row.dataset.switchDesc || "",
        labelSide: "left",
        size: "md",
        color: "#1967d2",
        onChange: (next) => {
          prefs[key] = next;
          persist({ [key]: next });
        },
      });
    }
  });

  const slider = view.querySelector("#goal-range");
  const out = view.querySelector("#goal-out");
  const hint = view.querySelector("#goal-hint");
  const weekLabel = view.querySelector("#goal-week");
  let goalTimer = null;

  function paintGoal(value) {
    // 玻璃滑块接管后原生 input 会被移出 DOM；这里仍同步它，作为回退与状态源
    if (slider) {
      slider.value = String(value);
      slider.style.setProperty("--fill", `${value ? (value / GOAL_MAX) * 100 : 0}%`);
    }
    out.textContent = value ? `${value} 分钟 / 周` : "不设目标";
    hint.textContent = goalHint(value, week);
    weekLabel.textContent = `本周已学习 ${week} 分钟`;
  }

  slider.addEventListener("input", () => {
    const value = Number(slider.value);
    prefs.weeklyGoal = value;
    paintGoal(value);
    clearTimeout(goalTimer);
    goalTimer = setTimeout(() => persist({ weeklyGoal: value }), 420);
  });
  slider.addEventListener("change", () => {
    clearTimeout(goalTimer);
    persist({ weeklyGoal: Number(slider.value) });
  });

  /* 每周学习目标 → 液态玻璃 RangeSlider（原生 range 是组件岛未就绪时的回退） */
  const goalHost = view.querySelector("[data-goal-slider]");
  if (goalHost) {
    mountRangeSlider(goalHost, {
      label: "每周学习目标（分钟）",
      value: prefs.weeklyGoal,
      min: 0,
      max: GOAL_MAX,
      step: GOAL_STEP,
      color: "#1967d2",
      size: "md",
      onChange: (value) => {
        const v = Math.max(0, Math.min(GOAL_MAX, Number(value) || 0));
        prefs.weeklyGoal = v;
        paintGoal(v);
        clearTimeout(goalTimer);
        goalTimer = setTimeout(() => persist({ weeklyGoal: v }), 420);
      },
    });
  }

  view.querySelector("#export-data").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const label = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = "正在打包…";
    try {
      const res = await fetch(me.exportUrl, { credentials: "same-origin" });
      if (!res.ok) throw new Error("导出失败，请稍后再试");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `cloudclass-${ctx.user.username}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast("数据已开始下载", "success");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = label;
    }
  });

  /* 离线缓存：显示占用，可一键清空（课件包、图片、整站外壳） */
  const fmtBytes = (n) => {
    if (!Number.isFinite(n) || n <= 0) return "0 B";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
  };
  const usageEl = view.querySelector("#cache-usage");
  const refreshUsage = async () => {
    if (!usageEl) return;
    let total = 0;
    let names = 0;
    let unknown = 0;
    try {
      const keys = await caches.keys();
      names = keys.length;
      for (const key of keys) {
        const cache = await caches.open(key);
        const reqs = await cache.keys();
        for (const req of reqs) {
          const res = await cache.match(req);
          const len = Number(res?.headers.get("content-length")) || 0;
          if (len) total += len;
          else unknown += 1;
        }
      }
    } catch {}
    // 部分缓存响应没带 content-length，统计不全时用浏览器给出的占用估算兜底
    if ((!total || unknown > 0) && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        if (Number(est?.usage)) total = Math.max(total, Number(est.usage));
      } catch {}
    }
    usageEl.textContent = names
      ? `已缓存约 ${fmtBytes(total)}：课件包、图片和整站外壳都在这台设备上，断网也能打开看过的内容。`
      : "还没有本地缓存。打开过的课件会自动存下来，断网也能继续用。";
  };
  refreshUsage();
  view.querySelector("#clear-site-cache").addEventListener("click", async () => {
    const yes = await confirmDialog({
      title: "清空本地缓存？",
      message: "会删掉这台设备上的课件包、图片和整站离线文件。记录与积分不受影响，但断网将无法打开页面，下次联网访问会重新缓存。",
      okText: "清空缓存",
      danger: true,
    });
    if (!yes) return;
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      // 离线详情快照也一起清掉，免得「清空了缓存却还能在断网时翻到旧内容」
      try {
        Object.keys(localStorage)
          .filter((k) => k.startsWith("cc-res-snap-v1:") || k === "cc-boot-v1")
          .forEach((k) => localStorage.removeItem(k));
      } catch {}
      // 通知 Service Worker 立刻在后台重新预缓存整站外壳，尽快恢复离线能力
      navigator.serviceWorker?.controller?.postMessage({ type: "cc-recache" });
      toast(`已清空 ${keys.length} 个缓存空间，正在后台重新缓存`, "success");
      refreshUsage();
      setTimeout(refreshUsage, 2500);
    } catch (err) {
      toast(err.message || "清空失败", "error");
    }
  });

  view.querySelector("#clear-activity").addEventListener("click", async () => {
    const okToGo = await confirmDialog({
      title: "清空学习记录？",
      message: "学习时长、热力图和连续天数会归零。积分、作业成绩和已发布资源保留，清空后无法恢复。",
      okText: "清空记录",
      danger: true,
    });
    if (!okToGo) return;
    try {
      const res = await me.clearActivity();
      toast(`已清空 ${res.deleted || 0} 条学习记录`, "success");
      ctx.refresh();
    } catch (err) {
      toast(err.message, "error");
    }
  });

  view.querySelector("#avatar-open").addEventListener("click", () => openAvatarStudio(ctx));
  view.querySelector("#oauth-bind")?.addEventListener("click", () => {
    location.href = "/api/auth/oauth/github/start?mode=bind";
  });
  view.querySelector("#oauth-unbind")?.addEventListener("click", async () => {
    const okToGo = await confirmDialog({
      title: "解除 GitHub 绑定？",
      message: "解绑后不能再用 GitHub 登录这个账号，账号密码仍然可用。",
      okText: "解除绑定",
      danger: true,
    });
    if (!okToGo) return;
    try {
      await auth.unbindOauth("github");
      toast("已解除 GitHub 绑定", "success");
      ctx.refresh();
    } catch (err) {
      toast(err.message, "error");
    }
  });
  view.querySelector("#change-pwd").addEventListener("click", () => openChangePassword(ctx));
  view.querySelector("#logout").addEventListener("click", async () => {
    const okToGo = await confirmDialog({
      title: "退出登录？",
      message: "下次需要重新输入账号密码。你的设置和学习记录都已经保存在账号里。",
      okText: "退出",
    });
    if (!okToGo) return;
    await auth.logout();
    location.hash = "";
    location.reload();
  });

  const side = view.querySelector(".settings-side");
  const sideGlider = side?.querySelector("[data-side-glider]");
  let sideActiveKey = side?.querySelector('[data-jump][aria-checked="true"]')?.dataset.jump || "";

  // 设置分区导航：单枚高亮滑块在按钮之间平移（与静态选中态同色，不用折射透镜——
  // 白色素面板上透明透镜会变成灰玻璃团并重影文字，见 liquid-glass 布局规范）。
  function placeGlider(instant = false) {
    if (!side || !sideGlider) return;
    const act = side.querySelector('[data-jump][aria-checked="true"]');
    if (!act) return;
    if (instant) sideGlider.classList.add("no-anim");
    sideGlider.style.width = `${act.offsetWidth}px`;
    sideGlider.style.height = `${act.offsetHeight}px`;
    sideGlider.style.transform = `translate3d(${act.offsetLeft}px, ${act.offsetTop}px, 0)`;
    side.classList.add("side-glide-on");
    if (instant) {
      sideGlider.getBoundingClientRect();
      requestAnimationFrame(() => sideGlider.classList.remove("no-anim"));
    }
  }

  function markSection(key) {
    if (!side || !key || key === sideActiveKey) return;
    sideActiveKey = key;
    side.querySelectorAll("[data-jump]").forEach((btn) => {
      const on = btn.dataset.jump === key;
      btn.setAttribute("aria-checked", on ? "true" : "false");
      btn.setAttribute("tabindex", on ? "0" : "-1");
      if (on) btn.setAttribute("aria-current", "true");
      else btn.removeAttribute("aria-current");
    });
    placeGlider();
  }

  if (side) {
    placeGlider(true);
    if ("ResizeObserver" in window) {
      new ResizeObserver(() => placeGlider(true)).observe(side);
    }
  }

  // 滚动监听：以视口中上部的探针线判定当前分区；点击跳转期间暂停，
  // 避免平滑滚动经过途中分区时滑块来回乱跳。
  let spyPaused = false;
  let spyScrollTimer = 0;
  let spyEndTimer = 0;
  let spyRaf = 0;
  const spyAbort = new AbortController();
  function probeSection() {
    const secs = [...view.querySelectorAll("[data-section]")];
    if (!secs.length) return;
    const doc = document.documentElement;
    if (window.innerHeight + window.scrollY >= doc.scrollHeight - 2) {
      markSection(secs[secs.length - 1].dataset.section);
      return;
    }
    const probe = window.innerHeight * 0.34;
    let key = secs[0].dataset.section;
    for (const sec of secs) {
      const r = sec.getBoundingClientRect();
      if (r.top <= probe) key = sec.dataset.section;
      else break;
    }
    markSection(key);
  }
  function endSpyPause() {
    if (!spyPaused) return;
    spyPaused = false;
    clearTimeout(spyScrollTimer);
    clearTimeout(spyEndTimer);
    probeSection();
  }
  function onSpyScroll() {
    if (!side?.isConnected) {
      spyAbort.abort();
      return;
    }
    if (spyPaused) {
      clearTimeout(spyScrollTimer);
      spyScrollTimer = setTimeout(endSpyPause, 140);
      return;
    }
    if (!spyRaf) {
      spyRaf = requestAnimationFrame(() => {
        spyRaf = 0;
        probeSection();
      });
    }
  }
  function pauseSpy() {
    spyPaused = true;
    clearTimeout(spyScrollTimer);
    clearTimeout(spyEndTimer);
    spyEndTimer = setTimeout(endSpyPause, 1600);
  }

  side?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-jump]");
    if (!btn) return;
    const key = btn.dataset.jump;
    const target = view.querySelector(`#s-${key}`);
    pauseSpy();
    markSection(key);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  });

  if (side) window.addEventListener("scroll", onSpyScroll, { passive: true, signal: spyAbort.signal });
}
