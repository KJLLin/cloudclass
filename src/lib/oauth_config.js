export const GITHUB_PROVIDER = "github";

export function githubConfig(env) {
  const clientId = String(env.GITHUB_CLIENT_ID || "").trim();
  const clientSecret = String(env.GITHUB_CLIENT_SECRET || "").trim();
  return {
    clientId,
    clientSecret,
    configured: Boolean(clientId && clientSecret),
  };
}

export function callbackUrl(origin, baseUrl = "") {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "") || origin;
  return `${base}/api/auth/oauth/github/callback`;
}
