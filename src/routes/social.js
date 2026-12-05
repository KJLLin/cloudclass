import { uid } from "../lib/crypto.js";
import { ok, fail, parseBody, str, num, today, nowIso } from "../lib/http.js";
import { isTeacher, isAdmin } from "../lib/session.js";
import { normalizePrefs } from "../lib/prefs.js";

export async function listAnnouncements(env, user, url) {
  const limit = Math.min(num(url.searchParams.get("limit"), 20), 50);
  const rows = await env.DB.prepare(
    `SELECT n.*, u.display_name AS author, u.avatar
       FROM announcements n JOIN users u ON u.id = n.author_id
      WHERE n.class_name = '' OR n.class_name = ?
      ORDER BY n.pinned DESC, n.created_at DESC LIMIT ?`
  )
    .bind((user && user.class_name) || "\u0000", limit)
    .all();
  return ok({
    items: (rows.results || []).map((r) => ({
      id: r.id,
      title: r.title,
      content: r.content,
      className: r.class_name,
      pinned: r.pinned === 1,
      author: r.author,
      avatar: r.avatar,
      createdAt: r.created_at,
    })),
  });
}

export async function createAnnouncement(env, user, req) {
  if (!isTeacher(user)) return fail("只有教师可以发布公告", 403);
  const body = await parseBody(req);
  const title = str(body.title, 60);
  const content = str(body.content, 2000);
  if (title.length < 2) return fail("请填写公告标题");
  await env.DB.prepare(
    "INSERT INTO announcements (id, title, content, author_id, class_name, pinned, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  )
    .bind(uid("n_"), title, content, user.id, str(body.className, 30), body.pinned ? 1 : 0, nowIso())
    .run();
  return ok();
}

export async function deleteAnnouncement(env, user, id) {
  const row = await env.DB.prepare("SELECT * FROM announcements WHERE id = ?").bind(id).first();
  if (!row) return fail("公告不存在", 404);
  if (row.author_id !== user.id && !isAdmin(user)) return fail("无权删除", 403);
  await env.DB.prepare("DELETE FROM announcements WHERE id = ?").bind(id).run();
  return ok();
}

/** 首页聚合数据 */
export async function overview(env, user) {
  const classKey = user.class_name || "\u0000";

  const [resCount, stuCount, teaCount, myStudy, mySubs, pending, recent, featured, ann] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM resources WHERE status = 'published' AND (visibility = 'public' OR class_name = ?)")
      .bind(classKey)
      .first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND is_active = 1").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role IN ('teacher','admin') AND is_active = 1").first(),
    env.DB.prepare("SELECT COALESCE(SUM(seconds),0) AS s FROM activities WHERE user_id = ?").bind(user.id).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE student_id = ?").bind(user.id).first(),
    env.DB.prepare(
      `SELECT COUNT(*) AS n FROM assignments a
        WHERE a.status = 'open' AND (a.class_name = '' OR a.class_name = ?)
          AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.id AND s.student_id = ?)`
    )
      .bind(classKey, user.id)
      .first(),
    env.DB.prepare(
      `SELECT r.id, r.title, r.summary, r.kind, r.category, r.cover, r.views, r.created_at, u.display_name AS author
         FROM resources r JOIN users u ON u.id = r.author_id
        WHERE r.status = 'published' AND (r.visibility = 'public' OR r.class_name = ?)
        ORDER BY r.created_at DESC LIMIT 8`
    )
      .bind(classKey)
      .all(),
    env.DB.prepare(
      `SELECT r.id, r.title, r.summary, r.kind, r.category, r.cover, r.views, r.likes, r.created_at, u.display_name AS author
         FROM resources r JOIN users u ON u.id = r.author_id
        WHERE r.status = 'published' AND (r.visibility = 'public' OR r.class_name = ?)
        ORDER BY r.featured DESC, r.likes DESC, r.views DESC LIMIT 6`
    )
      .bind(classKey)
      .all(),
    env.DB.prepare(
      `SELECT n.id, n.title, n.content, n.pinned, n.created_at, u.display_name AS author
         FROM announcements n JOIN users u ON u.id = n.author_id
        WHERE n.class_name = '' OR n.class_name = ?
        ORDER BY n.pinned DESC, n.created_at DESC LIMIT 4`
    )
      .bind(classKey)
      .all(),
  ]);

  const toCard = (r) => ({
    id: r.id,
    title: r.title,
    summary: r.summary || "",
    kind: r.kind,
    category: r.category,
    cover: r.cover,
    views: r.views,
    likes: r.likes || 0,
    author: r.author,
    createdAt: r.created_at,
  });

  return ok({
    stats: {
      resources: resCount?.n || 0,
      students: stuCount?.n || 0,
      teachers: teaCount?.n || 0,
      myMinutes: Math.round((myStudy?.s || 0) / 60),
      mySubmissions: mySubs?.n || 0,
      pendingTasks: pending?.n || 0,
    },
    recent: (recent.results || []).map(toCard),
    featured: (featured.results || []).map(toCard),
    announcements: (ann.results || []).map((r) => ({
      id: r.id,
      title: r.title,
      content: r.content,
      pinned: r.pinned === 1,
      author: r.author,
      createdAt: r.created_at,
    })),
  });
}

