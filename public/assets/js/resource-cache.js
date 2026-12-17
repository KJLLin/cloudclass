/* 资源本地缓存：Cache Storage + Service Worker；完整下载后整理成本地课件再播放。 */
/* 版本号由 index.html 注入，全站共用一份 */
const SW_URL = "/sw.js?v=" + ((typeof window !== "undefined" && window.__CC_V) || "dev");
const CACHE_PREFIX = "cc-res-v1-";
const META_PREFIX = "/__cc-res-meta__/";
const OWNER_KEY = "cc-res-owner";
const MAX_CACHES = 6;
// 视频/音频体积大，不随页面一起塞进 srcdoc：先出页面，再单独把媒体补进正在播放的 iframe。
const MEDIA_RE = /\.(?:mp4|webm|ogv|ogg|mp3|m4a|wav|aac|flac)$/i;

let swPromise = null;

export function cacheSupported() {
  return typeof caches !== "undefined" && "serviceWorker" in navigator;
}

export async function ensureServiceWorker() {
  if (!("serviceWorker" in navigator)) return false;
  if (!swPromise) {
    swPromise = navigator.serviceWorker
      .register(SW_URL, { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .catch((err) => {
        swPromise = null;
        throw err;
      });
  }
  try {
    // 兜底：安装卡住时不要一直等，先按在线方式播放
    await Promise.race([swPromise, new Promise((r) => setTimeout(r, 12000))]);
    const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
    if (!navigator.serviceWorker.controller && !reg?.active) return false;
  } catch {
    return false;
  }
  if (navigator.serviceWorker.controller) return true;
  return await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(Boolean(navigator.serviceWorker.controller)), 2500);
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        clearTimeout(timer);
        resolve(true);
      },
      { once: true }
    );
  });
}

function encodePath(path) {
  return String(path || "")
    .split("/")
    .map(encodeURIComponent)
    .join("/");
}

export function resourceEntryUrl(resource) {
  if (!resource || resource.kind === "link") return "";
  if (resource.kind === "pkg") {
    return resource.entry ? `/pkg/${resource.id}/${encodePath(resource.entry)}` : "";
  }
  return `/files/${resource.id}`;
}

function cacheName(id) {
  return `${CACHE_PREFIX}${id}`;
}

function metaKey(id) {
  return `${META_PREFIX}${id}`;
}

function updatedAtOf(resource) {
  return String(resource.updatedAt || resource.createdAt || "");
}

function filesFor(resource, entry) {
  if (resource.kind !== "pkg") return entry ? [entry] : [];
  const urls = (resource.files || []).map((f) => `/pkg/${resource.id}/${encodePath(f.path)}`);
  // 入口是上传时自动生成的包装页，不算内容，不参与缓存；单文件包本身就是入口
  if (!urls.length && entry) urls.push(entry);
  return [...new Set(urls)];
}

async function readMeta(cache, id) {
  const res = await cache.match(metaKey(id));
  if (!res) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function clearOldCaches(currentName) {
  const keys = (await caches.keys()).filter((key) => key.startsWith(CACHE_PREFIX));
  if (keys.length <= MAX_CACHES) return;
  const entries = [];
  for (const key of keys.filter((key) => key !== currentName)) {
    const cache = await caches.open(key);
    const meta = await readMeta(cache, key.slice(CACHE_PREFIX.length));
    entries.push({ key, time: Number(meta?.cachedAt) || 0 });
  }
  entries.sort((a, b) => a.time - b.time);
  const remove = entries.slice(0, Math.max(0, keys.length - MAX_CACHES));
  await Promise.all(remove.map((entry) => caches.delete(entry.key)));
}

export async function ensureCacheOwner(ownerId) {
  if (!cacheSupported()) return;
  const owner = String(ownerId || "guest");
  let prev = null;
  try {
    prev = localStorage.getItem(OWNER_KEY);
  } catch {}
  if (prev !== owner) {
    await clearResourceCaches();
    try {
      localStorage.setItem(OWNER_KEY, owner);
    } catch {}
  }
}

export async function clearResourceCache(id) {
  if (typeof caches === "undefined" || !id) return;
  await caches.delete(cacheName(id));
}

export async function clearResourceCaches() {
  if (typeof caches === "undefined") return;
  const keys = (await caches.keys()).filter((key) => key.startsWith(CACHE_PREFIX));
  await Promise.all(keys.map((key) => caches.delete(key)));
  try {
    localStorage.removeItem(OWNER_KEY);
  } catch {}
}


function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function localAssetPath(raw, baseDir) {
  const value = String(raw || "").trim();
  if (!value || value.startsWith("//") || /^(?:data|blob|http|https|mailto):/.test(value) || value.startsWith("#")) return "";
  try {
    const url = new URL(value, `http://local/${baseDir || ""}`);
    return decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  } catch {
    return "";
  }
}

function rewriteCssUrls(css, cssPath, assets, used) {
  const dir = cssPath.includes("/") ? cssPath.slice(0, cssPath.lastIndexOf("/") + 1) : "";
  return css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g, (all, quote, raw) => {
    const path = localAssetPath(raw, dir);
    const asset = path && assets.get(path);
    if (!asset?.dataUrl) return all;
    used?.add(path);
    return `url("${asset.dataUrl}")`;
  });
}

