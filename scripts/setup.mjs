#!/usr/bin/env node
/**
 * 一条命令完成部署：创建 D1 数据库 → 回填 database_id → 发布 Worker
 *
 *   npm run setup
 *   npm run setup -- --skip-deploy
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const wranglerToml = join(root, "wrangler.toml");
const DB_NAME = "cloudclass-db";
const skipDeploy = process.argv.includes("--skip-deploy");

function run(cmd, opts = {}) {
  return execSync(cmd, { cwd: root, stdio: opts.silent ? "pipe" : "inherit", encoding: "utf8" });
}

function fail(message) {
  console.error("\n❌ " + message + "\n");
  process.exit(1);
}

console.log("\n🚀 CloudClass 部署助手\n");

try {
  run("npx wrangler whoami", { silent: true });
} catch {
  fail('还没有登录 Cloudflare，请先执行：npx wrangler login\n   也可以在环境变量中设置 CLOUDFLARE_API_TOKEN');
}

console.log("① 检查 D1 数据库…");
let listOutput = "";
try {
  listOutput = run("npx wrangler d1 list --json", { silent: true });
} catch {
  listOutput = "[]";
}

let databases = [];
try {
  databases = JSON.parse(listOutput.slice(listOutput.indexOf("[")));
} catch {
  databases = [];
}

let databaseId = databases.find((db) => db.name === DB_NAME)?.uuid;

if (databaseId) {
  console.log(`   已存在 ${DB_NAME} → ${databaseId}`);
} else {
  console.log(`   正在创建 ${DB_NAME}…`);
  const output = run(`npx wrangler d1 create ${DB_NAME}`, { silent: true });
  const match = output.match(/database_id\s*=\s*"([^"]+)"/);
  if (!match) fail("创建数据库失败，请手动执行 npx wrangler d1 create " + DB_NAME);
  databaseId = match[1];
  console.log(`   创建成功 → ${databaseId}`);
}

console.log("② 写入 wrangler.toml…");
const toml = readFileSync(wranglerToml, "utf8");
const updated = toml.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${databaseId}"`);
writeFileSync(wranglerToml, updated, "utf8");
console.log("   database_id 已更新");

if (skipDeploy) {
  console.log("\n✅ 准备完成，执行 npm run deploy 即可发布。\n");
  process.exit(0);
}

console.log("③ 发布到 Cloudflare…");
run("npx wrangler deploy");

console.log(`
✅ 部署完成！

下一步：
  1. 打开 Worker 域名，按页面提示完成初始化（可勾选「填充演示数据」）
  2. 演示账号：wang / Teacher@123 、 xiaoming / Student@123
  3. 首次登录后请立即修改管理员密码
`);
