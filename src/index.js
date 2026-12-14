import { ensureSchema, getSettings, isInstalled } from "./lib/db.js";
import { ok, fail, json } from "./lib/http.js";
import { currentUser, publicUser } from "./lib/session.js";
import { apiTokenUser } from "./lib/api_token.js";

import * as auth from "./routes/auth.js";
import * as res from "./routes/resources.js";
import * as tasks from "./routes/assignments.js";
import * as social from "./routes/social.js";
import * as admin from "./routes/admin.js";
import * as apiTokens from "./routes/api_tokens.js";
import * as prefs from "./routes/prefs.js";
import * as guest from "./routes/guest.js";
import * as checkin from "./routes/checkin.js";
import * as cards from "./routes/cards.js";
import * as oauth from "./routes/oauth.js";
import * as today from "./routes/today.js";
import { getUserPrefs } from "./lib/prefs.js";

const routes = [];

function add(method, path, handler, opts = {}) {
  const parts = path.split("/").filter(Boolean).slice(1); // 去掉开头的 api
  routes.push({ method, parts, handler, auth: Boolean(opts.auth), role: opts.role || null });
}

const onlyTeacher = { auth: true, role: "teacher" };

// ---------- 系统 ----------
add("GET", "/api/health", async () => ok({ time: new Date().toISOString() }));
add("GET", "/api/today", (ctx) => today.today(ctx.env));
add("GET", "/api/setup/status", (ctx) => auth.setupStatus(ctx.env));
add("GET", "/api/bootstrap", (ctx) => auth.bootstrap(ctx.env, ctx.req));
add("POST", "/api/setup", (ctx) => auth.setup(ctx.env, ctx.req));

// ---------- 账号 ----------
add("POST", "/api/auth/register", (ctx) => auth.register(ctx.env, ctx.req));
add("POST", "/api/auth/login", (ctx) => auth.login(ctx.env, ctx.req));
add("POST", "/api/auth/logout", (ctx) => auth.logout(ctx.env, ctx.req));
add("GET", "/api/auth/me", async (ctx) => {
  if (!ctx.user) return json({ ok: false, error: "未登录" }, 401);
  return ok({ user: publicUser(ctx.user), prefs: await getUserPrefs(ctx.env, ctx.user.id) });
}, { auth: true });
add("PATCH", "/api/auth/me", (ctx) => auth.updateMe(ctx.env, ctx.user, ctx.req), { auth: true });
add("POST", "/api/auth/password", (ctx) => auth.changePassword(ctx.env, ctx.user, ctx.req), { auth: true });
add("GET", "/api/auth/oauth/github/start", (ctx) => oauth.start(ctx.env, ctx.user, ctx.req));
add("GET", "/api/auth/oauth/github/callback", (ctx) => oauth.callback(ctx.env, ctx.user, ctx.req));
add("GET", "/api/me/oauth", (ctx) => oauth.status(ctx.env, ctx.user), { auth: true });
add("DELETE", "/api/me/oauth/github", (ctx) => oauth.unbind(ctx.env, ctx.user), { auth: true });

// ---------- 访客浏览（管理员可关闭，只暴露公开只读数据） ----------
add("GET", "/api/guest/session", (ctx) => guest.session(ctx.env));
add("GET", "/api/guest/overview", (ctx) => guest.overview(ctx.env));
add("GET", "/api/guest/resources", (ctx) => guest.resources(ctx.env, ctx.url));
add("GET", "/api/guest/resources/:id", (ctx) => guest.resource(ctx.env, ctx.params.id));
add("GET", "/api/guest/announcements", (ctx) => guest.announcements(ctx.env, ctx.url));
add("GET", "/api/guest/leaderboard", (ctx) => guest.leaderboard(ctx.env, ctx.url));

// ---------- 每日签到 ----------
add("GET", "/api/checkin", (ctx) => checkin.status(ctx.env, ctx.user), { auth: true });
add("POST", "/api/checkin", (ctx) => checkin.checkIn(ctx.env, ctx.user), { auth: true });

// ---------- 美食卡（服务器抽卡，积分结算） ----------
add("GET", "/api/cards/summary", (ctx) => cards.summary(ctx.env, ctx.user), { auth: true });
add("GET", "/api/cards/mine", (ctx) => cards.mine(ctx.env, ctx.user), { auth: true });
add("POST", "/api/cards/draw", (ctx) => cards.draw(ctx.env, ctx.user), { auth: true });

// ---------- 个人设置 / 数据 ----------
add("GET", "/api/me/preferences", (ctx) => prefs.getPrefs(ctx.env, ctx.user), { auth: true });
add("PATCH", "/api/me/preferences", (ctx) => prefs.updatePrefs(ctx.env, ctx.user, ctx.req), { auth: true });
add("GET", "/api/me/export", (ctx) => prefs.exportData(ctx.env, ctx.user), { auth: true });
add("DELETE", "/api/me/activity", (ctx) => prefs.clearActivity(ctx.env, ctx.user), { auth: true });