/** 读入被引用资源包的全部文件（缓存里已有），供沙箱内联 */
async function loadEmbedAssets(resource) {
  const map = new Map();
  if (!resource.nested?.length) return map;
  let cache = null;
  try {
    cache = await caches.open(cacheName(resource.id));
  } catch {
    return map;
  }
  for (const child of resource.nested) {
    for (const f of child.files || []) {
      if (!f?.path) continue;
      const key = `/embed/${resource.id}/${child.id}/${encodePath(f.path)}`;
      const res = await cache.match(key, { ignoreSearch: true });
      if (!res) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      const type = f.type || res.headers.get("content-type") || "application/octet-stream";
      const text = /^(?:text\/|image\/svg|application\/(?:json|javascript|xml))/i.test(type)
        ? new TextDecoder().decode(bytes)
        : null;
      map.set(key, { dataUrl: `data:${type};base64,${bytesToBase64(bytes)}`, type, text });
    }
  }
  return map;
}

/** 把文档里指向 /embed/… 的图片等资源换成缓存里的 data URL（沙箱内请求带不上登录态） */
function applyEmbedAssets(doc, prefix, embedAssets) {
  if (!embedAssets?.size) return;
  for (const [selector, attr] of [
    ["img", "src"],
    ["source", "src"],
    ["video", "poster"],
    ["audio", "src"],
  ]) {
    for (const node of [...doc.querySelectorAll(`${selector}[${attr}]`)]) {
      const raw = node.getAttribute(attr) || "";
      if (!raw || raw.startsWith("data:")) continue;
      let path = "";
      try {
        path = new URL(raw, `https://e${prefix}`).pathname;
      } catch {
        continue;
      }
      const hit = embedAssets.get(path);
      if (hit?.dataUrl) node.setAttribute(attr, hit.dataUrl);
    }
  }
}

/** 把 <iframe src="/embed/…"> 换成 srcdoc 内联，保持沙箱隔离又能带上登录态 */
async function inlineEmbedFrames(doc, resource, embedAssets = new Map()) {
  const frames = [...doc.querySelectorAll("iframe[src]")];
  if (!frames.length) return;
  let cache = null;
  for (const node of frames) {
    const raw = node.getAttribute("src") || "";
    if (!raw.includes("/embed/")) continue;
    let pathname = "";
    try {
      pathname = new URL(raw, location.origin).pathname;
    } catch {
      continue;
    }
    const m = pathname.match(/^\/embed\/(?:[A-Za-z0-9_-]+\/)?([A-Za-z0-9_-]+)\/(.+)$/);
    if (!m) continue;
    const targetId = m[1];
    let rel = m[2];
    try {
      rel = decodeURIComponent(rel);
    } catch {
      continue;
    }
    const key = `/embed/${resource.id}/${targetId}/${encodePath(rel)}`;
    let html = null;
    try {
      cache = cache || (await caches.open(cacheName(resource.id)));
      const hit = await cache.match(key, { ignoreSearch: true });
      if (hit) html = await hit.text();
    } catch {
      html = null;
    }
    if (!html) {
      try {
        // 退路：缓存里还没有（手动打开的子页面），用页面凭证取一次
        const res = await fetch(key, { credentials: "same-origin" });
        if (res.ok) html = await res.text();
      } catch {
        html = null;
      }
    }
    if (!html) continue;
    const inner = new DOMParser().parseFromString(html, "text/html");
    inner.querySelectorAll("base").forEach((n) => n.remove());
    const base = inner.createElement("base");
    base.href = `/embed/${resource.id}/${targetId}/`;
    (inner.head || inner.documentElement).prepend(base);
    // 引用页面自己的图片也是相对路径，同样换成缓存里的 data URL
    applyEmbedAssets(inner, `/embed/${resource.id}/${targetId}/`, embedAssets);
    node.setAttribute("srcdoc", "<!doctype html>\n" + inner.documentElement.outerHTML);
    node.removeAttribute("src");
  }
}