export async function leaderboard(env, user, url) {
  const range = url.searchParams.get("range") === "all" ? "all" : "week";
  const scope = url.searchParams.get("scope") === "class" ? "class" : "all";
  const since = today(-6);

  const params = [];
  let classSql = "";
  if (scope === "class" && user.class_name) {
    classSql = "AND u.class_name = ?";
    params.push(user.class_name);
  }

  const rows =
    range === "week"
      ? await env.DB.prepare(
          `SELECT u.id, u.display_name, u.avatar, u.class_name, u.points, p.data AS prefs,
                  COALESCE(SUM(a.seconds),0) AS seconds,
                  COUNT(CASE WHEN a.action = 'study' THEN 1 END) AS sessions
             FROM users u LEFT JOIN activities a ON a.user_id = u.id AND a.day >= ?
             LEFT JOIN user_prefs p ON p.user_id = u.id
            WHERE u.role = 'student' AND u.is_active = 1 ${classSql}
            GROUP BY u.id
            ORDER BY seconds DESC, u.points DESC LIMIT 20`
        )
          .bind(since, ...params)
          .all()
      : await env.DB.prepare(
          `SELECT u.id, u.display_name, u.avatar, u.class_name, u.points, p.data AS prefs,
                  COALESCE(SUM(a.seconds),0) AS seconds, 0 AS sessions
             FROM users u LEFT JOIN activities a ON a.user_id = u.id
             LEFT JOIN user_prefs p ON p.user_id = u.id
            WHERE u.role = 'student' AND u.is_active = 1 ${classSql}
            GROUP BY u.id
            ORDER BY u.points DESC, seconds DESC LIMIT 20`
        )
          .bind(...params)
          .all();

  return ok({
    range,
    scope,
    items: (rows.results || []).map((r, i) => {
      const p = safePrefs(r.prefs);
      return {
      rank: i + 1,
      id: r.id,
      name: p.anonymousBoard ? "匿名同学" : r.display_name,
      avatar: p.anonymousBoard ? "anon" : r.avatar,
      className: p.hideClass ? "" : r.class_name,
      anonymous: p.anonymousBoard,
      points: r.points,
      minutes: Math.round((r.seconds || 0) / 60),
      sessions: r.sessions || 0,
      isMe: r.id === user.id,
      };
    }),
  });
}

const BADGES = [
  { key: "newcomer", name: "新同学", desc: "加入云课堂", check: (s) => true },
  { key: "explorer", name: "探索者", desc: "体验 10 个资源", check: (s) => s.views >= 10 },
  { key: "marathon", name: "学习马拉松", desc: "累计学习 60 分钟", check: (s) => s.minutes >= 60 },
  { key: "homework", name: "作业达人", desc: "提交 5 次作业", check: (s) => s.submissions >= 5 },
  { key: "perfect", name: "满分选手", desc: "拿到 3 次 90 分以上", check: (s) => s.highScores >= 3 },
  { key: "social", name: "热评青年", desc: "发表 5 条评论", check: (s) => s.comments >= 5 },
  { key: "streak", name: "坚持不懈", desc: "连续 5 天来学习", check: (s) => s.streak >= 5 },
  { key: "author", name: "内容创作者", desc: "发布 3 个教学资源", check: (s) => s.published >= 3 },
];

