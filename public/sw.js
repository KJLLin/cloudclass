/* 站点静态资源、上传资源与整站离线缓存：二次访问直接走本地，断网也能打开。 */
const VERSION = new URL(self.location.href).searchParams.get("v") || "0";
const IMAGE_CACHE = "cc-img-v1";
const SHELL_CACHE = "cc-shell-" + VERSION;

/* 首屏与全部前端模块：装一次就能离线打开任何页面 */
const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/assets/css/app.css?v=" + VERSION,
  "/assets/js/app.js?v=" + VERSION,
  "/assets/js/api.js",
  "/assets/js/ui.js",
  "/assets/js/unzip.js",
  "/assets/js/resource-cache.js",
  "/assets/js/views/admin.js",
  "/assets/js/views/assets.js",
  "/assets/js/views/auth.js",
  "/assets/js/views/checkin.js",
  "/assets/js/views/components.js",
  "/assets/js/views/guest.js",
  "/assets/js/views/home.js",
  "/assets/js/views/library.js",
  "/assets/js/views/profile.js",
  "/assets/js/views/publish.js",
  "/assets/js/views/resource.js",
  "/assets/js/views/settings.js",
  "/assets/js/views/setup.js",
  "/assets/js/views/tasks.js",
  "/pack/index.html",
];

const STATIC_IMAGES = [
  "/favicon.svg",
  "/favicon-32.png",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/assets/avatars/leaf.svg",
  "/assets/avatars/night.svg",
  "/assets/avatars/rose.svg",
  "/assets/avatars/sky.svg",
  "/assets/avatars/slate.svg",
  "/assets/avatars/sun.svg",
  "/assets/avatars/teal.svg",
  "/assets/avatars/violet.svg",
  "/assets/img/checkin/ci-1.webp",
  "/assets/img/checkin/ci-2.webp",
  "/assets/img/checkin/ci-3.webp",
  "/assets/img/checkin/ci-4.webp",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* 单个请求最多等 6 秒：任何一个资源卡住都不能拖住整个安装 */
async function fetchQuiet(url, ms = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { cache: "reload", signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function precache(cacheName, urls) {
  const cache = await caches.open(cacheName);
  await Promise.all(
    urls.map(async (url) => {
      try {
        const response = await fetchQuiet(url);
        if (response.ok) await cache.put(url, response);
      } catch {}
    })
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // 最多 18 秒：宁可少缓存几个文件，也要让 Service Worker 立刻可用
      await Promise.race([
        Promise.all([precache(IMAGE_CACHE, STATIC_IMAGES), precache(SHELL_CACHE, SHELL_ASSETS)]),
        sleep(18000),
      ]);
      await self.skipWaiting().catch(() => {});
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              (key.startsWith("cc-img-") && key !== IMAGE_CACHE) ||
              (key.startsWith("cc-shell-") && key !== SHELL_CACHE)
          )
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

async function fromImageCache(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function fromShellCache(request) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function fromResourceCache(request) {
  const hit = await caches.match(request, { ignoreSearch: true });
  if (hit) return hit;
  return fetch(request);
}

function offlinePage() {
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>离线 · 云课堂</title>
<style>html,body{height:100%;margin:0}body{display:grid;place-items:center;background:#f7f9fd;color:#1f2328;
font-family:system-ui,"PingFang SC",sans-serif;text-align:center;padding:24px}
h1{font-size:20px;margin:0 0 8px}p{color:#5f6368;font-size:14px;margin:0 0 18px}
a{display:inline-block;padding:9px 18px;border-radius:10px;background:#1a73e8;color:#fff;text-decoration:none;font-size:14px}</style>
<div><h1>当前没有网络</h1><p>这台设备还没缓存过这个页面。联网打开一次后，断网也能继续用。</p><a href="/">重试</a></div>`;
  return new Response(html, {
    status: 503,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

/* 页面导航：先走网络，断网时回退到缓存里的文档（SPA 只有一份壳） */
async function navigateResponse(request) {
  const url = new URL(request.url);
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok && (url.pathname === "/" || url.pathname.endsWith(".html"))) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const direct = await cache.match(request, { ignoreSearch: true });
    if (direct) return direct;
    if (url.pathname.startsWith("/pack")) {
      const pack = await cache.match("/pack/index.html", { ignoreSearch: true });
      if (pack) return pack;
    }
    const shell =
      (await cache.match("/index.html", { ignoreSearch: true })) ||
      (await cache.match("/", { ignoreSearch: true }));
    return shell || offlinePage();
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 整站离线：页面导航也要接管
  if (request.mode === "navigate") {
    event.respondWith(navigateResponse(request));
    return;
  }

  if (request.destination === "image") {
    event.respondWith(fromImageCache(request));
    return;
  }

  // 样式、脚本、字体：版本化的本地缓存，二次访问零请求
  if (
    url.pathname.startsWith("/assets/") &&
    (request.destination === "script" ||
      request.destination === "style" ||
      request.destination === "font" ||
      /\.(?:js|css|woff2?)$/.test(url.pathname))
  ) {
    event.respondWith(fromShellCache(request));
    return;
  }

  if (!/^\/(?:pkg|files|embed)\//.test(url.pathname)) return;
  event.respondWith(fromResourceCache(request));
});