async function localDocumentFromPackage(html, entry, resource, assets, texts, { navPaths = [], embedAssets = new Map() } = {}) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const used = new Set();
  const entryDir = entry.includes("/") ? entry.slice(0, entry.lastIndexOf("/") + 1) : "";
  const root = `/pkg/${resource.id}/`;

  doc.querySelectorAll("base").forEach((node) => node.remove());
  const base = doc.createElement("base");
  base.href = root;
  (doc.head || doc.documentElement).prepend(base);

  for (const link of [...doc.querySelectorAll('link[rel~="stylesheet"][href]')]) {
    const path = localAssetPath(link.getAttribute("href"), entryDir);
    const css = path && texts.get(path);
    if (!css) continue;
    const style = doc.createElement("style");
    style.textContent = rewriteCssUrls(css, path, assets, used);
    link.replaceWith(style);
  }

  for (const script of [...doc.querySelectorAll("script[src]")]) {
    const path = localAssetPath(script.getAttribute("src"), entryDir);
    const code = path && texts.get(path);
    if (!code) continue;
    const inline = doc.createElement("script");
    if (script.type) inline.type = script.type;
    if (script.noModule) inline.noModule = true;
    inline.textContent = code.replace(/<\/script/gi, "<\\/script");
    script.replaceWith(inline);
  }

  for (const [selector, attr] of [["img", "src"], ["source", "src"], ["video", "poster"], ["audio", "src"], ["link", "href"]]) {
    for (const node of [...doc.querySelectorAll(`${selector}[${attr}]`)]) {
      if (selector === "link" && /stylesheet/i.test(node.getAttribute("rel") || "")) continue;
      const path = localAssetPath(node.getAttribute(attr), entryDir);
      const asset = path && assets.get(path);
      if (asset?.dataUrl) {
        node.setAttribute(attr, asset.dataUrl);
        used.add(path);
      }
    }
  }

  for (const node of [...doc.querySelectorAll("[srcset]")]) node.removeAttribute("srcset");

  const shimMap = {};
  for (const [path, asset] of assets) {
    // 只把页面真正引用的二进制，以及可能被脚本 fetch 的文本/JSON 放进 shim。
    // 大体积的 PDF、DOCX、MP4 和未引用子页面不再塞进 srcdoc，避免播放前长时间白屏。
    const textLike = /^(?:text\/(?:plain|javascript|css)|application\/(?:json|javascript|xml)|image\/svg\+xml)/i.test(asset.type);
    if (asset.dataUrl && (used.has(path) || textLike)) shimMap[path] = asset.dataUrl;
  }
  if (Object.keys(shimMap).length) {
    const shim = doc.createElement("script");
    shim.textContent = `window.__CC_LOCAL_FILES__=${JSON.stringify(shimMap)};(function(){const files=window.__CC_LOCAL_FILES__,nativeFetch=window.fetch.bind(window);function keyOf(raw){try{const u=new URL(String(raw),document.baseURI),root=new URL(document.baseURI).pathname;if(u.pathname.startsWith(root))return decodeURIComponent(u.pathname.slice(root.length))}catch{}return String(raw).replace(/\\.\\//g,"")}window.fetch=function(input,init){const key=keyOf(typeof input==='string'?input:input&&input.url);return files[key]?nativeFetch(files[key],init):nativeFetch(input,init)};const nativeOpen=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(method,url,...rest){const key=keyOf(url);return nativeOpen.call(this,method,files[key]||url,...rest)}})();`;
    (doc.head || doc.documentElement).prepend(shim);
  }

  if (navPaths.length) {
    // 课件内部的 HTML 跳转也留在本地：点同包页面时交给外层用缓存重建，不再回网络。
    const nav = doc.createElement("script");
    nav.textContent = `(function(){var paths=${JSON.stringify(navPaths)};var root="/pkg/${resource.id}/";function rel(raw){try{var u=new URL(String(raw),document.baseURI);if(u.pathname.indexOf(root)!==0)return "";return decodeURIComponent(u.pathname.slice(root.length))}catch(e){return ""}}document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;if(!a)return;var href=a.getAttribute("href");if(!href||href.charAt(0)==="#")return;var p=rel(href);if(p&&paths.indexOf(p)>=0){e.preventDefault();parent.postMessage({ccLocalNav:p},"*")}},true)})();`;
    (doc.head || doc.documentElement).append(nav);
  }

  // 媒体（视频/音频）第二批到：页面已经在播，收到数据后原地换成本地地址，不重载页面。
  const media = doc.createElement("script");
  media.textContent = mediaBridge(resource);
  (doc.head || doc.documentElement).append(media);

  // 跨资源包引用：沙箱内的请求带不上登录态，统一改成内联。
  applyEmbedAssets(doc, `/embed/${resource.id}/`, embedAssets);
  await inlineEmbedFrames(doc, resource, embedAssets);

  const out = "<!doctype html>\n" + doc.documentElement.outerHTML;
  // 包内写的 /embed/<引用包>/<文件> 补上本包语境，和在线模式保持一致
  const self = String(resource.id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return out.replace(new RegExp(`/embed/(?!${self}/)`, "g"), `/embed/${resource.id}/`);
}

