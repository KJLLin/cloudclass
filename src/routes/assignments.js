import { uid } from "../lib/crypto.js";
import { ok, fail, parseBody, str, num, clamp, nowIso } from "../lib/http.js";
import { isTeacher, isAdmin } from "../lib/session.js";

export async function listAssignments(env, user, url) {
  const mine = url.searchParams.get("mine") === "1";
  const classFilter = url.searchParams.get("class") || "";

  let rows;
  if (isTeacher(user) && (mine || !user.class_name)) {
    rows = await env.DB.prepare(
      `SELECT a.*, u.display_name AS author, r.title AS resource_title, r.kind AS resource_kind,
              (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id) AS submit_count,
              (SELECT COUNT(*) FROM submissions s WHERE s.assignment_id = a.id AND s.status = 'graded') AS graded_count,
              (SELECT COUNT(*) FROM users st WHERE st.role = 'student' AND st.is_active = 1
                 AND (a.class_name = '' OR st.class_name = a.class_name)) AS target_count
         FROM assignments a JOIN users u ON u.id = a.created_by
         LEFT JOIN resources r ON r.id = a.resource_id
        WHERE a.created_by = ? OR ? = 1
        ORDER BY a.created_at DESC LIMIT 100`
    )
      .bind(user.id, isAdmin(user) ? 1 : 0)
      .all();
  } else {
    rows = await env.DB.prepare(
      `SELECT a.*, u.display_name AS author, s.status AS my_status, s.score AS my_score,
              s.feedback AS my_feedback, s.submitted_at AS my_submitted_at,
              r.title AS resource_title, r.kind AS resource_kind
         FROM assignments a
         JOIN users u ON u.id = a.created_by
         LEFT JOIN resources r ON r.id = a.resource_id
         LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = ?
        WHERE a.status = 'open' AND (a.class_name = '' OR a.class_name = ?)
        ORDER BY CASE WHEN a.due_at IS NULL THEN 1 ELSE 0 END, a.due_at ASC, a.created_at DESC
        LIMIT 100`
    )
      .bind(user.id, classFilter || user.class_name || "")
      .all();
  }

  return ok({
    items: (rows.results || []).map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      resourceId: r.resource_id,
      resourceTitle: r.resource_title || null,
      resourceKind: r.resource_kind || null,
      className: r.class_name,
      dueAt: r.due_at,
      points: r.points,
      status: r.status,
      author: r.author,
      createdAt: r.created_at,
      submitCount: r.submit_count ?? null,
      gradedCount: r.graded_count ?? null,
      targetCount: r.target_count ?? null,
      myStatus: r.my_status || null,
      myScore: r.my_score ?? null,
      myFeedback: r.my_feedback || "",
      mySubmittedAt: r.my_submitted_at || null,
    })),
  });
}

