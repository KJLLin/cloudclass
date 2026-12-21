import { admin as api } from "../api.js";
import { escapeHtml, icon, toast, timeAgo, avatarHtml, confirmDialog, formDialog, roleLabel, KIND_LABELS, dayKey } from "../ui.js";
import { mountTabs, mountButton, mountSwitch, mountCheckbox } from "../glass.js";
const BRAND_TINT = "bg-[#1967d2] text-white dark:bg-[#2b7de9]";

export async function renderAdmin(view, ctx) {
  if (ctx.user.role !== "admin") {
    view.innerHTML = `<div class="empty" style="padding-top:14vh"><div class="ico">${icon("shield", 40)}</div><p>需要管理员权限</p></div>`;
    return;
  }

  let tab = ctx.params.get("tab") || "overview";
  view.innerHTML = `
    <div class="page-head">
      <div><h1 class="page-title">管理后台</h1><p class="page-sub">用户、内容与系统设置</p></div>
      <span class="spacer"></span>
      <div class="glass-tabs-host admin-tabs-host" data-admin-tabs>
        <div class="segmented" id="admin-tabs">
          <button data-tab="overview" class="${tab === "overview" ? "active" : ""}">数据概览</button>
          <button data-tab="users" class="${tab === "users" ? "active" : ""}">用户管理</button>
          <button data-tab="settings" class="${tab === "settings" ? "active" : ""}">系统设置</button>
        </div>
      </div>
    </div>
    <div id="admin-body"></div>`;

  const body = view.querySelector("#admin-body");
  view.querySelectorAll("[data-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      tab = b.dataset.tab;
      view.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("active", x === b));
      paint();
    })
  );
  const tabsHost = view.querySelector("[data-admin-tabs]");
  if (tabsHost && ["overview", "users", "settings"].includes(tab)) {
    mountTabs(tabsHost, {
      options: [
        { value: "overview", label: "数据概览" },
        { value: "users", label: "用户管理" },
        { value: "settings", label: "系统设置" },
      ],
      value: tab,
      size: "md",
      ariaLabel: "管理后台分区",
      onChange: (v) => {
        if (v === tab) return;
        tab = v;
        view.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("active", x.dataset.tab === v));
        paint();
      },
    });
  }

  async function paint() {
    body.innerHTML = `<div class="skeleton" style="height:280px;border-radius:24px"></div>`;
    if (tab === "overview") await renderOverview(body);
    else if (tab === "users") await renderUsers(body, ctx);
    else await renderSettings(body, ctx);
  }

  await paint();
}

