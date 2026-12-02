import { admin as api } from "../api.js";
import { escapeHtml, icon, toast, timeAgo, avatarHtml, confirmDialog, roleLabel, KIND_LABELS } from "../ui.js";

export async function renderAdmin(view, ctx) {
  if (ctx.user.role !== "admin") {
    view.innerHTML = `<div class="empty" style="padding-top:14vh"><div class="ico">🛡️</div><p>需要管理员权限</p></div>`;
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
  const max = Math.max(1, ...data.daily.map((d) => d.actions));
  body.innerHTML = `
    <div class="stats" style="margin-top:0">
      <div class="stat-card"><div class="stat-ico blue">${icon("users", 21)}</div>
        <div><div class="stat-num">${t.users}</div><div class="stat-label">注册用户</div></div></div>
      <div class="stat-card"><div class="stat-ico green">${icon("book", 21)}</div>
        <div><div class="stat-num">${t.resources}</div><div class="stat-label">教学资源</div></div></div>
      <div class="stat-card"><div class="stat-ico violet">${icon("tasks", 21)}</div>
        <div><div class="stat-num">${t.submissions}</div><div class="stat-label">作业提交</div></div></div>
      <div class="stat-card"><div class="stat-ico amber">${icon("flame", 21)}</div>
        <div><div class="stat-num">${t.activeUsers}</div><div class="stat-label">近 7 天活跃</div></div></div>
    </div>

    <div class="card" style="margin-top:20px">
      <h2 class="section-title" style="font-size:15px;margin-bottom:16px">近 14 天学习行为</h2>
      ${
        data.daily.some((d) => d.actions > 0)
          ? ""
          : `<div class="chart-empty">${icon("chart", 30)}<span>最近 14 天还没有学习记录，等老师上传课件、学生打开后这里就会有曲线</span></div>`
      }
      <div style="display:${data.daily.some((d) => d.actions > 0) ? "flex" : "none"};align-items:flex-end;gap:8px;height:160px">
        ${data.daily
          .map(
            (d) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;justify-content:flex-end">
              <div style="font-size:10px;color:var(--ink-3)">${d.actions || ""}</div>
              <div style="width:100%;max-width:38px;height:${Math.max(4, (d.actions / max) * 120)}px;border-radius:8px 8px 4px 4px;background:linear-gradient(180deg,#4285f4,#1a73e8);opacity:${0.35 + (d.actions / max) * 0.65}"></div>
              <div style="font-size:10px;color:var(--ink-3)">${d.day.slice(5)}</div>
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
                <span>${roleLabel(r.role)}</span><span style="color:var(--ink-3)">${r.n} 人 · ${pct}%</span></div>
              <div style="height:8px;background:var(--surface-3);border-radius:99px;overflow:hidden">
                <i style="display:block;height:100%;width:${pct}%;background:linear-gradient(90deg,#4285f4,#7c4dff)"></i></div>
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
      <span class="spacer"></span>
      <button class="btn" id="add-user">${icon("plus", 17)} 新建用户</button>
    </div>
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr><th>用户</th><th>角色</th><th>班级</th><th>积分</th><th>最近活跃</th><th style="text-align:right">操作</th></tr></thead>
        <tbody id="user-rows">${items.map(userRow).join("")}</tbody>
      </table>
    </div>`;

  const rows = body.querySelector("#user-rows");

  body.querySelector("#user-search").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    rows.querySelectorAll("tr").forEach((tr) => {
      tr.style.display = tr.dataset.search.includes(q) ? "" : "none";
    });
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
      const pwd = prompt("输入新密码（至少 6 位）");
      if (!pwd) return;
      try {
        await api.updateUser(reset.dataset.resetUser, { password: pwd });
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
      <div class="modal-head"><h3>新建用户</h3></div>
      <form id="nu-form">
        <div class="field"><label>账号</label><input class="input" name="username" required placeholder="3-20 位字母数字" /></div>
        <div class="field"><label>昵称</label><input class="input" name="displayName" required /></div>
        <div class="field"><label>初始密码</label><input class="input" name="password" required placeholder="至少 6 位" /></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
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
    dlg.querySelector("[data-cancel]").addEventListener("click", () => dlg.close());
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
      <button class="btn text sm" style="color:var(--red)" data-del-user="${u.id}">删除</button>
    </td>
  </tr>`;
}

async function renderSettings(body, ctx) {
  const { settings } = await api.settings();
  body.innerHTML = `
    <div class="card" style="max-width:640px">
      <h2 class="section-title" style="font-size:15px;margin-bottom:18px">系统设置</h2>
      <form id="set-form">
        <div class="field"><label>平台名称</label>
          <input class="input" name="appName" value="${escapeHtml(settings.appName)}" maxlength="40" /></div>
        <div class="field"><label>教师邀请码</label>
          <input class="input" name="teacherCode" value="${escapeHtml(settings.teacherCode)}" placeholder="留空表示不允许自助注册教师" />
          <div class="hint">学生使用该邀请码注册时会自动获得教师权限</div></div>
        <div class="field">
          <label style="display:flex;gap:10px;align-items:center;font-size:13px">
            <input type="checkbox" name="allowRegister" ${settings.allowRegister ? "checked" : ""} style="width:16px;height:16px;accent-color:var(--brand)" />
            允许学生自助注册
          </label>
        </div>
        <button class="btn" type="submit">保存设置</button>
      </form>
      <div style="margin-top:24px;padding-top:18px;border-top:1px solid var(--line);font-size:12px;color:var(--ink-3)">
        系统安装于 ${escapeHtml(settings.installedAt || "未知")} · 数据存储于 Cloudflare D1
      </div>
    </div>`;

  body.querySelector("#set-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(e.target);
    try {
      await api.saveSettings({
        appName: data.get("appName"),
        teacherCode: data.get("teacherCode"),
        allowRegister: data.get("allowRegister") === "on",
      });
      toast("设置已保存", "success");
      ctx.settings.appName = data.get("appName");
    } catch (err) {
      toast(err.message, "error");
    }
  });
}
