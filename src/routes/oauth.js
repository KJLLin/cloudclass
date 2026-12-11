import { getCookie, cookieHeader, nowIso, ok, fail } from "../lib/http.js";
import { randomToken } from "../lib/crypto.js";
import { createSession, sessionCookie } from "../lib/session.js";
import { getSettings } from "../lib/db.js";
import { githubConfig, callbackUrl, GITHUB_PROVIDER } from "../lib/oauth_config.js";

const STATE_COOKIE = "cc_oauth_state";
const STATE_TTL = 600;

function appRedirect(req, params, { clearState = false, session = null } = {}) {
  const url = new URL(req.url);
  const target = new URL("/", url.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") target.searchParams.set(key, value);
  }
  const headers = new Headers({
    location: target.toString(),
    "cache-control": "no-store",
  });
  if (clearState) {
    headers.append("set-cookie", cookieHeader(STATE_COOKIE, "", { maxAge: 0, secure: url.protocol === "https:" }));
  }
  if (session) headers.append("set-cookie", sessionCookie(session.token, session.expires, req));
  return new Response(null, { status: 302, headers });
}

function settingsRedirect(req, status) {
  const url = new URL(req.url);
  const target = `${url.origin}/#/settings${status ? `?oauth=${status}` : ""}`;
  return new Response(null, {
    status: 302,
    headers: {
      location: target.toString(),
      "cache-control": "no-store",
      "set-cookie": cookieHeader(STATE_COOKIE, "", { maxAge: 0, secure: url.protocol === "https:" }),
    },
  });
}

function stateValue(state, mode, userId) {
  return `${state}|${mode}|${userId || ""}`;
}

export async function status(env, user) {
  if (!user) return fail("请先登录", 401);
  const settings = await getSettings(env);
  const cfg = githubConfig(env, settings);
  const account = await env.DB.prepare(
    "SELECT login, created_at FROM oauth_accounts WHERE provider = ? AND user_id = ?"
  )
    .bind(GITHUB_PROVIDER, user.id)
    .first();
  return ok({
    provider: GITHUB_PROVIDER,
    enabled: settings.oauth_github === "1",
    configured: cfg.configured,
    account: account
      ? { login: account.login, boundAt: account.created_at }
      : null,
  });
}

export async function setupStatus(env, presetSettings = null) {
  const settings = presetSettings || (await getSettings(env));
  const cfg = githubConfig(env, settings);
  return {
    enabled: settings.oauth_github === "1",
    configured: cfg.configured,
  };
}

export async function start(env, user, req) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") === "bind" ? "bind" : "login";
  const settings = await getSettings(env);
  if (settings.oauth_github !== "1") return appRedirect(req, { oauth: "disabled" });
  const cfg = githubConfig(env, settings);
  if (!cfg.configured) return appRedirect(req, { oauth: "config" });
  if (mode === "bind" && !user) return appRedirect(req, { oauth: "session" });

  const state = randomToken(24);
  const redirectUri = callbackUrl(url.origin, env.OAUTH_BASE_URL);
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", cfg.clientId);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("scope", "read:user");
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("allow_signup", "false");

  return new Response(null, {
    status: 302,
    headers: {
      location: authorize.toString(),
      "cache-control": "no-store",
      "set-cookie": cookieHeader(STATE_COOKIE, stateValue(state, mode, user?.id), {
        maxAge: STATE_TTL,
        secure: url.protocol === "https:",
      }),
    },
  });
}

async function exchangeCode(env, code, origin, settings = {}) {
  const cfg = githubConfig(env, settings);
  if (!cfg.configured) throw new Error("oauth_not_configured");
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code,
    redirect_uri: callbackUrl(origin, env.OAUTH_BASE_URL),
  });
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": "CloudClass",
    },
    body,
  });
  const text = await res.text();
  let payload = {};
  try {
    payload = JSON.parse(text);
  } catch {
    payload = Object.fromEntries(new URLSearchParams(text));
  }
  if (!res.ok || payload.error || !payload.access_token) throw new Error("oauth_token_failed");
  return payload.access_token;
}