async function renderOverview(body) {
  const data = await api.overview();
  const t = data.totals;
  const byDay = new Map(data.daily.map((d) => [d.day, d]));
  const daily = Array.from({ length: 14 }, (_, i) => {
    const d = dayKey(-(13 - i));
    const hit = byDay.get(d);
    return { day: d, actions: hit?.actions || 0, minutes: hit?.minutes || 0 };
  });
  const max = Math.max(1, ...daily.map((d) => d.actions));
  const hasData = daily.some((d) => d.actions > 0);
  body.innerHTML = `
    <div class="metric-strip">
      <div><b>${t.users}</b><span>注册用户</span></div>
      <div><b>${t.resources}</b><span>教学资源</span></div>
      <div><b>${t.submissions}</b><span>作业提交</span></div>
      <div><b>${t.activeUsers}</b><span>近 7 天活跃</span></div>
    </div>

    <div class="card" style="margin-top:20px">
      <h2 class="section-title" style="font-size:15px;margin-bottom:16px">近 14 天学习行为</h2>
      ${
        hasData ? "" : `<div class="chart-empty">${icon("chart", 30)}<span>最近 14 天还没有学习记录，等老师上传课件、学生打开后这里就会有曲线</span></div>`
      }
      <div class="bars" style="display:${hasData ? "flex" : "none"}">
        ${daily
          .map(
            (d) => `<div class="bar" title="${d.day}　${d.actions} 次打开　${d.minutes} 分钟">
              <div class="bar-n">${d.actions || ""}</div>
              <div class="bar-fill${d.actions ? "" : " zero"}" style="height:${d.actions ? Math.max(10, (d.actions / max) * 120) : 3}px;opacity:${d.actions ? 0.5 + (d.actions / max) * 0.5 : 1}"></div>
              <div class="bar-x">${d.day.slice(5)}</div>
            </div>`
          )
          .join("")}
      </div>
    </div>

    <div class="split" style="margin-top:20px">
      <div class="card">
        <h2 class="section-title" style="font-size:15px;margin-bottom:12px">用户构成</h2>
        ${data.byRole
          .map((r) => {
            const total = data.byRole.reduce((s, x) => s + x.n, 0) || 1;
            const pct = Math.round((r.n / total) * 100);
            return `<div style="margin-bottom:12px">
              <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:5px">
                <span>${roleLabel(r.role)}</span><span style="color:var(--ink-3);margin-left:8px">${r.n} 人</span><span style="color:var(--ink-3);margin-left:auto">${pct}%</span></div>
              <div style="height:8px;background:var(--surface-3);border-radius:99px;overflow:hidden">
                <i style="display:block;height:100%;width:${pct}%;background:var(--brand)"></i></div>
            </div>`;
          })
          .join("")}
      </div>
      <div class="card">
        <h2 class="section-title" style="font-size:15px;margin-bottom:12px">内容类型</h2>
        ${
          data.byKind.length
            ? data.byKind
                .map(
                  (k) => `<div class="meta-row"><span class="k">${KIND_LABELS[k.kind] || "其他"}</span>
            <span class="v">${k.n} 个</span></div>`
                )
                .join("")
            : `<div class="mini-empty">还没有发布任何内容</div>`
        }
      </div>
    </div>`;
}

