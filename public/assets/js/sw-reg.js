/* Service Worker 的注册已经内联在 index.html 里（HTML 永远走网络，不会被上一版缓存挡住）。
   这里只做两件事：
   1) 新版本接管时自动刷新一次，用户不用手动清缓存就能看到新界面；
   2) 页面空闲后通知 SW 把其余模块和图片补齐，供离线使用。 */

const V = window.__CC_V || "dev";
const RELOAD_KEY = "cc-sw-reload";

export function registerSW() {
  if (!("serviceWorker" in navigator)) return Promise.resolve(false);

  // 自动换页在 index.html 的内联脚本里做（它比这里更早、不会错过广播）。
  // 这里只兜底：同一个构建已经自动刷过一次，就不再刷，改成可点提示。
  navigator.serviceWorker.addEventListener("message", (e) => {
    const d = e.data || {};
    if (d.type !== "cc-build" || d.build === V) return;
    if (sessionStorage.getItem(RELOAD_KEY) === d.build) showUpdateBar();
  });

  // 兜底：如果页面是旧文档打开、内联注册没跑过，这里补一次
  navigator.serviceWorker
    .getRegistration()
    .then((reg) => {
      if (reg) return reg.update().catch(() => {});
      return navigator.serviceWorker
        .register(`/sw.js?v=${V}`, { scope: "/", updateViaCache: "none" })
        .then((r) => r.update())
        .catch(() => {});
    })
    .catch(() => {});

  return navigator.serviceWorker.ready
    .then(() => {
      const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1600));
      idle(() => {
        setTimeout(() => {
          navigator.serviceWorker.controller?.postMessage({ type: "cc-precache" });
        }, 2000);
      });
      return true;
    })
    .catch(() => false);
}

let barShown = false;

function showUpdateBar() {
  if (barShown || document.getElementById("cc-update")) return;
  barShown = true;
  const bar = document.createElement("div");
  bar.id = "cc-update";
  bar.className = "cc-update";
  bar.setAttribute("role", "status");
  bar.innerHTML = `<span class="cc-update-dot" aria-hidden="true"></span>
    <span class="cc-update-text">有新版本可用</span>
    <button type="button" class="cc-update-btn">立即刷新</button>
    <button type="button" class="cc-update-x" aria-label="稍后再说">×</button>`;
  const close = () => {
    bar.classList.remove("on");
    setTimeout(() => bar.remove(), 260);
  };
  bar.querySelector(".cc-update-x").addEventListener("click", close);
  bar.querySelector(".cc-update-btn").addEventListener("click", async () => {
    bar.querySelector(".cc-update-btn").textContent = "正在刷新…";
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg?.update();
    } catch {}
    location.reload();
  });
  document.body.appendChild(bar);
  requestAnimationFrame(() => bar.classList.add("on"));
}
