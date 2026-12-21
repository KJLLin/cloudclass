import { tasks, resources } from "../api.js";
import {
  escapeHtml, icon, toast, timeAgo, formatDate, countdown, emptyState, avatarHtml, confirmDialog, celebrate, activateRipples,
} from "../ui.js";
import { mountButton, mountSelect } from "../glass.js";

const BRAND_TINT = "bg-[#1967d2] text-white dark:bg-[#2b7de9]";

export async function renderTasks(view, ctx, selectedId) {
  if (selectedId) return renderTaskDetail(view, ctx, selectedId);

  const isTeacher = ctx.user.role !== "student";
  view.innerHTML = `<div class="skeleton" style="height:300px;border-radius:24px"></div>`;

  const { items } = await tasks.list(isTeacher ? { mine: "1" } : {});
  const pending = items.filter((t) => !t.myStatus);
  const done = items.filter((t) => t.myStatus);

  if (ctx.params.get("new") === "1") {
    // 打开弹窗后把 new=1 从地址里去掉：刷新页面不会又弹一次
    const clean = new URLSearchParams(location.hash.split("?")[1] || "");
    clean.delete("new");
    const qs = clean.toString();
    history.replaceState(null, "", "#/tasks" + (qs ? "?" + qs : ""));
    setTimeout(() => openCreateDialog(ctx), 50);
  }

  view.innerHTML = `
    <div class="page-head">
      <div>
        <h1 class="page-title">任务中心</h1>
        <p class="page-sub">${isTeacher ? "你布置的学习任务与学生提交情况" : "完成老师布置的任务，提交后可以获得积分"}</p>
      </div>
      <span class="spacer"></span>
      ${isTeacher ? `<span class="glass-btn-host" data-new-task-host><button class="btn" id="new-task">${icon("plus", 18)} 布置任务</button></span>` : ""}
    </div>

    ${
      isTeacher
        ? `<div id="task-list">${items.length ? items.map(teacherTaskCard).join("") : emptyState("还没有布置任务", "点右上角创建一个吧")}</div>`
        : `<div style="display:flex;flex-direction:column;gap:16px">
             ${pending.length ? `<h2 class="section-title" style="font-size:15px">待完成 <span class="sec-count">${pending.length}</span></h2>` : ""}
             ${pending.map(studentTaskCard).join("")}
             ${done.length ? `<h2 class="section-title" style="font-size:15px;margin-top:14px">已完成 <span class="sec-count">${done.length}</span></h2>` : ""}
             ${done.map(studentTaskCard).join("")}
             ${!items.length ? emptyState("暂时没有任务", "老师布置后会出现在这里") : ""}
           </div>`
    }`;

  view.querySelectorAll("[data-task]").forEach((el) => {
    el.addEventListener("click", () => (location.hash = "#/tasks?id=" + el.dataset.task));
  });

  const newBtn = view.querySelector("#new-task");
  if (newBtn) newBtn.addEventListener("click", () => openCreateDialog(ctx));
  const newTaskHost = view.querySelector("[data-new-task-host]");
  if (newTaskHost) {
    mountButton(newTaskHost, {
      label: "布置任务",
      icon: icon("plus", 18),
      iconPosition: "start",
      material: "tinted",
      size: "md",
      className: BRAND_TINT,
      onClick: () => openCreateDialog(ctx),
    });
  }

  view.querySelectorAll("[data-close-task]").forEach((btn) =>
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const id = btn.dataset.closeTask;
      await tasks.update(id, { status: "closed" });
      toast("任务已关闭", "success");
      ctx.refresh();
    })
  );
}