async function renderUsers(body, ctx) {
  const { items } = await api.users();
  body.innerHTML = `
    <div class="toolbar">
      <input class="input" id="user-search" placeholder="搜索账号 / 昵称 / 班级" style="max-width:280px;height:38px" />
      <span class="toolbar-count" id="user-count">共 ${items.length} 位</span>
      <span class="spacer"></span>
      <span class="glass-btn-host" data-add-user-host><button class="btn" id="add-user">${icon("plus", 17)} 新建用户</button></span>
    </div>
    <div class="table-wrap">
      <table class="tbl users">
        <thead><tr><th>用户</th><th>角色</th><th>班级</th><th>积分</th><th>最近活跃</th><th style="text-align:right">操作</th></tr></thead>
        <tbody id="user-rows">${items.map(userRow).join("")}
          <tr id="user-empty" hidden><td colspan="6"><div class="mini-empty">没有匹配的用户</div></td></tr>
        </tbody>
      </table>
    </div>`;

  const rows = body.querySelector("#user-rows");

  body.querySelector("#user-search").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    let shown = 0;
    rows.querySelectorAll("tr[data-search]").forEach((tr) => {
      const hit = tr.dataset.search.includes(q);
      tr.style.display = hit ? "" : "none";
      if (hit) shown += 1;
    });
    const empty = rows.querySelector("#user-empty");
    if (empty) empty.hidden = shown > 0;
    const count = body.querySelector("#user-count");
    if (count) count.textContent = q ? `匹配 ${shown} / ${items.length}` : `共 ${items.length} 位`;
  });

  rows.addEventListener("change", async (e) => {
    const sel = e.target.closest("[data-role]");
    if (!sel) return;
    try {
      await api.updateUser(sel.dataset.role, { role: sel.value });
      toast("角色已更新", "success");
    } catch (err) {
      toast(err.message, "error");
    }
  });

  rows.addEventListener("click", async (e) => {
    const del = e.target.closest("[data-del-user]");
    if (del) {
      const ok = await confirmDialog({ title: "删除用户", message: "该用户的提交、评论与学习记录会一并删除，确定吗？", okText: "删除", danger: true });
      if (!ok) return;
      try {
        await api.removeUser(del.dataset.delUser);
        del.closest("tr").remove();
        toast("已删除", "success");
      } catch (err) {
        toast(err.message, "error");
      }
      return;
    }
    const toggle = e.target.closest("[data-toggle-user]");
    if (toggle) {
      const active = toggle.dataset.active === "1";
      try {
        await api.updateUser(toggle.dataset.toggleUser, { isActive: !active });
        toast(active ? "已停用" : "已启用", "success");
        toggle.dataset.active = active ? "0" : "1";
        toggle.textContent = active ? "启用" : "停用";
      } catch (err) {
        toast(err.message, "error");
      }
      return;
    }
    const reset = e.target.closest("[data-reset-user]");
    if (reset) {
      const name = reset.closest("tr").querySelector(".cell-user b, .cell-user div div")?.textContent || "该用户";
      const data = await formDialog({
        title: "重置密码",
        fields: [{
          name: "password", type: "password", label: `为「${name}」设置新密码`, placeholder: "至少 6 位",
          required: true, minLength: 6, autocomplete: "new-password", hint: "重置后请把新密码告诉本人，旧密码立即失效",
        }],
        okText: "重置",
      });
      if (!data) return;
      try {
        await api.updateUser(reset.dataset.resetUser, { password: data.password });
        toast("密码已重置", "success");
      } catch (err) {
        toast(err.message, "error");
      }
    }
  });

  const openNewUser = () => {
    const dlg = document.createElement("dialog");
    dlg.className = "modal";
    dlg.innerHTML = `<div class="modal-inner">
      <div class="modal-head"><h3>新建用户</h3><span class="spacer"></span>
        <button type="button" class="icon-btn modal-x" data-cancel aria-label="关闭">${icon("close", 18)}</button></div>
      <form id="nu-form">
        <div class="field"><label>账号</label><input class="input" name="username" required placeholder="3-20 位字母数字" /></div>
        <div class="field"><label>昵称</label><input class="input" name="displayName" required /></div>
        <div class="field"><label>初始密码</label><input class="input" name="password" required placeholder="至少 6 位" /></div>
        <div class="form-row" style="gap:12px">
          <div class="field"><label>角色</label>
            <select class="select" name="role" style="width:100%;height:44px;border-radius:14px">
              <option value="student">学生</option><option value="teacher">教师</option><option value="admin">管理员</option>
            </select></div>
          <div class="field"><label>班级</label><input class="input" name="className" /></div>
        </div>
        <div class="modal-foot"><button type="button" class="btn ghost" data-cancel>取消</button>
          <button class="btn" type="submit">创建</button></div>
      </form></div>`;
    document.body.appendChild(dlg);
    dlg.showModal();
    dlg.querySelectorAll("[data-cancel]").forEach((b) => b.addEventListener("click", () => dlg.close()));
    dlg.addEventListener("close", () => setTimeout(() => dlg.remove(), 60));
    const nuForm = dlg.querySelector("#nu-form");
    const nuBtn = nuForm.querySelector('button[type="submit"]');
    let nuBusy = false;
    nuForm.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (nuBusy) return;
      nuBusy = true;
      const prev = nuBtn?.textContent || "创建";
      if (nuBtn) {
        nuBtn.disabled = true;
        nuBtn.textContent = "正在创建…";
      }
      try {
        await api.createUser(Object.fromEntries(new FormData(ev.target)));
        toast("用户已创建", "success");
        dlg.close();
        renderUsers(body, ctx);
      } catch (err) {
        toast(err.message, "error");
        nuBusy = false;
        if (nuBtn) {
          nuBtn.disabled = false;
          nuBtn.textContent = prev;
        }
      }
    });
  };
  body.querySelector("#add-user")?.addEventListener("click", openNewUser);
  const addHost = body.querySelector("[data-add-user-host]");
  if (addHost) {
    mountButton(addHost, {
      label: "新建用户",
      icon: icon("plus", 17),
      iconPosition: "start",
      material: "tinted",
      size: "md",
      className: BRAND_TINT,
      onClick: openNewUser,
    });
  }
}

