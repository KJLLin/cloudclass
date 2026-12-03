import { ok, fail, parseBody, json } from "../lib/http.js";
import { publicUser } from "../lib/session.js";
import { getUserPrefs, saveUserPrefs } from "../lib/prefs.js";

export async function getPrefs(env, user) {
  return ok({ prefs: await getUserPrefs(env, user.id) });
}

export async function updatePrefs(env, user, req) {
  const body = await parseBody(req);
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("设置格式不正确");
  const prefs = await saveUserPrefs(env, user.id, body);
  return ok({ prefs });
}

/** 导出个人数据：账号、设置、学习记录、作业、点赞、评论、发布过的资源 */
export async function exportData(env, user) {
  const [prefs, activities, submissions, likes, comments, resources] = await Promise.all([
    getUserPrefs(env, user.id),
    env.DB.prepare(
      `SELECT a.day, a.action, a.seconds, a.created_at, r.title
         FROM activities a LEFT JOIN resources r ON r.id = a.resource_id
        WHERE a.user_id = ? ORDER BY a.created_at DESC LIMIT 2000`
    )
      .bind(user.id)
      .all(),
    env.DB.prepare(
      `SELECT s.id, s.assignment_id, a.title AS assignment_title, s.content, s.link_url,
              s.status, s.score, s.feedback, s.submitted_at, s.graded_at
         FROM submissions s LEFT JOIN assignments a ON a.id = s.assignment_id
        WHERE s.student_id = ? ORDER BY s.submitted_at DESC`
    )
      .bind(user.id)
      .all(),
    env.DB.prepare(
      `SELECT l.created_at, r.title FROM likes l LEFT JOIN resources r ON r.id = l.resource_id
        WHERE l.user_id = ? ORDER BY l.created_at DESC`
    )
      .bind(user.id)
      .all(),
    env.DB.prepare(
      `SELECT c.created_at, c.content, r.title FROM comments c LEFT JOIN resources r ON r.id = c.resource_id
        WHERE c.user_id = ? ORDER BY c.created_at DESC`
    )
      .bind(user.id)
      .all(),
    env.DB.prepare(
      `SELECT id, title, kind, category, status, visibility, views, likes, created_at, updated_at
         FROM resources WHERE author_id = ? ORDER BY created_at DESC`
    )
      .bind(user.id)
      .all(),
  ]);

  const payload = {
    app: "云课堂",
    exportedAt: new Date().toISOString(),
    account: publicUser(user),
    preferences: prefs,
    activities: (activities.results || []).map((r) => ({
      day: r.day,
      action: r.action,
      seconds: r.seconds,
      resourceTitle: r.title || null,
      at: r.created_at,
    })),
    submissions: (submissions.results || []).map((r) => ({
      assignment: r.assignment_title || r.assignment_id,
      content: r.content,
      link: r.link_url || null,
      status: r.status,
      score: r.score,
      feedback: r.feedback,
      submittedAt: r.submitted_at,
      gradedAt: r.graded_at,
    })),
    likes: (likes.results || []).map((r) => ({ resourceTitle: r.title || null, at: r.created_at })),
    comments: (comments.results || []).map((r) => ({
      resourceTitle: r.title || null,
      content: r.content,
      at: r.created_at,
    })),
    publishedResources: (resources.results || []).map((r) => ({
      id: r.id,
      title: r.title,
      kind: r.kind,
      category: r.category,
      status: r.status,
      visibility: r.visibility,
      views: r.views,
      likes: r.likes,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  };

  const stamp = payload.exportedAt.slice(0, 10);
  return json(payload, 200, {
    "content-disposition": `attachment; filename="cloudclass-${user.username}-${stamp}.json"`,
  });
}

/** 清空学习记录（时长、打开、连续天数），不可撤销 */
export async function clearActivity(env, user) {
  const res = await env.DB.prepare("DELETE FROM activities WHERE user_id = ?").bind(user.id).run();
  return ok({ deleted: res?.meta?.changes ?? 0 });
}
