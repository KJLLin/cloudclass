import { hashPassword, uid } from "../lib/crypto.js";
import { ok, fail, parseBody, str, num, nowIso } from "../lib/http.js";
import { isAdmin } from "../lib/session.js";
import { getSettings, setSetting } from "../lib/db.js";
import { normalizeGuestPages } from "../lib/guest.js";
import { githubConfig } from "../lib/oauth_config.js";
import { initialAvatar } from "../lib/avatar.js";

export async function listUsers(env, user, url) {
  if (!isAdmin(user)) return fail("需要管理员权限", 403);
  const keyword = str(url.searchParams.get("q"), 40);
  const role = str(url.searchParams.get("role"), 20);
  const where = [];
  const args = [];
  if (keyword) {
    where.push("(username LIKE ? OR display_name LIKE ? OR class_name LIKE ?)");
    const like = `%${keyword}%`;
    args.push(like, like, like);
  }
  if (["student", "teacher", "admin"].includes(role)) {
    where.push("role = ?");
    args.push(role);
  }
  const rows = await env.DB.prepare(
    `SELECT id, username, display_name, role, class_name, avatar, points, is_active, created_at, last_seen_at
       FROM users ${where.length ? "WHERE " + where.join(" AND ") : ""}
      ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'teacher' THEN 1 ELSE 2 END, created_at DESC
      LIMIT 300`
  )
    .bind(...args)
    .all();

  return ok({
    items: (rows.results || []).map((r) => ({
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      role: r.role,
      className: r.class_name,
      avatar: r.avatar,
      points: r.points,
      isActive: r.is_active === 1,
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
    })),
  });
}