function mediaBridge(resource) {
  const root = `/pkg/${resource.id}/`;
  return `(function(){var map={},root=${JSON.stringify(root)};function keyOf(raw){if(!raw)return"";try{var u=new URL(String(raw),document.baseURI);var p=decodeURIComponent(u.pathname);if(p.indexOf(root)===0)return p.slice(root.length);var i=p.lastIndexOf("/");return p.slice(i+1)}catch(e){return String(raw).replace(/^\\.\\//,"")}}function pick(raw){var k=keyOf(raw);return map[k]||map[k.split("/").pop()]||""}function swap(n){if(!n||!n.getAttribute)return;var raw=n.getAttribute("src");if(!raw||raw.slice(0,5)==="data:")return;var url=pick(raw);if(!url||url===raw)return;if(n.tagName==="SOURCE"){n.setAttribute("src",url);var par=n.parentNode;if(par&&par.load)try{par.load()}catch(e){}return}var t=0,playing=false;try{t=n.currentTime||0;playing=!n.paused}catch(e){}n.setAttribute("src",url);n.addEventListener("loadedmetadata",function once(){n.removeEventListener("loadedmetadata",once);try{if(t>0)n.currentTime=t}catch(e){}if(playing)try{n.play().catch(function(){})}catch(e){}},{once:true});try{n.load()}catch(e){}}function all(){var ns=document.querySelectorAll("video[src],audio[src],source[src]");for(var i=0;i<ns.length;i++)swap(ns[i])}window.addEventListener("message",function(e){var d=e.data;if(!d||!d.ccMedia)return;for(var k in d.ccMedia)map[k]=d.ccMedia[k];all()});try{new MutationObserver(function(rs){for(var i=0;i<rs.length;i++)swap(rs[i].target)}).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:["src"]})}catch(e){}all();try{parent.postMessage({ccMediaRequest:true},"*")}catch(e){}})();`;
}