export async function profile(env, user) {
  const [views, minutes, submissions, highScores, comments, published, days] = await Promise.all([
    env.DB.prepare("SELECT COUNT(DISTINCT resource_id) AS n FROM activities WHERE user_id = ? AND action = 'view'")
      .bind(user.id)
      .first(),
    env.DB.prepare("SELECT COALESCE(SUM(seconds),0) AS s FROM activities WHERE user_id = ?").bind(user.id).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE student_id = ?").bind(user.id).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE student_id = ? AND score >= 90").bind(user.id).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM comments WHERE user_id = ?").bind(user.id).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM resources WHERE author_id = ? AND status = 'published'").bind(user.id).first(),
    env.DB.prepare("SELECT DISTINCT day FROM activities WHERE user_id = ? ORDER BY day DESC LIMIT 60").bind(user.id).all(),
  ]);

  const dayList = (days.results || []).map((d) => d.day);
  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 60; i++) {
    const key = new Date(cursor.getTime() - i * 86400000).toISOString().slice(0, 10);
    if (dayList.includes(key)) streak += 1;
    else if (i > 0) break;
  }

  const stats = {
    views: views?.n || 0,
    minutes: Math.round((minutes?.s || 0) / 60),
    submissions: submissions?.n || 0,
    highScores: highScores?.n || 0,
    comments: comments?.n || 0,
    published: published?.n || 0,
    streak,
  };

  const history = await env.DB.prepare(
    `SELECT r.id, r.title, r.kind, r.cover, MAX(a.created_at) AS at
       FROM activities a JOIN resources r ON r.id = a.resource_id
      WHERE a.user_id = ? AND a.action IN ('view','study')
      GROUP BY r.id ORDER BY at DESC LIMIT 12`
  )
    .bind(user.id)
    .all();

  const heat = await env.DB.prepare(
    `SELECT day, SUM(seconds) AS seconds FROM activities WHERE user_id = ? AND day >= ? GROUP BY day`
  )
    .bind(user.id, today(-34))
    .all();

  return ok({
    stats,
    badges: BADGES.map((b) => ({ key: b.key, name: b.name, desc: b.desc, earned: b.check(stats) })),
    history: (history.results || []).map((r) => ({
      id: r.id,
      title: r.title,
      kind: r.kind,
      cover: r.cover,
      at: r.at,
    })),
    heat: (heat.results || []).map((r) => ({ day: r.day, seconds: r.seconds || 0 })),
  });
}

export async function adminOverview(env) {
  const [users, resources, submissions, active] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM users").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM resources").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM submissions").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE last_seen_at >= ?").bind(today(-6)).first(),
  ]);
  const byRole = await env.DB.prepare("SELECT role, COUNT(*) AS n FROM users GROUP BY role").all();
  const byKind = await env.DB.prepare("SELECT kind, COUNT(*) AS n FROM resources GROUP BY kind").all();
  const daily = await env.DB.prepare(
    "SELECT day, COUNT(*) AS n, SUM(seconds) AS seconds FROM activities WHERE day >= ? GROUP BY day ORDER BY day"
  )
    .bind(today(-13))
    .all();

  return ok({
    totals: {
      users: users?.n || 0,
      resources: resources?.n || 0,
      submissions: submissions?.n || 0,
      activeUsers: active?.n || 0,
    },
    byRole: byRole.results || [],
    byKind: byKind.results || [],
    daily: (daily.results || []).map((d) => ({ day: d.day, actions: d.n, minutes: Math.round((d.seconds || 0) / 60) })),
  });
}

function safePrefs(raw) {
  try {
    return normalizePrefs(raw || null);
  } catch {
    return normalizePrefs(null);
  }
}
