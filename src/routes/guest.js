import { ok, json, fail, num, today } from "../lib/http.js";
import { getSettings } from "../lib/db.js";
import { guestConfig, guestPageEnabled } from "../lib/guest.js";
import { listResources, getResource } from "./resources.js";
import { listAnnouncements } from "./social.js";

const GUEST_CACHE = "no-store";

async function gate(env, key) {
  const config = await guestConfig(env);
  if (!config.enabled) return { error: fail("访客浏览已关闭", 403, { code: "guest_off" }) };
  if (!guestPageEnabled(config, key)) return { error: fail("此页面未开放给访客", 403, { code: "guest_page" }) };
  return { config };
}

/** 访客端最先拿到的状态：是否开放、开放了哪些页面 */
export async function session(env) {
  const config = await guestConfig(env);
  const settings = await getSettings(env);
  return ok({
    enabled: config.enabled,
    pages: config.enabled ? config.pages : [],
    appName: settings.app_name || env.APP_NAME || "云课堂",
  });
}

function scrubResource(item) {
  const { className, visibility, status, authorId, ...rest } = item;
  return rest;
}

export async function overview(env) {
  const { error } = await gate(env, "home");
  if (error) return error;

  const [resCount, stuCount, teaCount, views, latest, featured, ann] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS n FROM resources WHERE status = 'published' AND visibility = 'public'").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'student' AND is_active = 1").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role IN ('teacher','admin') AND is_active = 1").first(),
    env.DB.prepare("SELECT COALESCE(SUM(views),0) AS n FROM resources WHERE status = 'published' AND visibility = 'public'").first(),
    env.DB.prepare(
      `SELECT r.id, r.title, r.summary, r.kind, r.category, r.tags, r.cover, r.views, r.likes,
              r.featured, r.link_url, r.created_at, r.updated_at, (r.content IS NOT NULL) AS has_file,
              r.nested,
              (CASE WHEN (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) > 1
                        AND ( r.entry_generated = 1
                           OR ( EXISTS (SELECT 1 FROM resource_files f WHERE f.resource_id = r.id AND lower(f.path) = 'index.html')
                                AND (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id AND (lower(f.path) LIKE '%.html' OR lower(f.path) LIKE '%.htm')) > 1 ) )
                    THEN (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) - 1
                    ELSE (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) END) AS file_count,
              (SELECT COUNT(*) FROM comments c WHERE c.resource_id = r.id) AS comment_count,
              u.display_name AS author, u.avatar AS author_avatar
         FROM resources r JOIN users u ON u.id = r.author_id
        WHERE r.status = 'published' AND r.visibility = 'public'
        ORDER BY r.created_at DESC LIMIT 8`
    ).all(),
    env.DB.prepare(
      `SELECT r.id, r.title, r.summary, r.kind, r.category, r.tags, r.cover, r.views, r.likes,
              r.featured, r.link_url, r.created_at, r.updated_at, (r.content IS NOT NULL) AS has_file,
              r.nested,
              (CASE WHEN (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) > 1
                        AND ( r.entry_generated = 1
                           OR ( EXISTS (SELECT 1 FROM resource_files f WHERE f.resource_id = r.id AND lower(f.path) = 'index.html')
                                AND (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id AND (lower(f.path) LIKE '%.html' OR lower(f.path) LIKE '%.htm')) > 1 ) )
                    THEN (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) - 1
                    ELSE (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) END) AS file_count,
              (SELECT COUNT(*) FROM comments c WHERE c.resource_id = r.id) AS comment_count,
              u.display_name AS author, u.avatar AS author_avatar
         FROM resources r JOIN users u ON u.id = r.author_id
        WHERE r.status = 'published' AND r.visibility = 'public'
        ORDER BY r.featured DESC, r.likes DESC, r.views DESC LIMIT 4`
    ).all(),
    env.DB.prepare(
      `SELECT n.id, n.title, n.content, n.pinned, n.created_at, u.display_name AS author
         FROM announcements n JOIN users u ON u.id = n.author_id
        WHERE n.class_name = ''
        ORDER BY n.pinned DESC, n.created_at DESC LIMIT 6`
    ).all()
  ]);

  return json(
    {
      ok: true,
      stats: {
        resources: resCount ? resCount.n : 0,
        students: stuCount ? stuCount.n : 0,
        teachers: teaCount ? teaCount.n : 0,
        views: views ? views.n : 0,
      },
      latest: (latest.results || []).map((r) => scrubResource(mapGuestResource(r))),
      featured: (featured.results || []).map((r) => scrubResource(mapGuestResource(r))),
      announcements: (ann.results || []).map((r) => ({
        id: r.id,
        title: r.title,
        content: r.content,
        pinned: r.pinned === 1,
        author: r.author,
        createdAt: r.created_at,
      })),
    },
    200,
    { "cache-control": GUEST_CACHE }
  );
}

