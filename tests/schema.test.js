import test from "node:test";
import assert from "node:assert/strict";

import { SCHEMA_SQL, SCHEMA_EXEC_SQL } from "../src/lib/schema.js";
import { DEMO_RESOURCES } from "../src/seed/demo-data.js";

test("建表脚本包含所有核心表", () => {
  for (const table of ["users", "sessions", "oauth_accounts", "api_tokens", "resources", "likes", "comments", "assignments", "submissions", "announcements", "activities", "settings"]) {
    assert.ok(SCHEMA_SQL.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `缺少表 ${table}`);
  }
});

test("D1 exec 版本每条语句占一行", () => {
  const lines = SCHEMA_EXEC_SQL.split("\n").filter(Boolean);
  assert.ok(lines.length >= 10);
  for (const line of lines) {
    assert.ok(!line.includes("\n"));
    assert.ok(line.trim().endsWith(";") || line.trim().endsWith(")"), line.slice(0, 40));
  }
});

test("示例资源数据完整", () => {
  assert.equal(DEMO_RESOURCES.length, 6);
  for (const item of DEMO_RESOURCES) {
    assert.ok(item.title.length > 0);
    assert.ok(item.html.length > 1000, `${item.title} 内容过短`);
    assert.ok(/<html/i.test(item.html));
    assert.ok(["html", "game", "link"].includes(item.kind));
  }
});