// ---------- 资源 ----------
add("GET", "/api/resources", (ctx) => res.listResources(ctx.env, ctx.user, ctx.url));
add("POST", "/api/resources", (ctx) => res.createResource(ctx.env, ctx.user, ctx.req), onlyTeacher);
add("GET", "/api/resources/:id", (ctx) => res.getResource(ctx.env, ctx.user, ctx.params.id));
add("PATCH", "/api/resources/:id", (ctx) => res.updateResource(ctx.env, ctx.user, ctx.params.id, ctx.req), { auth: true });
add("DELETE", "/api/resources/:id", (ctx) => res.deleteResource(ctx.env, ctx.user, ctx.params.id), { auth: true });
add("POST", "/api/resources/:id/like", (ctx) => res.toggleLike(ctx.env, ctx.user, ctx.params.id), { auth: true });
add("GET", "/api/resources/:id/comments", (ctx) => res.listComments(ctx.env, ctx.params.id));
add("POST", "/api/resources/:id/comments", (ctx) => res.addComment(ctx.env, ctx.user, ctx.params.id, ctx.req), { auth: true });
add("POST", "/api/resources/:id/progress", (ctx) => res.reportProgress(ctx.env, ctx.user, ctx.params.id, ctx.req), { auth: true });
add("GET", "/api/resources/:id/download", (ctx) => res.downloadResource(ctx.env, ctx.user, ctx.params.id, ctx.url), { auth: true });
add("DELETE", "/api/comments/:id", (ctx) => res.deleteComment(ctx.env, ctx.user, ctx.params.id), { auth: true });

// ---------- 任务 ----------
add("GET", "/api/assignments", (ctx) => tasks.listAssignments(ctx.env, ctx.user, ctx.url), { auth: true });
add("POST", "/api/assignments", (ctx) => tasks.createAssignment(ctx.env, ctx.user, ctx.req), onlyTeacher);
add("GET", "/api/assignments/:id", (ctx) => tasks.getAssignment(ctx.env, ctx.user, ctx.params.id), { auth: true });
add("PATCH", "/api/assignments/:id", (ctx) => tasks.updateAssignment(ctx.env, ctx.user, ctx.params.id, ctx.req), { auth: true });
add("DELETE", "/api/assignments/:id", (ctx) => tasks.deleteAssignment(ctx.env, ctx.user, ctx.params.id), { auth: true });
add("POST", "/api/assignments/:id/submit", (ctx) => tasks.submitAssignment(ctx.env, ctx.user, ctx.params.id, ctx.req), { auth: true });
add("POST", "/api/submissions/:id/grade", (ctx) => tasks.gradeSubmission(ctx.env, ctx.user, ctx.params.id, ctx.req), { auth: true });

// ---------- 公告 / 统计 ----------
add("GET", "/api/announcements", (ctx) => social.listAnnouncements(ctx.env, ctx.user, ctx.url));
add("POST", "/api/announcements", (ctx) => social.createAnnouncement(ctx.env, ctx.user, ctx.req), onlyTeacher);
add("DELETE", "/api/announcements/:id", (ctx) => social.deleteAnnouncement(ctx.env, ctx.user, ctx.params.id), { auth: true });
add("GET", "/api/overview", (ctx) => social.overview(ctx.env, ctx.user), { auth: true });
add("GET", "/api/leaderboard", (ctx) => social.leaderboard(ctx.env, ctx.user, ctx.url), { auth: true });
add("GET", "/api/profile", (ctx) => social.profile(ctx.env, ctx.user), { auth: true });

// ---------- 管理 ----------
add("GET", "/api/admin/overview", (ctx) => adminOverview(ctx), { auth: true, role: "admin" });
add("GET", "/api/admin/users", (ctx) => admin.listUsers(ctx.env, ctx.user, ctx.url), { auth: true, role: "admin" });
add("POST", "/api/admin/users", (ctx) => admin.createUser(ctx.env, ctx.user, ctx.req), { auth: true, role: "admin" });
add("PATCH", "/api/admin/users/:id", (ctx) => admin.updateUser(ctx.env, ctx.user, ctx.params.id, ctx.req), { auth: true, role: "admin" });
add("DELETE", "/api/admin/users/:id", (ctx) => admin.deleteUser(ctx.env, ctx.user, ctx.params.id), { auth: true, role: "admin" });
add("GET", "/api/admin/settings", (ctx) => admin.settings(ctx.env, ctx.user), { auth: true, role: "admin" });
add("POST", "/api/admin/settings", (ctx) => admin.saveSettings(ctx.env, ctx.user, ctx.req), { auth: true, role: "admin" });
add("GET", "/api/my/resources", (ctx) => admin.myResources(ctx.env, ctx.user), { auth: true });