function userRow(u) {
  const search = `${u.username} ${u.displayName} ${u.className}`.toLowerCase();
  return `<tr data-search="${escapeHtml(search)}">
    <td><div class="cell-user">${avatarHtml(u.displayName, { size: 30, avatar: u.avatar })}
      <div><div style="font-weight:500">${escapeHtml(u.displayName)}</div>
      <div style="font-size:11px;color:var(--ink-3)">@${escapeHtml(u.username)}</div></div></div></td>
    <td><select class="select" data-role="${u.id}" style="height:30px;font-size:12px">
      ${["student", "teacher", "admin"].map((r) => `<option value="${r}" ${u.role === r ? "selected" : ""}>${roleLabel(r)}</option>`).join("")}
    </select></td>
    <td>${escapeHtml(u.className || "—")}</td>
    <td>${u.points}</td>
    <td style="color:var(--ink-3);font-size:12px">${u.lastSeenAt ? timeAgo(u.lastSeenAt) : "从未"}</td>
    <td style="text-align:right;white-space:nowrap">
      <button class="btn text sm" data-toggle-user="${u.id}" data-active="${u.isActive ? "1" : "0"}">${u.isActive ? "停用" : "启用"}</button>
      <button class="btn text sm" data-reset-user="${u.id}">重置密码</button>
      <button class="btn text sm" style="color:var(--danger-ink)" data-del-user="${u.id}">删除</button>
    </td>
  </tr>`;
}

const GUEST_PAGE_OPTIONS = [
  { key: "home", label: "首页概览", hint: "学校数据、最新资源和全校公告" },
  { key: "library", label: "资源库", hint: "仅公开资源，可搜索筛选；不能上传或打开学习" },
  { key: "leaderboard", label: "排行榜", hint: "只显示匿名同学与积分，不显示班级和真实姓名" },
  { key: "announcements", label: "公告", hint: "只展示全校公告，班级公告不对外" },
];

