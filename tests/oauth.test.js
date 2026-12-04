import test from "node:test";
import assert from "node:assert/strict";

import { githubConfig, callbackUrl } from "../src/lib/oauth_config.js";

test("GitHub OAuth 只有同时提供 ID 与 Secret 才算配置完成", () => {
  assert.equal(githubConfig({}).configured, false);
  assert.equal(githubConfig({ GITHUB_CLIENT_ID: "abc" }).configured, false);
  assert.equal(githubConfig({ GITHUB_CLIENT_SECRET: "xyz" }).configured, false);
  assert.equal(githubConfig({ GITHUB_CLIENT_ID: "abc", GITHUB_CLIENT_SECRET: "xyz" }).configured, true);
});

test("GitHub 配置会去掉环境变量首尾空白", () => {
  const cfg = githubConfig({ GITHUB_CLIENT_ID: "  abc  ", GITHUB_CLIENT_SECRET: "  xyz  " });
  assert.equal(cfg.clientId, "abc");
  assert.equal(cfg.clientSecret, "xyz");
});

test("回调地址固定为本站 OAuth 回调", () => {
  assert.equal(callbackUrl("https://class.bj12z.dpdns.org"), "https://class.bj12z.dpdns.org/api/auth/oauth/github/callback");
  assert.equal(callbackUrl("https://class.bj12z.dpdns.org", "http://127.0.0.1:8787/"), "http://127.0.0.1:8787/api/auth/oauth/github/callback");
});
