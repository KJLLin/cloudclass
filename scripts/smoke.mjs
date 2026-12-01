#!/usr/bin/env node
/**
 * 线上冒烟测试：node scripts/smoke.mjs https://your-worker.workers.dev
 * 走一遍「初始化状态 → 登录 → 资源 → 任务 → 统计」的核心链路。
 */
const base = (process.argv[2] || process.env.BASE_URL || "http://localhost:8787").replace(/\/$/, "");
let cookie = "";
let pass = 0;
let fail = 0;

async function call(path, options = {}) {
  const res = await fetch(base + path, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...(options.headers || {}),
    },
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function check(name, condition, detail = "") {
  if (condition) {
    pass++;
    console.log(`  ✅ ${name}`);
  } else {
    fail++;
    console.log(`  ❌ ${name} ${detail}`);
  }
}

console.log(`\n🔎 冒烟测试：${base}\n`);

const health = await call("/api/health");
check("健康检查", health.status === 200 && health.data.ok);

const status = await call("/api/setup/status");
check("初始化状态接口", status.status === 200 && typeof status.data.installed === "boolean");

if (!status.data.installed) {
  console.log("\n⚠️  系统尚未初始化，跳过登录相关检查。\n");
  process.exit(fail === 0 ? 0 : 1);
}

const login = await call("/api/auth/login", {
  method: "POST",
  body: JSON.stringify({
    username: process.env.SMOKE_USER || "xiaoming",
    password: process.env.SMOKE_PASS || "Student@123",
  }),
});
check("学生登录", login.status === 200 && login.data.user?.role === "student", JSON.stringify(login.data));

const me = await call("/api/auth/me");
check("获取当前用户", me.data.user?.username === (process.env.SMOKE_USER || "xiaoming"));

const list = await call("/api/resources?size=5");
check("资源列表", list.status === 200 && Array.isArray(list.data.items));

if (list.data.items?.length) {
  const id = list.data.items[0].id;
  const detail = await call(`/api/resources/${id}`);
  check("资源详情", detail.status === 200 && detail.data.resource.id === id);

  const res = detail.data.resource;
  if (res.kind === "pkg") {
    // 多文件课件包：走 /pkg/:id/ ，入口 HTML 需要沙箱，包内资源需要 CORS
    const file = await fetch(`${base}/pkg/${id}/`, { headers: cookie ? { cookie } : {} });
    const html = await file.text();
    check("课件包入口可播放", file.status === 200 && html.includes("<html"));
    check(
      "课件包沙箱响应头生效",
      (file.headers.get("content-security-policy") || "").includes("sandbox")
    );
    const asset = (res.files || []).find((f) => f.path !== res.entry) || (res.files || [])[0];
    if (asset) {
      const a = await fetch(`${base}/pkg/${id}/${asset.path}`);
      check("课件包内资源可访问", a.status === 200);
      if (!/html/i.test(asset.type)) {
        check("课件包资源带 CORS", a.headers.get("access-control-allow-origin") === "*");
      }
    }
    const bad = await fetch(`${base}/pkg/${id}/..%2f..%2fwrangler.toml`);
    check("课件包拦截目录穿越", bad.status === 404);
  } else {
    const file = await fetch(`${base}/files/${id}`, { headers: cookie ? { cookie } : {} });
    const html = await file.text();
    check("资源正文可播放", file.status === 200 && html.includes("<html"));
    check(
      "沙箱响应头生效",
      (file.headers.get("content-security-policy") || "").includes("sandbox")
    );
  }

  const progress = await call(`/api/resources/${id}/progress`, { method: "POST", body: JSON.stringify({ seconds: 30 }) });
  check("学习时长上报", progress.status === 200);
}

// 单独校验第一个课件包（即便它不是最新资源，也要覆盖 /pkg 路由）
const pkgs = await call("/api/resources?kind=pkg&size=1");
const pkg = pkgs.data.items?.[0];
if (pkg) {
  const d = await call(`/api/resources/${pkg.id}`);
  check("课件包详情含文件清单", (d.data.resource.files || []).length > 0 && !!d.data.resource.entry);
  const entry = await fetch(`${base}/pkg/${pkg.id}/`);
  check("课件包路由返回 HTML", entry.status === 200 && /text\/html/.test(entry.headers.get("content-type") || ""));
  const slashless = await fetch(`${base}/pkg/${pkg.id}`, { redirect: "manual" });
  check("课件包无斜杠重定向", slashless.status === 301);
}

const tasks = await call("/api/assignments");
check("任务列表", tasks.status === 200 && Array.isArray(tasks.data.items));

const overview = await call("/api/overview");
check("首页聚合数据", overview.data.stats && typeof overview.data.stats.resources === "number");

const board = await call("/api/leaderboard?range=week");
check("学习排行榜", Array.isArray(board.data.items));

const profile = await call("/api/profile");
check("个人数据与徽章", Array.isArray(profile.data.badges) && profile.data.badges.length > 0);

const adminDenied = await call("/api/admin/users");
check("学生无法访问管理接口", adminDenied.status === 403);

console.log(`\n结果：${pass} 通过 / ${fail} 失败\n`);
process.exit(fail === 0 ? 0 : 1);