async function renderSettings(body, ctx) {
  const { settings } = await api.settings();
  const installed = (() => {
    const d = new Date(settings.installedAt || "");
    if (Number.isNaN(d.getTime())) return settings.installedAt || "未知";
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  })();
  body.innerHTML = `
    <div class="card" style="max-width:640px">
      <h2 class="section-title" style="font-size:15px;margin-bottom:18px">系统设置</h2>
      <form id="set-form">
        <div class="field"><label>平台名称</label>
          <input class="input" name="appName" value="${escapeHtml(settings.appName)}" maxlength="40" /></div>
        <div class="field"><label>教师邀请码</label>
          <input class="input" name="teacherCode" value="${escapeHtml(settings.teacherCode)}" placeholder="留空表示不允许自助注册教师" />
          <div class="hint">填写该邀请码注册的账号会直接获得教师权限；留空则只能由管理员手动创建教师账号</div></div>
        <div class="field">
          <div class="glass-check-host" data-reg-host>
            <label style="display:flex;gap:10px;align-items:center;font-size:13px">
              <input type="checkbox" name="allowRegister" ${settings.allowRegister ? "checked" : ""} style="width:16px;height:16px;accent-color:var(--brand)" />
              允许学生自助注册
            </label>
          </div>
        </div>
        <button class="btn" type="submit" style="margin-top:8px">保存设置</button>
      </form>
      <div style="margin-top:24px;padding-top:18px;border-top:1px solid var(--line);font-size:12px;color:var(--ink-3)">
        系统安装于 ${escapeHtml(installed)}，数据存储于 Cloudflare D1
      </div>
    </div>

    <div class="card" style="max-width:640px;margin-top:18px">
      <h2 class="section-title" style="font-size:15px;margin-bottom:6px">开发者 API</h2>
      <p class="hint" style="margin:0 0 14px">令牌已改为每位用户在个人设置里自行生成，权限跟随本人账号；管理员不再集中签发或撤销别人的令牌。</p>
      <a class="btn outline sm" href="#/settings">${icon("code", 15)} 前往「设置 → 开发者 API」</a>
    </div>

    <div class="card" style="max-width:640px;margin-top:18px">
      <h2 class="section-title" style="font-size:15px;margin:0 0 2px">第三方登录</h2>
      <div class="set-row set-switch-row" data-oauth-switch>
        <div class="copy"><b>开放 GitHub 登录</b><span>允许用户用 GitHub 账号登录。关闭时登录页不出现 GitHub 入口，已绑定的账号仍可用账号密码登录。</span></div>
        <label class="switch" title="开放 GitHub 登录">
          <input type="checkbox" id="oauth-toggle" ${settings.oauthGithubEnabled ? "checked" : ""} />
          <span class="track"></span><span class="thumb"></span>
        </label>
      </div>
      <div class="oauth-admin-state">
        <span class="tag ${settings.oauthGithubConfigured ? "green" : "amber"}" id="oauth-state-tag">${
          settings.oauthGithubConfigured ? "凭据已就绪" : "等待填写凭据"
        }</span>
        <span class="hint" id="oauth-state-note">${
          settings.oauthGithubConfigured
            ? settings.oauthGithubClientIdSource === "settings"
              ? "当前使用后台保存的凭据，Secret 不会回显。"
              : "当前读取部署环境变量中的凭据。"
            : "填写 GitHub OAuth App 的 Client ID 与 Secret 后即可开放。"
        }</span>
      </div>
      <div class="oauth-config">
        <label class="oauth-field" for="oauth-client-id">
          <span class="oauth-label">Client ID</span>
          <input class="input" id="oauth-client-id" value="${escapeHtml(settings.oauthGithubClientId || "")}"
            placeholder="GitHub OAuth App 的 Client ID" autocomplete="off" spellcheck="false" maxlength="120" />
          <span class="oauth-note">${
            settings.oauthGithubClientIdSource === "env"
              ? "当前读取部署环境变量；在这里填写后会改用后台值。"
              : "可以公开，会随授权请求发给 GitHub。"
          }</span>
        </label>
        <div class="oauth-field">
          <label class="oauth-label" for="oauth-client-secret">Client Secret</label>
          <div class="pwd-wrap">
            <input class="input" id="oauth-client-secret" type="password" value=""
              placeholder="${settings.oauthGithubSecretSet ? "已保存，留空则不修改" : "粘贴 GitHub 生成的 Client Secret"}"
              autocomplete="new-password" spellcheck="false" maxlength="255" />
            <button class="pwd-toggle off" type="button" id="oauth-secret-eye" aria-label="显示 Client Secret" aria-pressed="false">${icon("eye", 17)}</button>
          </div>
          <span class="oauth-note" id="oauth-secret-note">${
            settings.oauthGithubStoredSecret
              ? "已保存在本站，只写入不回显；留空保存不会覆盖。"
              : settings.oauthGithubSecretSet
                ? "当前使用部署环境变量中的 Secret；在这里填写后会改用后台值。"
                : "保存后只存在服务端，页面不会再显示明文。"
          }</span>
        </div>
      </div>
      <div class="oauth-callback">
        <span class="oauth-label">授权回调地址</span>
        <div class="oauth-copy">
          <code id="oauth-callback-url">${escapeHtml(`${location.origin}/api/auth/oauth/github/callback`)}</code>
          <button class="icon-btn" type="button" id="oauth-copy" title="复制回调地址" aria-label="复制回调地址">${icon("copy", 16)}</button>
        </div>
        <span class="oauth-note">把这个地址填到 GitHub OAuth App 的 Authorization callback URL。</span>
      </div>
      <div class="oauth-admin-foot">
        <button class="btn sm" id="oauth-save">保存第三方登录设置</button>
        ${settings.oauthGithubStoredSecret ? `<button class="link-danger" id="oauth-clear-secret">清除已保存的 Secret</button>` : ""}
        <a class="link-more" href="https://github.com/KJLLin/cloudclass/blob/main/docs/OAUTH.md" target="_blank" rel="noopener">配置说明 ${icon("chevron", 13)}</a>
      </div>
    </div>

    <div class="card guest-admin">
      <h2 class="section-title" style="font-size:15px;margin:0 0 2px">访客浏览</h2>
      <div class="set-row set-switch-row" data-guest-switch>
        <div class="copy"><b>开放访客浏览</b><span>未登录的人会看到同样的站点界面，只开放下面勾选的页面，其他页面提示登录。访客只能读公开内容，不能交作业、点赞、评论或上传。</span></div>
        <label class="switch" title="允许未登录访客浏览">
          <input type="checkbox" id="guest-toggle" ${settings.guestAccess ? "checked" : ""} />
          <span class="track"></span><span class="thumb"></span>
        </label>
      </div>
      <div style="display:flex;align-items:center;gap:10px;margin-top:12px">
        <span class="ga-state ${settings.guestAccess ? "on" : ""}" id="guest-state"><i></i>${settings.guestAccess ? `已开放 ${settings.guestPages.length} 个页面` : "未开放，未登录访问会进入登录页"}</span>
      </div>
      <div class="ga-pages ${settings.guestAccess ? "" : "off"}" id="guest-pages">
        ${GUEST_PAGE_OPTIONS.map(
          (p) => `<div class="gp-row gp-row-glass" data-guest-page-host data-key="${p.key}">
            <label class="gp-fallback">
              <input type="checkbox" name="guestPage" value="${p.key}" ${settings.guestPages.includes(p.key) ? "checked" : ""} />
              <span class="gp-check">${icon("check", 12)}</span>
              <span class="gp-copy"><b>${p.label}</b><span>${p.hint}</span></span>
            </label>
          </div>`
        ).join("")}
      </div>
      <div class="ga-save">
        <button class="btn" id="guest-save">保存访客设置</button>
        <span class="hint" id="guest-hint">${settings.guestAccess ? "改动会立即对未登录访问生效" : "打开总开关并至少选择一个页面后才能保存为开放"}</span>
      </div>
    </div>`;

  let allowRegister = Boolean(settings.allowRegister);
  const regNative = body.querySelector('input[name="allowRegister"]');
  regNative?.addEventListener("change", () => {
    allowRegister = regNative.checked;
  });
  const regHost = body.querySelector("[data-reg-host]");
  if (regHost) {
    mountCheckbox(regHost, {
      checked: allowRegister,
      label: "允许学生自助注册",
      description: "关闭后新账号只能由管理员在后台创建",
      size: "md",
      color: "#1967d2",
      onChange: (next) => {
        allowRegister = next;
      },
    });
  }

  body.querySelector("#set-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.submitter || e.target.querySelector("button[type=submit]");
    const data = new FormData(e.target);
    if (btn) { btn.disabled = true; btn.textContent = "保存中…"; }
    try {
      await api.saveSettings({
        appName: data.get("appName"),
        teacherCode: data.get("teacherCode"),
        allowRegister,
      });
      toast("设置已保存", "success");
      ctx.settings.appName = data.get("appName");
      const brand = document.querySelector(".brand-name");
      if (brand) brand.textContent = data.get("appName");
      document.title = `管理后台 · ${data.get("appName")}`;
    } catch (err) {
      toast(err.message, "error");
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "保存设置"; }
    }
  });

  const toggle = body.querySelector("#guest-toggle");
  const pagesBox = body.querySelector("#guest-pages");
  const stateTag = body.querySelector("#guest-state");
  const hint = body.querySelector("#guest-hint");
  const saveBtn = body.querySelector("#guest-save");
  let guestEnabled = Boolean(settings.guestAccess);
  const guestPages = new Set(settings.guestPages || []);
  const selected = () => [...guestPages];
  const syncGuestUi = () => {
    const on = guestEnabled;
    const n = guestPages.size;
    pagesBox.classList.toggle("off", !on);
    stateTag.classList.toggle("on", on && n > 0);
    stateTag.innerHTML = `<i></i>${on ? (n ? `已开放 ${n} 个页面` : "已开启，但还没有选择页面") : "未开放，未登录访问会进入登录页"}`;
    hint.textContent = !on
      ? "当前关闭：未登录访问任何页面都会跳到登录页"
      : n
        ? "改动会立即对未登录访问生效"
        : "至少选择一个页面，否则保存会失败";
    saveBtn.disabled = on && n === 0;
  };
  toggle?.addEventListener("change", () => {
    guestEnabled = toggle.checked;
    syncGuestUi();
  });
  const guestSwitchHost = body.querySelector("[data-guest-switch]");
  if (guestSwitchHost) {
    mountSwitch(guestSwitchHost, {
      checked: guestEnabled,
      label: "开放访客浏览",
      description: "未登录的人会看到同样的站点界面，只开放下面勾选的页面，其他页面提示登录。访客只能读公开内容，不能交作业、点赞、评论或上传。",
      labelSide: "left",
      size: "md",
      color: "#1967d2",
      onChange: (next) => {
        guestEnabled = next;
        syncGuestUi();
      },
    });
  }
  body.querySelectorAll("[data-guest-page-host]").forEach((host) => {
    const key = host.dataset.key;
    const opt = GUEST_PAGE_OPTIONS.find((p) => p.key === key);
    const native = host.querySelector('input[name="guestPage"]');
    native?.addEventListener("change", () => {
      if (native.checked) guestPages.add(key);
      else guestPages.delete(key);
      syncGuestUi();
    });
    mountCheckbox(host, {
      checked: guestPages.has(key),
      label: opt?.label || key,
      description: opt?.hint || "",
      size: "md",
      color: "#1967d2",
      onChange: (next) => {
        if (next) guestPages.add(key);
        else guestPages.delete(key);
        syncGuestUi();
      },
    });
  });
  syncGuestUi();

  saveBtn.addEventListener("click", async () => {
    const pages = selected();
    const on = guestEnabled;
    if (on && pages.length === 0) return toast("请至少选择一个开放页面", "error");
    saveBtn.disabled = true;
    const label = saveBtn.textContent;
    saveBtn.textContent = "保存中…";
    try {
      await api.saveSettings({ guestAccess: on, guestPages: pages });
      ctx.settings.guestAccess = on;
      ctx.settings.guestPages = pages;
      toast(on ? `访客浏览已开放（${pages.length} 个页面）` : "已关闭访客浏览", "success");
      syncGuestUi();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = label;
    }
  });

  const oauthToggle = body.querySelector("#oauth-toggle");
  let oauthEnabled = Boolean(settings.oauthGithubEnabled);
  let oauthSwitchHandle = null;
  oauthToggle?.addEventListener("change", () => {
    oauthEnabled = oauthToggle.checked;
  });
  const oauthSwitchHost = body.querySelector("[data-oauth-switch]");
  if (oauthSwitchHost) {
    oauthSwitchHandle = mountSwitch(oauthSwitchHost, {
      checked: oauthEnabled,
      label: "开放 GitHub 登录",
      description: "允许用户用 GitHub 账号登录。关闭时登录页不出现 GitHub 入口，已绑定的账号仍可用账号密码登录。",
      labelSide: "left",
      size: "md",
      color: "#1967d2",
      onChange: (next) => {
        oauthEnabled = next;
      },
    });
  }
  const oauthSave = body.querySelector("#oauth-save");
  const oauthId = body.querySelector("#oauth-client-id");
  const oauthSecret = body.querySelector("#oauth-client-secret");
  const oauthStateTag = body.querySelector("#oauth-state-tag");
  const oauthStateNote = body.querySelector("#oauth-state-note");
  const oauthSecretNote = body.querySelector("#oauth-secret-note");
  const oauthSecretEye = body.querySelector("#oauth-secret-eye");

  oauthSecretEye?.addEventListener("click", () => {
    const show = oauthSecret.type === "password";
    oauthSecret.type = show ? "text" : "password";
    oauthSecretEye.classList.toggle("off", !show);
    oauthSecretEye.setAttribute("aria-pressed", String(show));
    oauthSecretEye.setAttribute("aria-label", show ? "隐藏 Client Secret" : "显示 Client Secret");
    oauthSecret.focus({ preventScroll: true });
  });

  body.querySelector("#oauth-copy")?.addEventListener("click", async (e) => {
    const text = body.querySelector("#oauth-callback-url").textContent;
    try {
      await navigator.clipboard.writeText(text);
      toast("回调地址已复制", "success");
    } catch {
      const temp = document.createElement("textarea");
      temp.value = text;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      temp.remove();
      toast("回调地址已复制", "success");
    }
    e.currentTarget.focus({ preventScroll: true });
  });

  oauthSave.addEventListener("click", async () => {
    const on = oauthEnabled;
    const id = oauthId.value.trim();
    const secret = oauthSecret.value.trim();
    oauthSave.disabled = true;
    const label = oauthSave.textContent;
    oauthSave.textContent = "保存中…";
    try {
      const payload = { oauthGithub: on, oauthGithubClientId: id };
      if (secret) payload.oauthGithubClientSecret = secret;
      await api.saveSettings(payload);
      settings.oauthGithubEnabled = on;
      settings.oauthGithubClientId = id;
      if (id) settings.oauthGithubClientIdSource = "settings";
      if (secret) {
        settings.oauthGithubSecretSet = true;
        settings.oauthGithubStoredSecret = true;
        settings.oauthGithubSecretSource = "settings";
        oauthSecret.value = "";
        oauthSecret.placeholder = "已保存，留空则不修改";
        oauthSecretNote.textContent = "已保存在本站，只写入不回显；留空保存不会覆盖。";
      }
      settings.oauthGithubConfigured = Boolean(
        (id || settings.oauthGithubEffectiveClientId) && (secret || settings.oauthGithubSecretSet)
      );
      if (settings.oauthGithubConfigured) {
        oauthStateTag.textContent = "凭据已就绪";
        oauthStateTag.classList.remove("amber");
        oauthStateTag.classList.add("green");
        oauthStateNote.textContent = settings.oauthGithubStoredSecret
          ? "当前使用后台保存的凭据，Secret 不会回显。"
          : "当前读取部署环境变量中的凭据。";
      } else {
        oauthStateTag.textContent = "等待填写凭据";
        oauthStateTag.classList.remove("green");
        oauthStateTag.classList.add("amber");
        oauthStateNote.textContent = "填写 GitHub OAuth App 的 Client ID 与 Secret 后即可开放。";
      }
      toast(on ? "GitHub 登录已开放" : "GitHub 登录已关闭", "success");
    } catch (err) {
      toast(err.message, "error");
      oauthEnabled = Boolean(settings.oauthGithubEnabled);
      if (oauthToggle) oauthToggle.checked = oauthEnabled;
      oauthSwitchHandle?.update({ checked: oauthEnabled });
    } finally {
      oauthSave.disabled = false;
      oauthSave.textContent = label;
    }
  });

  body.querySelector("#oauth-clear-secret")?.addEventListener("click", async (e) => {
    const ok = await confirmDialog({
      title: "清除已保存的 Client Secret？",
      message: "清除后需要重新填写 Secret，GitHub 登录才能继续使用。若部署环境变量里还有 Secret，会自动回退到环境变量。",
      okText: "清除 Secret",
      danger: true,
    });
    if (!ok) return;
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await api.saveSettings({ oauthGithubClearSecret: true });
      const { settings: fresh } = await api.settings();
      Object.assign(settings, fresh);
      oauthSecret.placeholder = settings.oauthGithubSecretSet
        ? "已回退到部署环境变量中的 Secret"
        : "粘贴 GitHub 生成的 Client Secret";
      oauthSecretNote.textContent = settings.oauthGithubSecretSet
        ? "已回退到部署环境变量中的 Secret；填写后会改用后台值。"
        : "还没有保存 Secret。";
      oauthStateTag.textContent = settings.oauthGithubConfigured ? "凭据已就绪" : "等待填写凭据";
      oauthStateTag.classList.toggle("green", settings.oauthGithubConfigured);
      oauthStateTag.classList.toggle("amber", !settings.oauthGithubConfigured);
      btn.remove();
      toast("已清除后台保存的 Secret", "success");
    } catch (err) {
      btn.disabled = false;
      toast(err.message, "error");
    }
  });
}