/** 生成可离线播放的本地文档；path 用于课件包内的子页面。 */
export async function buildLocalDocument(resource, path = "") {
  if (!resource?.id || resource.kind === "link") return null;
  const target = path || (resource.kind === "pkg" ? resource.entry : "");
  const entry = resource.kind === "pkg" && target ? `/pkg/${resource.id}/${encodePath(target)}` : resourceEntryUrl(resource);
  if (!entry) return null;
  const cache = await caches.open(cacheName(resource.id));
  const entryRes = await cache.match(entry, { ignoreSearch: true });
  if (!entryRes) return null;
  const html = await entryRes.text();
  if (resource.kind !== "pkg") return html;
  if (!/\.(?:html|htm)$/i.test(target || "")) return null;

  const files = resource.files || [];
  const assets = new Map();
  const texts = new Map();
  for (const file of files) {
    if (!file.path) continue;
    const url = `/pkg/${resource.id}/${encodePath(file.path)}`;
    const response = await cache.match(url, { ignoreSearch: true });
    if (!response) continue;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const type = file.type || response.headers.get("content-type") || "application/octet-stream";
    const dataUrl = `data:${type};base64,${bytesToBase64(bytes)}`;
    assets.set(file.path, { dataUrl, type });
    if (/^(?:text\/|application\/(?:json|javascript)|image\/svg\+xml|application\/xml)/i.test(type)) {
      texts.set(file.path, new TextDecoder().decode(bytes));
    }
  }
  const entryPath = target || "index.html";
  if (!texts.has(entryPath)) return null;
  const embedAssets = await loadEmbedAssets(resource);
  const navPaths = (resource.files || [])
    .map((f) => f.path)
    .filter((p) => p && /\.(?:html|htm)$/i.test(p));
  return await localDocumentFromPackage(html, entryPath, resource, assets, texts, { navPaths, embedAssets });
}

/**
 * 第二批：把缓存里的视频/音频读成 data URL，逐个回调，供正在播放的 iframe 原地替换。
 * 体积大，所以不参与首屏拼装。
 */
export async function localMediaAssets(resource, onAsset) {
  if (!resource?.id || resource.kind !== "pkg" || typeof caches === "undefined") return new Map();
  const files = (resource.files || []).filter((f) => f.path && MEDIA_RE.test(f.path));
  const map = new Map();
  if (!files.length) return map;
  const cache = await caches.open(cacheName(resource.id));
  for (const file of files) {
    const url = `/pkg/${resource.id}/${encodePath(file.path)}`;
    try {
      const response = await cache.match(url, { ignoreSearch: true });
      if (!response) continue;
      const bytes = new Uint8Array(await response.arrayBuffer());
      const type = file.type || response.headers.get("content-type") || "application/octet-stream";
      const dataUrl = `data:${type};base64,${bytesToBase64(bytes)}`;
      map.set(file.path, dataUrl);
      onAsset?.(file.path, dataUrl, map);
    } catch {}
  }
  return map;
}

/**
 * 把资源文件全部写入 Cache Storage。
 * 返回 cached（已有同版本缓存）/ fresh（刚缓存好）/ network（回退在线）。
 */
