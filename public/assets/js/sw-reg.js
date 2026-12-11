/* 只做一件事：注册 Service Worker，并在装好新版本时给一条可点提示。
   独立成很小的文件，首屏不用为它拖上整个资源缓存模块。 */

const V = window.__CC_V || "dev";

export function registerSW() {
  if (!("serviceWorker" in navigator)) return Promise.resolve(false);
  const hadController = Boolean(navigator.serviceWorker.controller);

  // 首次安装不提示；之后每次被新版本接管才提示刷新
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) showUpdateBar();
  });

  return navigator.serviceWorker
    .register(`/sw.js?v=${V}`, { scope: "/" })
    .then((reg) => {
      if (reg.waiting && hadController) showUpdateBar();
      reg.addEventListener("updatefound", () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && hadController) showUpdateBar();
        });
      });
      // 页面稳定后再让它后台补齐剩下的模块与图片，不跟首屏抢带宽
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
