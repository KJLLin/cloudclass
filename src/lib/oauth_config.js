export const GITHUB_PROVIDER = "github";

/**
 * OAuth 凭据优先取后台保存的配置，其次取 Worker 环境变量。
 * 后台值只存在服务端，管理接口只返回 Client ID 和是否已设置 Secret。
 */
export function githubConfig(env, settings = {}) {
  const storedId = String(settings.oauth_github_client_id || "").trim();
  const storedSecret = String(settings.oauth_github_client_secret || "").trim();
  const envId = String(env.GITHUB_CLIENT_ID || "").trim();
  const envSecret = String(env.GITHUB_CLIENT_SECRET || "").trim();
  const clientId = storedId || envId;
  const clientSecret = storedSecret || envSecret;
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
    clientIdSource: storedId ? "settings" : envId ? "env" : "none",
    secretSource: storedSecret ? "settings" : envSecret ? "env" : "none",
    storedSecret: Boolean(storedSecret),
  };
}

export function callbackUrl(origin, baseUrl = "") {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "") || origin;
  return `${base}/api/auth/oauth/github/callback`;
}