export async function prepareResource(resource, { ownerId = "guest", onProgress, signal } = {}) {
  if (!cacheSupported()) return { mode: "network", reason: "unsupported" };
  const sw = await ensureServiceWorker();
  if (!sw) return { mode: "network", reason: "service-worker" };

  await ensureCacheOwner(ownerId);
  const entry = resourceEntryUrl(resource);
  if (!entry) return { mode: "network", reason: "no-entry" };

  const name = cacheName(resource.id);
  const version = updatedAtOf(resource);
  let cache = await caches.open(name);
  const files = filesFor(resource, entry);
  if (!files.length) return { mode: "network", reason: "empty" };
  // 声明了引用的子包，文件一起存进本包缓存：
  // 课件里写的 /embed/<本包>/<子包>/xx 断网也能命中（SW 跨 cache 搜索）
  const nestedUrls = [];
  for (const child of resource.nested || []) {
    for (const f of child.files || []) {
      if (!f?.path) continue;
      nestedUrls.push({ url: `/embed/${resource.id}/${child.id}/${encodePath(f.path)}`, size: Number(f.size) || 0 });
    }
  }
  const targets = [...files, ...nestedUrls.map((n) => n.url)];
  const meta = await readMeta(cache, resource.id);
  if (
    meta &&
    meta.updatedAt === version &&
    Number(meta.fileCount) === files.length &&
    Number(meta.nestedFileCount || 0) === nestedUrls.length &&
    (await cache.match(files[0], { ignoreSearch: true })) &&
    (!nestedUrls.length || (await cache.match(nestedUrls[0].url, { ignoreSearch: true })))
  ) {
    return {
      mode: "cached",
      entry,
      fileCount: files.length,
      bytes: Number(meta.bytes) || 0,
    };
  }

  if (meta) await caches.delete(name);
  cache = await caches.open(name);

  const sizes = new Map();
  if (resource.kind === "pkg") {
    for (const f of resource.files || []) sizes.set(`/pkg/${resource.id}/${encodePath(f.path)}`, Number(f.size) || 0);
    for (const n of nestedUrls) sizes.set(n.url, n.size);
  } else {
    sizes.set(entry, Number(resource.size) || 0);
  }
  const totalBytes =
    resource.kind === "pkg"
      ? (resource.files || []).reduce((sum, f) => sum + (Number(f.size) || 0), 0) +
        nestedUrls.reduce((sum, n) => sum + n.size, 0)
      : Number(resource.size) || 0;

  let doneBytes = 0;
  let doneFiles = 0;
  onProgress?.({ doneFiles, totalFiles: targets.length, doneBytes, totalBytes });
  try {
    for (const url of targets) {
      if (signal?.aborted) throw Object.assign(new Error("已跳过缓存"), { name: "AbortError" });
      const res = await fetch(url, { credentials: "same-origin", cache: "reload", signal });
      if (!res.ok) {
        // 子包可能改了可见范围，缺一个文件不该让整包缓存失败
        if (!url.startsWith(`/pkg/${resource.id}/`)) continue;
        throw new Error(`文件 ${url} 加载失败（${res.status}）`);
      }
      const declared = Number(res.headers.get("content-length")) || 0;
      let received = 0;
      let body;
      if (res.body) {
        // 边读边报字节进度，进度条和速度才不是一格一格跳
        const chunks = [];
        const reader = res.body.getReader();
        while (true) {
          if (signal?.aborted) throw Object.assign(new Error("已跳过缓存"), { name: "AbortError" });
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.length) {
            chunks.push(value);
            received += value.length;
            onProgress?.({
              doneFiles,
              totalFiles: targets.length,
              doneBytes: doneBytes + received,
              totalBytes,
              fileBytes: received,
              fileTotal: declared || sizes.get(url) || 0,
            });
          }
        }
        body = new Blob(chunks);
      } else {
        body = await res.blob();
        received = body.size;
      }
      await cache.put(
        url,
        new Response(body, {
          status: 200,
          headers: {
            "content-type": res.headers.get("content-type") || "application/octet-stream",
            "content-length": String(received || body.size || 0),
          },
        })
      );
      doneFiles += 1;
      doneBytes += received;
      onProgress?.({ doneFiles, totalFiles: targets.length, doneBytes, totalBytes });
    }
    const metaBody = {
      id: resource.id,
      updatedAt: version,
      fileCount: files.length,
      nestedFileCount: nestedUrls.length,
      bytes: totalBytes,
      cachedAt: Date.now(),
    };
    await cache.put(
      metaKey(resource.id),
      new Response(JSON.stringify(metaBody), {
        headers: { "content-type": "application/json; charset=utf-8" },
      })
    );
    await clearOldCaches(name).catch(() => {});
    return { mode: "fresh", entry, fileCount: files.length, bytes: totalBytes, nestedFiles: nestedUrls.length, serviceWorker: sw };
  } catch (err) {
    await caches.delete(name).catch(() => {});
    if (err?.name === "AbortError") return { mode: "network", reason: "aborted" };
    return { mode: "network", reason: err?.message || "cache-failed" };
  }
}