export async function createUser(env, user, req) {
  if (!isAdmin(user)) return fail("需要管理员权限", 403);
  const body = await parseBody(req);
  const username = str(body.username, 20);
  const password = String(body.password || "");
  const displayName = str(body.displayName, 20) || username;
  const role = ["student", "teacher", "admin"].includes(str(body.role, 10)) ? str(body.role, 10) : "student";
  const className = str(body.className, 30);

  if (!/^[A-Za-z0-9_.-]{3,20}$/.test(username)) return fail("账号需为 3-20 位字母、数字或 _ . -");
  if (password.length < 6) return fail("密码至少 6 位");
  const exists = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first();
  if (exists) return fail("该账号已存在", 409);

  await env.DB.prepare(
    `INSERT INTO users (id, username, display_name, password_hash, role, class_name, avatar, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(uid("u_"), username, displayName, await hashPassword(password), role, className, initialAvatar(displayName), nowIso())
    .run();
  return ok();
}

export async function updateUser(env, user, id, req) {
  if (!isAdmin(user)) return fail("需要管理员权限", 403);
  const target = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  if (!target) return fail("用户不存在", 404);

  const body = await parseBody(req);
  const role = ["student", "teacher", "admin"].includes(str(body.role, 10)) ? str(body.role, 10) : target.role;
  const displayName = str(body.displayName, 20) || target.display_name;
  const className = body.className === undefined ? target.class_name : str(body.className, 30);
  const isActive = body.isActive === undefined ? target.is_active : body.isActive ? 1 : 0;
  const points = body.points === undefined ? target.points : Math.max(0, num(body.points, target.points));

  if (target.id === user.id && (role !== "admin" || isActive === 0)) {
    return fail("不能取消自己的管理员身份或停用自己");
  }

  await env.DB.prepare(
    "UPDATE users SET role = ?, display_name = ?, class_name = ?, is_active = ?, points = ? WHERE id = ?"
  )
    .bind(role, displayName, className, isActive, points, id)
    .run();

  if (body.password) {
    if (String(body.password).length < 6) return fail("新密码至少 6 位");
    await env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?")
      .bind(await hashPassword(String(body.password)), id)
      .run();
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
  }
  return ok();
}

export async function deleteUser(env, user, id) {
  if (!isAdmin(user)) return fail("需要管理员权限", 403);
  if (id === user.id) return fail("不能删除自己");
  const target = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  if (!target) return fail("用户不存在", 404);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id),
    env.DB.prepare("DELETE FROM api_tokens WHERE user_id = ?").bind(id),
    env.DB.prepare("DELETE FROM submissions WHERE student_id = ?").bind(id),
    env.DB.prepare("DELETE FROM comments WHERE user_id = ?").bind(id),
    env.DB.prepare("DELETE FROM likes WHERE user_id = ?").bind(id),
    env.DB.prepare("DELETE FROM activities WHERE user_id = ?").bind(id),
  ]);
  return ok();
}

export async function settings(env, user) {
  if (!isAdmin(user)) return fail("需要管理员权限", 403);
  const s = await getSettings(env);
  const cfg = githubConfig(env, s);
  return ok({
    settings: {
      appName: s.app_name || "云课堂",
      allowRegister: s.allow_register !== "0",
      teacherCode: s.teacher_code || "",
      guestAccess: s.guest_access === "1",
      guestPages: normalizeGuestPages(s.guest_pages),
      oauthGithubEnabled: s.oauth_github === "1",
      oauthGithubConfigured: cfg.configured,
      oauthGithubClientId: s.oauth_github_client_id || "",
      oauthGithubEffectiveClientId: cfg.clientId,
      oauthGithubClientIdSource: cfg.clientIdSource,
      oauthGithubSecretSet: cfg.secretSource !== "none",
      oauthGithubSecretSource: cfg.secretSource,
      oauthGithubStoredSecret: cfg.storedSecret,
      installedAt: s.installed_at || "",
    },
  });
}

export async function saveSettings(env, user, req) {
  if (!isAdmin(user)) return fail("需要管理员权限", 403);
  const body = await parseBody(req);
  if (body.appName !== undefined) await setSetting(env, "app_name", str(body.appName, 40) || "云课堂");
  if (body.allowRegister !== undefined) await setSetting(env, "allow_register", body.allowRegister ? "1" : "0");
  if (body.teacherCode !== undefined) await setSetting(env, "teacher_code", str(body.teacherCode, 40));

  const oauthCurrent = await getSettings(env);
  const oauthNext = { ...oauthCurrent };
  if (body.oauthGithubClientId !== undefined) {
    oauthNext.oauth_github_client_id = str(body.oauthGithubClientId, 120);
  }
  if (body.oauthGithubClientSecret !== undefined) {
    const secret = str(body.oauthGithubClientSecret, 255);
    if (secret) oauthNext.oauth_github_client_secret = secret;
  }
  if (body.oauthGithubClearSecret) {
    oauthNext.oauth_github_client_secret = "";
  }
  const willEnable =
    body.oauthGithub === undefined
      ? oauthCurrent.oauth_github === "1"
      : body.oauthGithub === true || body.oauthGithub === 1 || body.oauthGithub === "1";
  if (willEnable && !githubConfig(env, oauthNext).configured) {
    if (oauthCurrent.oauth_github === "1" && body.oauthGithub === undefined) {
      return fail("GitHub 登录正在使用这组凭据，请先关闭开关再清除 Secret", 400);
    }
    return fail("开启 GitHub 登录前，需要有效的 Client ID 与 Client Secret", 400);
  }

  if (body.oauthGithubClientId !== undefined) {
    await setSetting(env, "oauth_github_client_id", oauthNext.oauth_github_client_id);
  }
  if (oauthNext.oauth_github_client_secret !== oauthCurrent.oauth_github_client_secret) {
    await setSetting(env, "oauth_github_client_secret", oauthNext.oauth_github_client_secret);
  }
  if (body.oauthGithub !== undefined) {
    await setSetting(env, "oauth_github", willEnable ? "1" : "0");
  }

  if (body.guestPages !== undefined || body.guestAccess !== undefined) {
    const current = await getSettings(env);
    const pages = body.guestPages === undefined ? normalizeGuestPages(current.guest_pages) : normalizeGuestPages(body.guestPages);
    const enabled =
      body.guestAccess === undefined
        ? current.guest_access === "1"
        : body.guestAccess === true || body.guestAccess === 1 || body.guestAccess === "1";
    if (enabled && pages.length === 0) return fail("开放访客浏览前，至少选择一个页面");
    await setSetting(env, "guest_pages", JSON.stringify(pages));
    await setSetting(env, "guest_access", enabled ? "1" : "0");
  }
  return ok();
}

export async function myResources(env, user) {
  const rows = await env.DB.prepare(
    `SELECT r.id, r.title, r.kind, r.cover, r.views, r.likes, r.status, r.created_at,
            (SELECT COUNT(*) FROM comments c WHERE c.resource_id = r.id) AS comment_count
       FROM resources r WHERE r.author_id = ? ORDER BY r.created_at DESC LIMIT 100`
  )
    .bind(user.id)
    .all();
  return ok({
    items: (rows.results || []).map((r) => ({
      id: r.id,
      title: r.title,
      kind: r.kind,
      cover: r.cover,
      views: r.views,
      likes: r.likes,
      status: r.status,
      commentCount: r.comment_count,
      createdAt: r.created_at,
    })),
  });
}
