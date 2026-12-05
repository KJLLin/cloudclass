/* 资源本地缓存：Cache Storage + Service Worker；完整下载后整理成本地课件再播放。 */
const SW_URL = "/sw.js?v=20261205u";
const CACHE_PREFIX = "cc-res-v1-";
const META_PREFIX = "/__cc-res-meta__/";
const OWNER_KEY = "cc-res-owner";
const MAX_CACHES = 6;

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
    await swPromise;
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
  if (entry && !urls.includes(entry)) urls.unshift(entry);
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

function localDocumentFromPackage(html, entry, resource, assets, texts, { navPaths = [] } = {}) {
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

  return "<!doctype html>\n" + doc.documentElement.outerHTML;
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
  const navPaths = (resource.files || [])
    .map((f) => f.path)
    .filter((p) => p && /\.(?:html|htm)$/i.test(p));
  return localDocumentFromPackage(html, entryPath, resource, assets, texts, { navPaths });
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
  const meta = await readMeta(cache, resource.id);
  if (meta && meta.updatedAt === version && (await cache.match(entry, { ignoreSearch: true }))) {
    return {
      mode: "cached",
      entry,
      fileCount: Number(meta.fileCount) || 0,
      bytes: Number(meta.bytes) || 0,
    };
  }

  if (meta) await caches.delete(name);
  cache = await caches.open(name);
  const files = filesFor(resource, entry);
  if (!files.length) return { mode: "network", reason: "empty" };

  const sizes = new Map();
  if (resource.kind === "pkg") {
    for (const f of resource.files || []) sizes.set(`/pkg/${resource.id}/${encodePath(f.path)}`, Number(f.size) || 0);
  } else {
    sizes.set(entry, Number(resource.size) || 0);
  }
  const totalBytes = resource.kind === "pkg"
    ? (resource.files || []).reduce((sum, f) => sum + (Number(f.size) || 0), 0)
    : Number(resource.size) || 0;

  let doneBytes = 0;
  let doneFiles = 0;
  onProgress?.({ doneFiles, totalFiles: files.length, doneBytes, totalBytes });
  try {
    for (const url of files) {
      if (signal?.aborted) throw Object.assign(new Error("已跳过缓存"), { name: "AbortError" });
      const res = await fetch(url, { credentials: "same-origin", cache: "reload", signal });
      if (!res.ok) throw new Error(`文件 ${url} 加载失败（${res.status}）`);
      await cache.put(url, res.clone());
      doneFiles += 1;
      doneBytes += sizes.get(url) || 0;
      onProgress?.({ doneFiles, totalFiles: files.length, doneBytes, totalBytes });
    }
    const metaBody = {
      id: resource.id,
      updatedAt: version,
      fileCount: files.length,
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
    return { mode: "fresh", entry, fileCount: files.length, bytes: totalBytes, serviceWorker: sw };
  } catch (err) {
    await caches.delete(name).catch(() => {});
    if (err?.name === "AbortError") return { mode: "network", reason: "aborted" };
    return { mode: "network", reason: err?.message || "cache-failed" };
  }
}
