import { hashPassword, verifyPassword } from "../lib/crypto.js";
import { ok, fail, parseBody, str, nowIso } from "../lib/http.js";
import { publicUser, createSession, sessionCookie, destroySession, clearCookie, currentUser } from "../lib/session.js";
import { getSettings, setSetting, isInstalled } from "../lib/db.js";
import { normalizeGuestPages } from "../lib/guest.js";
import { uid } from "../lib/crypto.js";
import { seedDemoData } from "../seed/index.js";
import { getUserPrefs } from "../lib/prefs.js";
import { initialAvatar, normalizeAvatar } from "../lib/avatar.js";
import { setupStatus as oauthSetupStatus } from "./oauth.js";

const loginFails = new Map();

function throttleKey(username) {
  return username.toLowerCase();
}

export function registerFail(username) {
  const key = throttleKey(username);
  const now = Date.now();
  const rec = loginFails.get(key) || { count: 0, until: 0 };
  if (now > rec.until) rec.count = 0;
  rec.count += 1;
  rec.until = now + 10 * 60 * 1000;
  loginFails.set(key, rec);
}

export function isLocked(username) {
  const rec = loginFails.get(throttleKey(username));
  if (!rec) return false;
  if (Date.now() > rec.until) {
    loginFails.delete(throttleKey(username));
    return false;
  }
  return rec.count >= 8;
}

export async function setupStatus(env) {
  const settings = await getSettings(env);
  return ok({
    installed: isInstalled(settings),
    appName: settings.app_name || env.APP_NAME || "云课堂",
    allowRegister: settings.allow_register !== "0",
    guestAccess: settings.guest_access === "1",
    guestPages: settings.guest_access === "1" ? normalizeGuestPages(settings.guest_pages) : [],
    oauth: { github: await oauthSetupStatus(env) },
  });
}

/** 一次请求拿到启动所需的全部状态：站点设置 + 当前用户 + 偏好 */
export async function bootstrap(env, req) {
  // 站点设置和当前用户互不依赖，一起查；oauth 状态复用同一份设置，不再多查一次库
  const settingsPromise = getSettings(env);
  const userPromise = currentUser(env, req).catch(() => null);
  const settings = await settingsPromise;
  const [user, oauth] = await Promise.all([userPromise, setupStatus(env, settings).catch(() => ({ enabled: false, configured: false }))]);
  const prefs = user ? await getUserPrefs(env, user.id).catch(() => null) : null;
  return ok({
    installed: isInstalled(settings),
    appName: settings.app_name || env.APP_NAME || "云课堂",
    allowRegister: settings.allow_register !== "0",
    guestAccess: settings.guest_access === "1",
    guestPages: settings.guest_access === "1" ? normalizeGuestPages(settings.guest_pages) : [],
    oauth: { github: oauth },
    user: user ? publicUser(user) : null,
    prefs,
  });
}

/** 首次部署引导：创建学校与管理员账号 */
export async function setup(env, req) {
  const settings = await getSettings(env);
  if (isInstalled(settings)) return fail("系统已初始化", 409);

  const body = await parseBody(req);
  const appName = str(body.appName, 40) || "云课堂";
  const username = str(body.username, 20);
  const password = String(body.password || "");
  const displayName = str(body.displayName, 20) || "管理员";

  if (!/^[A-Za-z0-9_.-]{3,20}$/.test(username)) return fail("管理员账号需为 3-20 位字母、数字或 _ . -");
  if (password.length < 6) return fail("密码至少 6 位");

  const id = uid("u_");
  await env.DB.prepare(
    `INSERT INTO users (id, username, display_name, password_hash, role, avatar, created_at)
     VALUES (?, ?, ?, ?, 'admin', ?, ?)`
  )
    .bind(id, username, displayName, await hashPassword(password), initialAvatar(displayName), nowIso())
    .run();

  await setSetting(env, "app_name", appName);
  await setSetting(env, "installed_at", nowIso());
  await setSetting(env, "allow_register", "1");
  await setSetting(env, "teacher_code", "");

  if (body.demo === true) {
    await seedDemoData(env, id);
  }

  const session = await createSession(env, id);
  return new Response(
    JSON.stringify({ ok: true, user: { id, username, displayName, role: "admin" } }),
    {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "set-cookie": sessionCookie(session.token, session.expires, req),
        "cache-control": "no-store",
      },
    }
  );
}