function teacherTaskCard(t) {
  const rate = t.targetCount ? Math.round(((t.submitCount || 0) / Math.max(1, t.targetCount)) * 100) : 0;
  return `<div class="task-card" data-task="${t.id}" style="cursor:pointer;margin-bottom:14px">
    <div class="task-ico">${icon("tasks", 22)}</div>
    <div class="task-body">
      <h3 class="task-title">${escapeHtml(t.title)} ${t.status === "closed" ? '<span class="tag">已关闭</span>' : ""}</h3>
      <p class="task-desc">${escapeHtml(t.description || "暂无说明")}</p>
      <div class="task-foot">
        <div class="task-tags">
          <span class="tag">${t.className || "全年级"}</span>
          ${t.resourceTitle ? `<span class="tag brand">${icon("book", 12)} ${escapeHtml(t.resourceTitle)}</span>` : ""}
        </div>
        <i class="tf-sep"></i>
        <span class="tf">${countdown(t.dueAt)}</span>
        <span class="tf">提交 ${t.submitCount || 0}/${t.targetCount || 0}</span>
        <span class="tf">批改 ${t.gradedCount || 0}</span>
        <span class="spacer"></span>
        <div class="tf-meter">
          <div class="tf-prog"><i style="width:${rate}%"></i></div>
          <span class="tf-pct">${rate}%</span>
        </div>
      </div>
    </div>
  </div>`;
}

function studentTaskCard(t) {
  const status =
    t.myStatus === "graded"
      ? `<span class="tag green">已批改 ${t.myScore ?? "-"} 分</span>`
      : t.myStatus === "submitted"
      ? `<span class="tag amber">已提交，等待批改</span>`
      : `<span class="tag">待完成</span>`;
  return `<div class="task-card" data-task="${t.id}" style="cursor:pointer">
    <div class="task-ico" style="background:${t.myStatus ? "var(--surface-2)" : "var(--brand-soft)"}">${icon(t.myStatus ? "check" : "tasks", 22)}</div>
    <div class="task-body">
      <h3 class="task-title">${escapeHtml(t.title)}</h3>
      <p class="task-desc">${escapeHtml(t.description || "暂无说明")}</p>
      <div class="task-foot">
        <div class="task-tags">
          ${status}
          ${t.resourceTitle ? `<span class="tag brand">${icon("book", 12)} ${escapeHtml(t.resourceTitle)}</span>` : ""}
        </div>
        <i class="tf-sep"></i>
        <span class="tf">${countdown(t.dueAt)}</span>
        <span class="tf">${t.points} 积分</span>
        <span class="spacer"></span>
        <span>${escapeHtml(t.author || "")}</span>
      </div>
    </div>
  </div>`;
}