// ---------- 自动化 API（Bearer 令牌，权限跟随创建者账号） ----------
add("GET", "/api/v1/me", (ctx) => ok({ user: publicUser(ctx.user) }), { auth: true });
add("GET", "/api/v1/resources", (ctx) => res.listResources(ctx.env, ctx.user, ctx.url), { auth: true });
add("POST", "/api/v1/resources", (ctx) => res.createResource(ctx.env, ctx.user, ctx.req), onlyTeacher);
add("GET", "/api/v1/resources/:id", (ctx) => res.getResource(ctx.env, ctx.user, ctx.params.id), { auth: true });
add("PATCH", "/api/v1/resources/:id", (ctx) => res.updateResource(ctx.env, ctx.user, ctx.params.id, ctx.req), { auth: true });
add("DELETE", "/api/v1/resources/:id", (ctx) => res.deleteResource(ctx.env, ctx.user, ctx.params.id), { auth: true });

// ---------- 个人 API 令牌（网页会话；令牌权限跟随创建者，不能越权管理） ----------
add("GET", "/api/me/api-tokens", (ctx) => apiTokens.listMine(ctx.env, ctx.user), { auth: true });
add("POST", "/api/me/api-tokens", (ctx) => apiTokens.createMine(ctx.env, ctx.user, ctx.req), { auth: true });
add("DELETE", "/api/me/api-tokens/:id", (ctx) => apiTokens.revokeMine(ctx.env, ctx.user, ctx.params.id), { auth: true });

async function adminOverview(ctx) {
  if (ctx.user.role !== "admin") return fail("需要管理员权限", 403);
  return social.adminOverview(ctx.env);
}

function match(parts, pathParts) {
  if (parts.length !== pathParts.length) return null;
  const params = {};
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith(":")) params[p.slice(1)] = decodeURIComponent(pathParts[i]);
    else if (p !== pathParts[i]) return null;
  }
  return params;
}

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
};

function withSecurityHeaders(response, { frame = true } = {}) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!frame && key === "x-frame-options") continue;
    headers.set(key, value);
  }
  return new Response(response.body, { status: response.status, headers });
}

function isLocalHost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "0.0.0.0";
}

function isLocalRequest(request, url) {
  const hostHeader = (request.headers.get("host") || "").split(":")[0];
  const connectingIp = request.headers.get("cf-connecting-ip") || "";
  return (
    isLocalHost(hostHeader) ||
    isLocalHost(url.hostname) ||
    !request.headers.get("cf-ray") ||
    connectingIp === "127.0.0.1" ||
    connectingIp === "::1"
  );
}