export async function resources(env, url) {
  const { error } = await gate(env, "library");
  if (error) return error;
  const resp = await listResources(env, null, url);
  const body = await resp.json();
  if (!body.ok) return resp;
  return json(
    { ok: true, items: (body.items || []).map((r) => scrubResource(r)), total: body.total, page: body.page, size: body.size },
    200,
    { "cache-control": GUEST_CACHE }
  );
}

export async function resource(env, id) {
  const { error } = await gate(env, "library");
  if (error) return error;
  const resp = await getResource(env, null, id);
  const body = await resp.json();
  if (!body.ok) return resp;
  return json({ ok: true, resource: scrubResource(body.resource) }, 200, { "cache-control": GUEST_CACHE });
}

export async function announcements(env, url) {
  const { error } = await gate(env, "announcements");
  if (error) return error;
  const resp = await listAnnouncements(env, null, url);
  return new Response(resp.body, {
    status: resp.status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": GUEST_CACHE },
  });
}

export async function leaderboard(env, url) {
  const { error } = await gate(env, "leaderboard");
  if (error) return error;

  const range = url.searchParams.get("range") === "all" ? "all" : "week";
  const since = today(-6);
  const rows =
    range === "week"
      ? await env.DB.prepare(
          `SELECT u.points, COALESCE(SUM(a.seconds),0) AS seconds,
                  COUNT(CASE WHEN a.action = 'study' THEN 1 END) AS sessions
             FROM users u LEFT JOIN activities a ON a.user_id = u.id AND a.day >= ?
            WHERE u.role = 'student' AND u.is_active = 1
            GROUP BY u.id ORDER BY seconds DESC, u.points DESC LIMIT 12`
        )
          .bind(since)
          .all()
      : await env.DB.prepare(
          `SELECT u.points, COALESCE(SUM(a.seconds),0) AS seconds, 0 AS sessions
             FROM users u LEFT JOIN activities a ON a.user_id = u.id
            WHERE u.role = 'student' AND u.is_active = 1
            GROUP BY u.id ORDER BY u.points DESC, seconds DESC LIMIT 12`
        ).all();

  return json(
    {
      ok: true,
      range,
      items: (rows.results || []).map((r, i) => ({
        rank: i + 1,
        name: `匿名同学 ${String(i + 1).padStart(2, "0")}`,
        points: r.points || 0,
        seconds: num(r.seconds, 0),
        sessions: num(r.sessions, 0),
      })),
    },
    200,
    { "cache-control": GUEST_CACHE }
  );
}

function mapGuestResource(row) {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    kind: row.kind,
    category: row.category,
    tags: row.tags ? String(row.tags).split(",").filter(Boolean) : [],
    cover: row.cover,
    views: row.views || 0,
    likes: row.likes || 0,
    featured: row.featured === 1,
    hasFile: Boolean(row.has_file) || (row.file_count || 0) > 0,
    fileCount: row.file_count || 0,
    linkUrl: row.link_url || "",
    author: row.author || "未知",
    authorAvatar: row.author_avatar || "grad",
    commentCount: row.comment_count || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
