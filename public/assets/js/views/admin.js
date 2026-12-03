import { admin as api } from "../api.js";
import { escapeHtml, icon, toast, timeAgo, avatarHtml, confirmDialog, formDialog, roleLabel, KIND_LABELS } from "../ui.js";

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
      <div class="segmented" id="admin-tabs">
        <button data-tab="overview" class="${tab === "overview" ? "active" : ""}">数据概览</button>
        <button data-tab="users" class="${tab === "users" ? "active" : ""}">用户管理</button>
        <button data-tab="settings" class="${tab === "settings" ? "active" : ""}">系统设置</button>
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
    const d = new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10);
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
      <button class="btn" id="add-user">${icon("plus", 17)} 新建用户</button>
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

  body.querySelector("#add-user").addEventListener("click", () => {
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
    dlg.querySelector("#nu-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      try {
        await api.createUser(Object.fromEntries(new FormData(ev.target)));
        toast("用户已创建", "success");
        dlg.close();
        renderUsers(body, ctx);
      } catch (err) {
        toast(err.message, "error");
      }
    });
  });
}

function userRow(u) {
  const search = `${u.username} ${u.displayName} ${u.className}`.toLowerCase();
  return `<tr data-search="${escapeHtml(search)}">
    <td><div class="cell-user">${avatarHtml(u.displayName, { size: 30 })}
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

async function renderSettings(body, ctx) {
  const [{ settings }, { items: tokens }] = await Promise.all([api.settings(), api.apiTokens()]);
  const installed = (() => {
    const d = new Date(settings.installedAt || "");
    if (Number.isNaN(d.getTime())) return settings.installedAt || "未知";
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  })();
  const activeTokens = tokens.filter((t) => !t.revokedAt);
  const connectorPrompt = `请按照 https://github.com/KJLLin/cloudclass-mcp 的文档，帮我安装并配置云课堂 MCP 连接器。我的云课堂地址是 ${location.origin}；API 令牌我会另外提供。`;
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
          <label style="display:flex;gap:10px;align-items:center;font-size:13px">
            <input type="checkbox" name="allowRegister" ${settings.allowRegister ? "checked" : ""} style="width:16px;height:16px;accent-color:var(--brand)" />
            允许学生自助注册
          </label>
        </div>
        <button class="btn" type="submit" style="margin-top:8px">保存设置</button>
      </form>
      <div style="margin-top:24px;padding-top:18px;border-top:1px solid var(--line);font-size:12px;color:var(--ink-3)">
        系统安装于 ${escapeHtml(installed)}，数据存储于 Cloudflare D1
      </div>
    </div>

    <div class="card" style="max-width:640px;margin-top:18px">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:6px">
        <h2 class="section-title" style="font-size:15px;margin:0">自动化 API</h2>
        <span class="spacer" style="flex:1"></span>
        <button class="btn sm" id="new-token">生成令牌</button>
      </div>
      <p class="hint" style="margin:0 0 14px">给脚本或 AI 用的 Bearer 令牌，权限跟随当前账号。令牌只显示一次，请立即保存。</p>
      <div id="token-new" class="token-new" hidden>
        <div class="token-new-head"><b>令牌已生成</b><span>关闭页面后无法再次查看</span></div>
        <div class="token-value"><code id="token-value"></code><button class="btn sm" id="token-copy">复制</button></div>
      </div>
      <div class="token-list">
        ${
          activeTokens.length
            ? activeTokens
                .map(
                  (t) => `<div class="token-row" data-token-row="${t.id}">
                    <div class="token-main">
                      <b>${escapeHtml(t.name)}</b>
                      <span class="token-meta">${escapeHtml(t.prefix)} · 创建于 ${timeAgo(t.createdAt)}${t.lastUsedAt ? ` · 最近使用 ${timeAgo(t.lastUsedAt)}` : " · 尚未使用"}</span>
                    </div>
                    <button class="btn text sm" style="color:var(--danger-ink)" data-revoke="${t.id}">撤销</button>
                  </div>`
                )
                .join("")
            : `<div class="mini-empty">还没有令牌。生成一枚后，AI 或脚本就能通过 <code>/api/v1</code> 上传课件。</div>`
        }
      </div>

      <div class="connector">
        <div class="connector-head">
          <span class="connector-icon">${icon("plug", 18)}</span>
          <div class="connector-title">
            <b>连接 AI 客户端</b>
            <span>Claude、Cursor 等 MCP 客户端</span>
          </div>
          <a class="link-more" href="https://github.com/KJLLin/cloudclass-mcp" target="_blank" rel="noopener">安装文档 ${icon("chevron", 13)}</a>
        </div>
        <p class="connector-lede">生成令牌后，把下面这句话发给 AI，它会按文档安装并配置云课堂连接器。</p>
        <div class="connector-prompt">
          <p id="connector-prompt-text">${escapeHtml(connectorPrompt)}</p>
          <button class="btn sm connector-copy" type="button" data-copy-connector aria-label="复制配置指令">
            <span class="copy-label">复制这句话</span>
            <span class="copy-done" aria-hidden="true">${icon("check", 14)}已复制</span>
          </button>
        </div>
        <div class="connector-foot">
          <span>手动安装</span>
          <code id="connector-install">npm install -g github:KJLLin/cloudclass-mcp</code>
          <button class="icon-btn connector-cmd-copy" type="button" data-copy-install title="复制安装命令" aria-label="复制安装命令">${icon("copy", 15)}</button>
        </div>
      </div>
    </div>`;

  body.querySelector("#set-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.submitter || e.target.querySelector("button[type=submit]");
    const data = new FormData(e.target);
    if (btn) { btn.disabled = true; btn.textContent = "保存中…"; }
    try {
      await api.saveSettings({
        appName: data.get("appName"),
        teacherCode: data.get("teacherCode"),
        allowRegister: data.get("allowRegister") === "on",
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

  body.querySelector("#new-token").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const data = await formDialog({
      title: "生成自动化令牌",
      fields: [{ name: "name", label: "用途备注", placeholder: "例如：课件自动上传", value: "AI 自动化" }],
      okText: "生成",
    });
    if (!data || !String(data.name || "").trim()) return;
    btn.disabled = true;
    btn.textContent = "生成中…";
    try {
      const res = await api.createApiToken({ name: String(data.name).trim() });
      const box = body.querySelector("#token-new");
      const code = body.querySelector("#token-value");
      box.hidden = false;
      code.textContent = res.token;
      const list = body.querySelector(".token-list");
      const empty = list.querySelector(".mini-empty");
      if (empty) empty.remove();
      const row = document.createElement("div");
      row.className = "token-row";
      row.dataset.tokenRow = res.id;
      row.innerHTML = `<div class="token-main"><b>${escapeHtml(res.name)}</b>
        <span class="token-meta">${escapeHtml(res.prefix)} · 刚刚创建 · 尚未使用</span></div>
        <button class="btn text sm" style="color:var(--danger-ink)" data-revoke="${res.id}">撤销</button>`;
      list.prepend(row);
      bindRevoke(row);
      toast("令牌已生成", "success");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "生成令牌";
    }
  });

  body.querySelector("#token-copy").addEventListener("click", async () => {
    const code = body.querySelector("#token-value");
    try {
      await navigator.clipboard.writeText(code.textContent);
      toast("已复制", "success");
    } catch {
      selectText(code);
      toast("已选中，请按 Ctrl/Cmd + C", "info");
    }
  });

  function selectText(el) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  async function copyText(text, fallbackEl) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      selectText(fallbackEl);
      return false;
    }
  }

  const connectorCopy = body.querySelector("[data-copy-connector]");
  connectorCopy.addEventListener("click", async () => {
    const prompt = body.querySelector("#connector-prompt-text");
    const copied = await copyText(prompt.textContent.trim(), prompt);
    if (!copied) {
      toast("已选中，请按 Ctrl/Cmd + C", "info");
      return;
    }
    connectorCopy.classList.add("is-copied");
    connectorCopy.setAttribute("aria-label", "配置指令已复制");
    clearTimeout(connectorCopy._copyTimer);
    connectorCopy._copyTimer = setTimeout(() => {
      connectorCopy.classList.remove("is-copied");
      connectorCopy.setAttribute("aria-label", "复制配置指令");
    }, 1600);
    toast("配置指令已复制", "success");
  });

  body.querySelector("[data-copy-install]").addEventListener("click", async () => {
    const command = body.querySelector("#connector-install");
    const copied = await copyText(command.textContent.trim(), command);
    toast(copied ? "安装命令已复制" : "已选中，请按 Ctrl/Cmd + C", copied ? "success" : "info");
  });

  function bindRevoke(row) {
    row.querySelector("[data-revoke]").addEventListener("click", async (e) => {
      const id = e.currentTarget.dataset.revoke;
      const yes = await confirmDialog({
        title: "撤销这枚令牌？",
        message: "撤销后，使用它的脚本或 AI 会立即失去访问权限。",
        okText: "撤销",
        danger: true,
      });
      if (!yes) return;
      try {
        await api.revokeApiToken(id);
        row.remove();
        const list = body.querySelector(".token-list");
        if (!list.querySelector("[data-token-row]") && !list.querySelector(".mini-empty")) {
          const empty = document.createElement("div");
          empty.className = "mini-empty";
          empty.innerHTML = `还没有令牌。生成一枚后，AI 或脚本就能通过 <code>/api/v1</code> 上传课件。`;
          list.appendChild(empty);
        }
        toast("令牌已撤销", "success");
      } catch (err) {
        toast(err.message, "error");
      }
    });
  }
  body.querySelectorAll("[data-token-row]").forEach(bindRevoke);
}