async function githubProfile(token) {
  const res = await fetch("https://api.github.com/user", {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "user-agent": "CloudClass",
      "x-github-api-version": "2022-11-28",
    },
  });
  if (!res.ok) throw new Error("oauth_profile_failed");
  const data = await res.json();
  if (!data.id || !data.login) throw new Error("oauth_profile_invalid");
  return {
    id: String(data.id),
    login: String(data.login),
    name: String(data.name || data.login).slice(0, 80),
  };
}

export async function callback(env, user, req) {
  const url = new URL(req.url);
  const settings = await getSettings(env);
  if (settings.oauth_github !== "1") return appRedirect(req, { oauth: "disabled" }, { clearState: true });
  if (url.searchParams.get("error")) return appRedirect(req, { oauth: "denied" }, { clearState: true });

  const raw = getCookie(req, STATE_COOKIE);
  const queryState = url.searchParams.get("state") || "";
  if (!raw) return appRedirect(req, { oauth: "state" }, { clearState: true });
  const [state, mode, boundUserId] = raw.split("|");
  if (!state || state !== queryState) return appRedirect(req, { oauth: "state" }, { clearState: true });

  const code = url.searchParams.get("code");
  if (!code) return appRedirect(req, { oauth: "denied" }, { clearState: true });

  let profile;
  try {
    profile = await githubProfile(await exchangeCode(env, code, url.origin, settings));
  } catch (err) {
    console.error("OAuth callback failed", err);
    return appRedirect(req, { oauth: "failed" }, { clearState: true });
  }

  if (mode === "bind") {
    if (!user || user.id !== boundUserId) return appRedirect(req, { oauth: "session" }, { clearState: true });
    const existing = await env.DB.prepare(
      "SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_id = ?"
    )
      .bind(GITHUB_PROVIDER, profile.id)
      .first();
    if (existing && existing.user_id !== user.id) {
      return settingsRedirect(req, "conflict");
    }
    const current = await env.DB.prepare(
      "SELECT provider_id FROM oauth_accounts WHERE provider = ? AND user_id = ?"
    )
      .bind(GITHUB_PROVIDER, user.id)
      .first();
    if (current && current.provider_id !== profile.id) return settingsRedirect(req, "conflict");
    if (!existing) {
      await env.DB.prepare(
        `INSERT INTO oauth_accounts (provider, provider_id, user_id, login, display_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(GITHUB_PROVIDER, profile.id, user.id, profile.login, profile.name, nowIso(), nowIso())
        .run();
    } else {
      await env.DB.prepare(
        "UPDATE oauth_accounts SET login = ?, display_name = ?, updated_at = ? WHERE provider = ? AND provider_id = ?"
      )
        .bind(profile.login, profile.name, nowIso(), GITHUB_PROVIDER, profile.id)
        .run();
    }
    return settingsRedirect(req, "bound");
  }

  const account = await env.DB.prepare(
    `SELECT u.* FROM oauth_accounts oa JOIN users u ON u.id = oa.user_id
      WHERE oa.provider = ? AND oa.provider_id = ?`
  )
    .bind(GITHUB_PROVIDER, profile.id)
    .first();
  if (!account) return appRedirect(req, { oauth: "unbound" }, { clearState: true });
  if (account.is_active !== 1) return appRedirect(req, { oauth: "inactive" }, { clearState: true });

  await env.DB.prepare(
    "UPDATE oauth_accounts SET login = ?, display_name = ?, updated_at = ? WHERE provider = ? AND provider_id = ?"
  )
    .bind(profile.login, profile.name, nowIso(), GITHUB_PROVIDER, profile.id)
    .run();
  await env.DB.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?").bind(nowIso(), account.id).run();
  const session = await createSession(env, account.id);
  return appRedirect(req, {}, { clearState: true, session });
}

export async function unbind(env, user) {
  if (!user) return fail("请先登录", 401);
  await env.DB.prepare("DELETE FROM oauth_accounts WHERE provider = ? AND user_id = ?")
    .bind(GITHUB_PROVIDER, user.id)
    .run();
  return ok({ account: null });
}