async function handleApi(req, env) {
  const url = new URL(req.url);
  const pathParts = url.pathname.split("/").filter(Boolean).slice(1);

  let user = null;
  try {
    user = url.pathname.startsWith("/api/v1/")
      ? await apiTokenUser(env, req)
      : await currentUser(env, req);
  } catch {
    user = null;
  }

  for (const route of routes) {
    if (route.method !== req.method && !(req.method === "HEAD" && route.method === "GET")) continue;
    const params = match(route.parts, pathParts);
    if (!params) continue;

    if (route.auth && !user) return fail("请先登录", 401, { code: "unauthorized" });
    if (route.role === "teacher" && !(user.role === "teacher" || user.role === "admin")) {
      return fail("需要教师权限", 403, { code: "forbidden" });
    }
    if (route.role === "admin" && user.role !== "admin") {
      return fail("需要管理员权限", 403, { code: "forbidden" });
    }

    const ctx = { req, env, url, params, user };
    return await route.handler(ctx);
  }
  return fail("接口不存在", 404);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // 生产环境只走 HTTPS；本地 HTTP 保留，便于 wrangler dev 与 smoke 测试。
    // wrangler dev 会把 127.0.0.1 的内部 URL 映射成自定义域名，且没有 CF-Ray。
    if (!isLocalRequest(request, url) && url.protocol === "http:") {
      const host = request.headers.get("host") || url.host;
      const location = `https://${host}${url.pathname}${url.search}`;
      return withSecurityHeaders(
        new Response(null, { status: 308, headers: { location } }),
        { frame: false }
      );
    }

    const needsDb = url.pathname.startsWith("/api/") || url.pathname.startsWith("/files/") || url.pathname.startsWith("/pkg/");
    if (needsDb) {
      try {
        await ensureSchema(env);
      } catch (err) {
        return withSecurityHeaders(json({ ok: false, error: "数据库未就绪：" + err.message }, 500));
      }
    }

    if (url.pathname.startsWith("/api/")) {
      try {
        const settings = await getSettings(env);
        const isSetupPath = url.pathname.startsWith("/api/setup") || url.pathname === "/api/health";
        if (!isInstalled(settings) && !isSetupPath) {
          return withSecurityHeaders(json({ ok: false, error: "系统尚未初始化", code: "not_installed" }, 503));
        }
        return withSecurityHeaders(await handleApi(request, env));
      } catch (err) {
        console.error("API error", err);
        return withSecurityHeaders(json({ ok: false, error: "服务器开小差了：" + (err && err.message ? err.message : "未知错误") }, 500));
      }
    }

    // 教学资源 HTML 播放（独立沙箱）
    const fileMatch = url.pathname.match(/^\/files\/([A-Za-z0-9_-]+)\/?$/);
    if (fileMatch) {
      let user = null;
      try {
        user = await currentUser(env, request);
      } catch {
        user = null;
      }
      return withSecurityHeaders(await res.serveFile(env, user, fileMatch[1]), { frame: false });
    }

    // 跨包引用：/embed/<外层包>/<被引用包>/<相对路径>
    const embedMatch = url.pathname.match(/^\/embed\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)(\/.*)?$/);
    if (embedMatch) {
      let user = null;
      try {
        user = await currentUser(env, request);
      } catch {
        user = null;
      }
      const resp = await res.serveEmbed(
        env,
        user,
        embedMatch[1],
        embedMatch[2],
        (embedMatch[3] || "").replace(/^\//, ""),
        {
          referer: request.headers.get("referer"),
          secFetchSite: request.headers.get("sec-fetch-site"),
          origin: url.origin,
        }
      );
      return withSecurityHeaders(resp, { frame: false });
    }

    // 课件包：/pkg/:id/相对路径
    const pkgMatch = url.pathname.match(/^\/pkg\/([A-Za-z0-9_-]+)(\/.*)?$/);
    if (pkgMatch) {
      const rest = pkgMatch[2];
      if (rest === undefined) {
        return withSecurityHeaders(
          new Response(null, { status: 301, headers: { location: url.origin + url.pathname + "/" + url.search } }),
          { frame: false }
        );
      }
      let user = null;
      try {
        user = await currentUser(env, request);
      } catch {
        user = null;
      }
      const resp = await res.servePackage(env, user, pkgMatch[1], rest.replace(/^\//, ""));
      return withSecurityHeaders(resp, { frame: false });
    }

    // Service Worker 脚本：不缓存，并把构建版本注入进去。
    // 版本只有 index.html 的 __CC_V 一个来源，避免两处写死对不上导致更新卡住。
    if (url.pathname === "/sw.js") {
      const [swRes, htmlRes] = await Promise.all([
        env.ASSETS.fetch(new Request(new URL("/sw.js", url), request)),
        // 注意别用 /index.html：静态资源会 307 跳到 / ，读不到正文
        env.ASSETS.fetch(new Request(new URL("/", url), request)),
      ]);
      const html = await htmlRes.text();
      const build = (html.match(/__CC_V = "([^"]+)"/) || [])[1] || "dev";
      const body = (await swRes.text()).replace("__BUILD__", build);
      const swHeaders = new Headers(swRes.headers);
      swHeaders.set("content-type", "text/javascript; charset=utf-8");
      swHeaders.set("cache-control", "no-cache, max-age=0, must-revalidate");
      swHeaders.delete("etag");
      return withSecurityHeaders(new Response(body, { status: 200, headers: swHeaders }), { frame: false });
    }

    const asset = await env.ASSETS.fetch(request);
    if ((asset.headers.get("content-type") || "").includes("text/html")) {
      const headers = new Headers(asset.headers);
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
      headers.set("cache-control", "no-cache");
      return new Response(asset.body, { status: asset.status, headers });
    }
    // 静态缓存策略：带版本号的资源与哈希命名的卡图可以长期缓存，其余保持验证式缓存
    if (asset.ok) {
      const path = url.pathname;
      let cacheControl = "";
      const versioned = url.searchParams.has("v");
      if (path.startsWith("/assets/cards/") || versioned) cacheControl = "public, max-age=31536000, immutable";
      else if (path.startsWith("/assets/img/") || path.startsWith("/assets/avatars/") || path.startsWith("/icon-") || path.startsWith("/apple-touch-icon"))
        cacheControl = "public, max-age=604800";
      else if (path.startsWith("/favicon")) cacheControl = "public, max-age=2592000";
      if (cacheControl) {
        const headers = new Headers(asset.headers);
        headers.set("cache-control", cacheControl);
        return withSecurityHeaders(new Response(asset.body, { status: asset.status, headers }));
      }
    }
    return withSecurityHeaders(asset);
  },
};
