import { sha256, randomToken } from "./crypto.js";
import { getCookie, cookieHeader, nowIso } from "./http.js";

export const COOKIE_NAME = "cc_session";
const SESSION_DAYS = 30;

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    className: row.class_name,
    avatar: row.avatar,
    bio: row.bio,
    points: row.points,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
  };
}

export async function createSession(env, userId) {
  const token = randomToken(32);
  const expires = Date.now() + SESSION_DAYS * 86400000;
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), userId, expires, nowIso())
    .run();
  return { token, expires };
}

export function sessionCookie(token, expires, req) {
  const secure = req ? new URL(req.url).protocol === "https:" : true;
  return cookieHeader(COOKIE_NAME, token, {
    maxAge: Math.floor((expires - Date.now()) / 1000) || SESSION_DAYS * 86400,
    secure,
  });
}

export function clearCookie(req) {
  const secure = req ? new URL(req.url).protocol === "https:" : true;
  return cookieHeader(COOKIE_NAME, "", { maxAge: 0, secure });
}

export async function destroySession(env, req) {
  const token = getCookie(req, COOKIE_NAME);
  if (!token) return;
  await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(await sha256(token)).run();
}

export async function currentUser(env, req) {
  const token = getCookie(req, COOKIE_NAME);
  if (!token) return null;
  const hash = await sha256(token);
  const row = await env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > ? AND u.is_active = 1`
  )
    .bind(hash, Date.now())
    .first();
  return row || null;
}

export function isTeacher(user) {
  return Boolean(user && (user.role === "teacher" || user.role === "admin"));
}

export function isAdmin(user) {
  return Boolean(user && user.role === "admin");
}