export async function createAssignment(env, user, req) {
  if (!isTeacher(user)) return fail("只有教师可以布置任务", 403);
  const body = await parseBody(req);
  const title = str(body.title, 60);
  if (title.length < 2) return fail("请填写任务标题");
  const description = str(body.description, 1000);
  const resourceId = str(body.resourceId, 40) || null;
  const className = str(body.className, 30);
  const dueAt = body.dueAt ? new Date(body.dueAt).toISOString() : null;
  const points = clamp(num(body.points, 10), 0, 100);

  if (resourceId) {
    const r = await env.DB.prepare("SELECT id FROM resources WHERE id = ?").bind(resourceId).first();
    if (!r) return fail("关联的资源不存在");
  }

  const id = uid("t_");
  await env.DB.prepare(
    `INSERT INTO assignments (id, title, description, resource_id, class_name, due_at, points, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, title, description, resourceId, className, dueAt, points, user.id, nowIso())
    .run();
  return ok({ id });
}

export async function updateAssignment(env, user, id, req) {
  if (!isTeacher(user)) return fail("无权限", 403);
  const row = await env.DB.prepare("SELECT * FROM assignments WHERE id = ?").bind(id).first();
  if (!row) return fail("任务不存在", 404);
  if (row.created_by !== user.id && !isAdmin(user)) return fail("无权修改该任务", 403);

  const body = await parseBody(req);
  if (body.status === "closed" || body.status === "open") {
    await env.DB.prepare("UPDATE assignments SET status = ? WHERE id = ?").bind(body.status, id).run();
  }
  if (typeof body.title === "string") {
    await env.DB.prepare("UPDATE assignments SET title = ?, description = ? WHERE id = ?")
      .bind(str(body.title, 60) || row.title, str(body.description, 1000), id)
      .run();
  }
  return ok();
}

export async function deleteAssignment(env, user, id) {
  if (!isTeacher(user)) return fail("无权限", 403);
  const row = await env.DB.prepare("SELECT * FROM assignments WHERE id = ?").bind(id).first();
  if (!row) return fail("任务不存在", 404);
  if (row.created_by !== user.id && !isAdmin(user)) return fail("无权删除该任务", 403);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM assignments WHERE id = ?").bind(id),
    env.DB.prepare("DELETE FROM submissions WHERE assignment_id = ?").bind(id),
  ]);
  return ok();
}

export async function getAssignment(env, user, id) {
  const row = await env.DB.prepare(
    `SELECT a.*, u.display_name AS author FROM assignments a JOIN users u ON u.id = a.created_by WHERE a.id = ?`
  )
    .bind(id)
    .first();
  if (!row) return fail("任务不存在", 404);

  const resource = row.resource_id
    ? await env.DB.prepare("SELECT id, title, kind FROM resources WHERE id = ?").bind(row.resource_id).first()
    : null;

  const payload = {
    id: row.id,
    title: row.title,
    description: row.description,
    resource,
    className: row.class_name,
    dueAt: row.due_at,
    points: row.points,
    status: row.status,
    author: row.author,
    createdAt: row.created_at,
  };

  if (isTeacher(user) && (row.created_by === user.id || isAdmin(user))) {
    const subs = await env.DB.prepare(
      `SELECT s.*, u.display_name, u.avatar, u.username FROM submissions s JOIN users u ON u.id = s.student_id
        WHERE s.assignment_id = ? ORDER BY s.submitted_at DESC`
    )
      .bind(id)
      .all();
    return ok({
      assignment: payload,
      submissions: (subs.results || []).map((s) => ({
        id: s.id,
        studentId: s.student_id,
        student: s.display_name,
        username: s.username,
        avatar: s.avatar,
        content: s.content,
        linkUrl: s.link_url,
        status: s.status,
        score: s.score,
        feedback: s.feedback,
        submittedAt: s.submitted_at,
      })),
    });
  }

  const mine = await env.DB.prepare("SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?")
    .bind(id, user.id)
    .first();
  return ok({
    assignment: payload,
    submission: mine
      ? {
          id: mine.id,
          content: mine.content,
          linkUrl: mine.link_url,
          status: mine.status,
          score: mine.score,
          feedback: mine.feedback,
          submittedAt: mine.submitted_at,
        }
      : null,
  });
}

export async function submitAssignment(env, user, id, req) {
  const assignment = await env.DB.prepare("SELECT * FROM assignments WHERE id = ?").bind(id).first();
  if (!assignment) return fail("任务不存在", 404);
  if (assignment.status !== "open") return fail("任务已关闭，无法提交");
  if (assignment.class_name && assignment.class_name !== user.class_name) return fail("该任务不属于你所在的班级", 403);

  const body = await parseBody(req);
  const content = str(body.content, 2000);
  const linkUrl = str(body.linkUrl, 500) || null;
  if (!content && !linkUrl) return fail("请填写你的答案或作品链接");

  const exists = await env.DB.prepare("SELECT id FROM submissions WHERE assignment_id = ? AND student_id = ?")
    .bind(id, user.id)
    .first();

  if (exists) {
    await env.DB.prepare(
      "UPDATE submissions SET content = ?, link_url = ?, status = 'submitted', submitted_at = ? WHERE id = ?"
    )
      .bind(content, linkUrl, nowIso(), exists.id)
      .run();
    return ok({ id: exists.id, updated: true });
  }

  const sid = uid("s_");
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO submissions (id, assignment_id, student_id, content, link_url, status, submitted_at)
       VALUES (?, ?, ?, ?, ?, 'submitted', ?)`
    ).bind(sid, id, user.id, content, linkUrl, nowIso()),
    env.DB.prepare("UPDATE users SET points = points + 10 WHERE id = ?").bind(user.id),
    env.DB.prepare(
      "INSERT INTO activities (id, user_id, resource_id, action, seconds, day, created_at) VALUES (?, ?, NULL, 'submit', 0, ?, ?)"
    ).bind(uid("a_"), user.id, new Date().toISOString().slice(0, 10), nowIso()),
  ]);
  return ok({ id: sid });
}

export async function gradeSubmission(env, user, submissionId, req) {
  if (!isTeacher(user)) return fail("无权限", 403);
  const row = await env.DB.prepare(
    `SELECT s.*, a.created_by FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.id = ?`
  )
    .bind(submissionId)
    .first();
  if (!row) return fail("提交记录不存在", 404);
  if (row.created_by !== user.id && !isAdmin(user)) return fail("无权批改该任务的作业", 403);

  const body = await parseBody(req);
  const score = clamp(num(body.score, 0), 0, 100);
  const feedback = str(body.feedback, 500);

  const wasGraded = row.status === "graded";
  await env.DB.prepare(
    "UPDATE submissions SET score = ?, feedback = ?, status = 'graded', graded_at = ?, graded_by = ? WHERE id = ?"
  )
    .bind(score, feedback, nowIso(), user.id, submissionId)
    .run();

  if (!wasGraded) {
    await env.DB.prepare("UPDATE users SET points = points + 15 WHERE id = ?").bind(row.student_id).run();
  }
  return ok();
}