async function renderTaskDetail(view, ctx, id) {
  view.innerHTML = `<div class="skeleton" style="height:360px;border-radius:24px"></div>`;
  let data;
  try {
    data = await tasks.get(id);
  } catch (err) {
    view.innerHTML = `<div class="empty"><div class="ico">${icon("inbox", 40)}</div><p>${escapeHtml(err.message)}</p>
      <p><a class="btn tonal" href="#/tasks">返回任务列表</a></p></div>`;
    return;
  }
  const a = data.assignment;
  const isTeacher = ctx.user.role !== "student" && data.submissions;
  const sub = data.submission;

  view.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px">
      <button class="icon-btn" onclick="location.hash='#/tasks'">${icon("back", 20)}</button>
      <span style="font-size:12.5px;color:var(--ink-3)"><a href="#/tasks">任务中心</a> / ${escapeHtml(a.title)}</span>
    </div>

    <div class="card" style="padding:26px">
      <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:10px">
        <span class="tag brand">${escapeHtml(a.className || "全年级")}</span>
        <span class="tag">${countdown(a.dueAt)}</span>
        <span class="tag">${a.points} 积分</span>
        ${a.status === "closed" ? '<span class="tag red">已关闭</span>' : ""}
      </div>
      <h1 style="font-size:24px;margin:0 0 12px;letter-spacing:-.4px">${escapeHtml(a.title)}</h1>
      <p style="color:var(--ink-2);font-size:14px;line-height:1.8;white-space:pre-wrap;margin:0 0 18px">${escapeHtml(a.description || "老师还没有写具体要求")}</p>
      ${a.resource ? `<a class="btn tonal" href="#/r/${a.resource.id}">${icon("play", 16)} 打开配套资源：${escapeHtml(a.resource.title)}</a>` : ""}
      <div style="margin-top:18px;font-size:12px;color:var(--ink-3)">
        <span>${escapeHtml(a.author)} 布置</span><i class="meta-sep"></i><span>截止 ${a.dueAt ? formatDate(a.dueAt) : "不限"}</span>
      </div>
    </div>

    ${
      isTeacher
        ? `<div class="section">
            <div class="section-head"><h2 class="section-title" style="font-size:16px">学生提交（${data.submissions.length}）</h2></div>
            ${
              data.submissions.length
                ? data.submissions
                    .map(
                      (s) => `<div class="card" style="margin-bottom:14px">
                        <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
                          ${avatarHtml(s.student, { size: 32, avatar: s.avatar })}
                          <div><div style="font-weight:600;font-size:13.5px">${escapeHtml(s.student)}</div>
                          <div style="font-size:11px;color:var(--ink-3)">${timeAgo(s.submittedAt)} 提交</div></div>
                          <span class="spacer" style="flex:1"></span>
                          ${s.status === "graded" ? `<span class="tag green">${s.score} 分</span>` : `<span class="tag amber">待批改</span>`}
                        </div>
                        <div style="font-size:13.5px;color:var(--ink-2);background:var(--surface-2);padding:12px 14px;border-radius:14px;white-space:pre-wrap">${escapeHtml(s.content || "（无文字内容）")}</div>
                        ${s.linkUrl ? `<div style="margin-top:10px"><a class="tag brand" href="${escapeHtml(s.linkUrl)}" target="_blank" rel="noopener">${icon("link", 13)} 查看作品链接</a></div>` : ""}
                        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
                          <input class="input" style="flex:1;min-width:160px" placeholder="评语（选填）" value="${escapeHtml(s.feedback || "")}" data-fb="${s.id}" />
                          <input class="input" style="width:96px" type="number" min="0" max="100" placeholder="分数" value="${s.score ?? ""}" data-score="${s.id}" />
                          <button class="btn sm" data-grade="${s.id}">保存批改</button>
                        </div>
                      </div>`
                    )
                    .join("")
                : emptyState("还没有学生提交")
            }
          </div>`
        : `<div class="section">
            <div class="card">
              <div class="section-head" style="margin-bottom:10px">
                <h2 class="section-title" style="font-size:16px">${sub ? "我的提交" : "提交作业"}</h2>
              </div>
              ${
                sub && sub.status === "graded"
                  ? `<div style="display:flex;gap:14px;align-items:center;padding:14px;background:var(--surface-2);border-radius:16px;margin-bottom:14px">
                      <div style="font-size:30px;font-weight:700;color:var(--brand)">${sub.score}<span style="font-size:13px;color:var(--ink-3)"> 分</span></div>
                      <div style="flex:1"><div style="font-size:13px;font-weight:600">老师的评语</div>
                      <div style="font-size:12.5px;color:var(--ink-2)">${escapeHtml(sub.feedback || "暂无评语")}</div></div>
                    </div>`
                  : ""
              }
              <div class="field">
                <label>我的答案 / 作品说明</label>
                <textarea class="textarea" id="sub-content" placeholder="写下你的思考过程、结论或作品链接…" maxlength="2000">${escapeHtml(sub?.content || "")}</textarea>
              </div>
              <div class="field">
                <label>作品链接（选填）</label>
                <input class="input" id="sub-link" placeholder="https://" value="${escapeHtml(sub?.linkUrl || "")}" />
              </div>
              <button class="btn" id="submit-btn">${sub ? "更新提交" : "提交作业"}</button>
              ${sub ? `<span style="margin-left:10px;font-size:12px;color:var(--ink-3)">已提交于 ${timeAgo(sub.submittedAt)}</span>` : ""}
            </div>
          </div>`
    }`;

  view.querySelectorAll("[data-grade]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const sid = btn.dataset.grade;
      const score = Number(view.querySelector(`[data-score="${sid}"]`).value || 0);
      const feedback = view.querySelector(`[data-fb="${sid}"]`).value;
      try {
        await tasks.grade(sid, { score, feedback });
        toast("批改已保存", "success");
        renderTaskDetail(view, ctx, id);
      } catch (err) {
        toast(err.message, "error");
      }
    });
  });

  const submitBtn = view.querySelector("#submit-btn");
  if (submitBtn) {
    submitBtn.addEventListener("click", async () => {
      submitBtn.disabled = true;
      try {
        await tasks.submit(id, {
          content: view.querySelector("#sub-content").value,
          linkUrl: view.querySelector("#sub-link").value,
        });
        toast("提交成功，+10 积分", "success");
        celebrate();
        renderTaskDetail(view, ctx, id);
      } catch (err) {
        toast(err.message, "error");
        submitBtn.disabled = false;
      }
    });
  }
}

async function openCreateDialog(ctx) {
  const dialog = document.createElement("dialog");
  dialog.className = "modal";
  dialog.innerHTML = `<div class="modal-inner">
    <div class="modal-head"><h3>布置新任务</h3><span class="spacer"></span>
      <button type="button" class="icon-btn modal-x" data-cancel aria-label="关闭">${icon("close", 18)}</button></div>
    <form id="task-form">
      <div class="field"><label>任务标题</label>
        <input class="input" name="title" placeholder="例如：完成二次函数探究报告" required maxlength="60" /></div>
      <div class="field"><label>具体要求</label>
        <textarea class="textarea" name="description" placeholder="写清楚要做什么、提交什么形式"></textarea></div>
      <div class="form-row">
        <div class="field"><label>班级</label>
          <input class="input" name="className" placeholder="留空表示全年级" /></div>
        <div class="field"><label>截止日期</label>
          <input class="input" type="date" name="dueAt" lang="zh-CN" /></div>
        <p class="field-hint" style="grid-column:1/-1">不填表示没有截止日期，学生随时可以提交</p>
      </div>
      <div class="field"><label for="res-select">关联资源（选填）</label>
        <span class="glass-select-host block" data-res-host>
          <select class="select" name="resourceId" id="res-select" style="width:100%;height:44px;border-radius:14px">
            <option value="">不关联</option>
          </select>
        </span></div>
      <div class="modal-foot">
        <button type="button" class="btn ghost" data-cancel>取消</button>
        <button type="submit" class="btn">发布任务</button>
      </div>
    </form>
  </div>`;
  document.body.appendChild(dialog);
  dialog.showModal();
  activateRipples(dialog);
  dialog.querySelector('input[name="title"]')?.focus();
  dialog.querySelectorAll("[data-cancel]").forEach((b) => b.addEventListener("click", () => dialog.close()));
  dialog.addEventListener("close", () => setTimeout(() => dialog.remove(), 60));

  const preset = ctx.params.get("resource") || "";
  const sel = dialog.querySelector("#res-select");
  // 玻璃下拉的可选列表先只有「不关联」，资源列表回来后通过 update 补进去
  let resValue = preset;
  let resOptions = [{ value: "", label: "不关联" }];
  const resHost = dialog.querySelector("[data-res-host]");
  const resHandle = resHost
    ? mountSelect(resHost, {
        label: "关联资源（选填）",
        width: "full",
        value: resValue,
        options: resOptions,
        onChange: (v) => {
          resValue = v ?? "";
          if (sel) sel.value = resValue;
        },
      })
    : null;
  try {
    const { items } = await resources.list({ mine: "1", size: 60 });
    items.forEach((r) => {
      const opt = document.createElement("option");
      opt.value = r.id;
      opt.textContent = r.title;
      if (r.id === preset) opt.selected = true;
      sel?.appendChild(opt);
    });
    resOptions = [
      { value: "", label: "不关联" },
      ...items.map((r) => ({ value: r.id, label: r.title })),
    ];
    resHandle?.update({ options: resOptions });
    // 名下还没有任何资源时，下拉里只有「不关联」一项：直接禁用，避免点开一个只有一行的空列表
    if (!items.length && !preset) resHandle?.update({ disabled: true });
  } catch {
    /* 忽略 */
  }

  const form = dialog.querySelector("#task-form");
  const submitBtn = form?.querySelector('button[type="submit"]');
  let submitting = false;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitting) return; // 连点两次「发布任务」只算一次
    submitting = true;
    const prevText = submitBtn?.textContent || "发布任务";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "发布中…";
    }
    const data = Object.fromEntries(new FormData(e.target));
    // 玻璃下拉接管后原生 select 已被替换，提交时用它的当前值
    if (!dialog.querySelector("#res-select")) data.resourceId = resValue;
    try {
      await tasks.create(data);
      toast("任务已发布", "success");
      dialog.close();
      location.hash = "#/tasks";
      ctx.refresh();
    } catch (err) {
      toast(err.message, "error");
      submitting = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = prevText;
      }
    }
  });
}
