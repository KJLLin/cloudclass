/* 站点静态资源与上传资源缓存：二次访问直接走本地。 */
const VERSION = new URL(self.location.href).searchParams.get("v") || "0";
const IMAGE_CACHE = "cc-img-v1";
const SHELL_CACHE = "cc-shell-" + VERSION;
const SHELL_ASSETS = [
  "/assets/css/app.css?v=" + VERSION,
  "/assets/js/app.js?v=" + VERSION,
  "/assets/js/api.js",
  "/assets/js/ui.js",
  "/assets/js/views/home.js",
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

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const images = await caches.open(IMAGE_CACHE);
      await Promise.all(
        STATIC_IMAGES.map(async (url) => {
          try {
            const response = await fetch(url, { cache: "reload" });
            if (response.ok) await images.put(url, response);
          } catch {}
        })
      );
      const shell = await caches.open(SHELL_CACHE);
      await Promise.all(
        SHELL_ASSETS.map(async (url) => {
          try {
            const response = await fetch(url, { cache: "reload" });
            if (response.ok) await shell.put(url, response);
          } catch {}
        })
      );
      await self.skipWaiting();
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
  const hit = await cache.match(request);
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

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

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