export async function register(env, req) {
  const settings = await getSettings(env);
  if (settings.allow_register === "0") return fail("当前已关闭自助注册，请联系老师开通账号", 403);

  const body = await parseBody(req);
  const username = str(body.username, 20);
  const password = String(body.password || "");
  const displayName = str(body.displayName, 20) || username;
  const className = str(body.className, 30);
  const inviteCode = str(body.inviteCode, 40);

  if (!/^[A-Za-z0-9_.-]{3,20}$/.test(username)) return fail("账号需为 3-20 位字母、数字或 _ . -");
  if (password.length < 6) return fail("密码至少 6 位");
  if (displayName.length < 1) return fail("请填写昵称");

  const exists = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first();
  if (exists) return fail("该账号已被占用", 409);

  let role = "student";
  if (inviteCode && settings.teacher_code && inviteCode === settings.teacher_code) role = "teacher";

  const id = uid("u_");
  await env.DB.prepare(
    `INSERT INTO users (id, username, display_name, password_hash, role, class_name, avatar, points, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 10, ?)`
  )
    .bind(
      id,
      username,
      displayName,
      await hashPassword(password),
      role,
      className,
      initialAvatar(displayName),
      nowIso()
    )
    .run();

  const session = await createSession(env, id);
  const row = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  const prefs = await getUserPrefs(env, id);
  return new Response(JSON.stringify({ ok: true, user: publicUser(row), prefs }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "set-cookie": sessionCookie(session.token, session.expires, req),
      "cache-control": "no-store",
    },
  });
}

export async function login(env, req) {
  const body = await parseBody(req);
  const username = str(body.username, 40);
  const password = String(body.password || "");
  if (!username || !password) return fail("请输入账号和密码");

  if (isLocked(username)) return fail("尝试次数过多，请 10 分钟后再试", 429);

  const row = await env.DB.prepare("SELECT * FROM users WHERE username = ?").bind(username).first();
  if (!row) {
    registerFail(username);
    return fail("账号或密码不正确", 401);
  }
  if (row.is_active !== 1) return fail("账号已被停用，请联系管理员", 403);

  const valid = await verifyPassword(password, row.password_hash);
  if (!valid) {
    registerFail(username);
    return fail("账号或密码不正确", 401);
  }

  loginFails.delete(throttleKey(username));
  await env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").bind(nowIso(), row.id).run();
  const session = await createSession(env, row.id);
  const prefs = await getUserPrefs(env, row.id);
  return new Response(JSON.stringify({ ok: true, user: publicUser(row), prefs }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "set-cookie": sessionCookie(session.token, session.expires, req),
      "cache-control": "no-store",
    },
  });
}

export async function logout(env, req) {
  await destroySession(env, req);
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "set-cookie": clearCookie(req),
      "cache-control": "no-store",
    },
  });
}

export async function updateMe(env, user, req) {
  const body = await parseBody(req);
  const displayName = str(body.displayName, 20) || user.display_name;
  const className = str(body.className, 30);
  let avatar = user.avatar;
  if (body.avatar !== undefined) {
    const rawAvatar = typeof body.avatar === "string" ? body.avatar.trim() : "";
    avatar = normalizeAvatar(rawAvatar);
    if (!avatar) return fail("头像图片不合法，请重新选择或上传", 400);
  }
  const bio = str(body.bio, 120);
  await env.DB.prepare("UPDATE users SET display_name = ?, class_name = ?, avatar = ?, bio = ? WHERE id = ?")
    .bind(displayName, className, avatar, bio, user.id)
    .run();
  const row = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(user.id).first();
  return ok({ user: publicUser(row) });
}

export async function changePassword(env, user, req) {
  const body = await parseBody(req);
  const oldPassword = String(body.oldPassword || "");
  const newPassword = String(body.newPassword || "");
  if (newPassword.length < 6) return fail("新密码至少 6 位");

  const row = await env.DB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(user.id).first();
  if (!(await verifyPassword(oldPassword, row.password_hash))) return fail("原密码不正确", 403);

  await env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?")
    .bind(await hashPassword(newPassword), user.id)
    .run();
  await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id).run();
  const session = await createSession(env, user.id);
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "set-cookie": sessionCookie(session.token, session.expires, req),
      "cache-control": "no-store",
    },
  });
}
