const BASE = "/api";

export async function api(path, { method = "GET", body, signal } = {}) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: body !== undefined ? { "content-type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    // 离线时，已看过的单个资源仍能打开（配合本地缓存的课件包）
    const snap = method === "GET" ? readResourceSnapshot(path) : null;
    if (snap) return snap;
    const offline = new Error("网络不可用，联网后会自动恢复");
    offline.code = "offline";
    offline.status = 0;
    throw offline;
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok || data.ok === false) {
    const err = new Error((data && data.error) || `请求失败（${res.status}）`);
    err.status = res.status;
    err.code = data && data.code;
    throw err;
  }
  if (method === "GET") saveResourceSnapshot(path, data);
  return data;
}

/* 离线兜底：单条资源详情留一份本地快照，断网也能打开已缓存的课件 */
const RES_SNAP = "cc-res-snap-v1:";
const RES_PATH = /^\/resources\/[A-Za-z0-9_-]+$/;

function saveResourceSnapshot(path, data) {
  if (!RES_PATH.test(path) || !data?.resource) return;
  try {
    localStorage.setItem(RES_SNAP + path, JSON.stringify({ at: Date.now(), data }));
  } catch {}
}

function readResourceSnapshot(path) {
  if (!RES_PATH.test(path)) return null;
  try {
    const raw = localStorage.getItem(RES_SNAP + path);
    if (!raw) return null;
    const snap = JSON.parse(raw);
    return snap?.data?.resource ? { ...snap.data, offline: true } : null;
  } catch {
    return null;
  }
}

export async function upload(path, formData) {
  const res = await fetch(BASE + path, { method: "POST", body: formData, credentials: "same-origin" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const err = new Error(data.error || `上传失败（${res.status}）`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/* 启动信息离线可用：联网时留一份快照，断网时用上次的壳继续进入 */
const BOOT_SNAPSHOT = "cc-boot-v1";

export async function bootstrap() {
  try {
    const data = await api("/bootstrap");
    try {
      localStorage.setItem(BOOT_SNAPSHOT, JSON.stringify({ at: Date.now(), data }));
    } catch {}
    return data;
  } catch (err) {
    try {
      const raw = localStorage.getItem(BOOT_SNAPSHOT);
      if (raw) {
        const snap = JSON.parse(raw);
        if (snap?.data?.installed) return { ...snap.data, offline: true, offlineAt: snap.at };
      }
    } catch {}
    throw err;
  }
}

export const auth = {
  me: () => api("/auth/me"),
  status: () => api("/setup/status"),
  setup: (body) => api("/setup", { method: "POST", body }),
  login: (body) => api("/auth/login", { method: "POST", body }),
  register: (body) => api("/auth/register", { method: "POST", body }),
  logout: () => api("/auth/logout", { method: "POST" }),
  updateMe: (body) => api("/auth/me", { method: "PATCH", body }),
  password: (body) => api("/auth/password", { method: "POST", body }),
  oauth: () => api("/me/oauth"),
  unbindOauth: (provider) => api(`/me/oauth/${provider}`, { method: "DELETE" }),
};

export const resources = {
  list: (params = {}) => api("/resources?" + new URLSearchParams(params)),
  get: (id) => api(`/resources/${id}`),
  create: (body) => api("/resources", { method: "POST", body }),
  createFile: (form) => upload("/resources", form),
  createPackage: (form) => upload("/resources", form),
  update: (id, body) => api(`/resources/${id}`, { method: "PATCH", body }),
  remove: (id) => api(`/resources/${id}`, { method: "DELETE" }),
  like: (id) => api(`/resources/${id}/like`, { method: "POST" }),
  comments: (id) => api(`/resources/${id}/comments`),
  comment: (id, content) => api(`/resources/${id}/comments`, { method: "POST", body: { content } }),
  progress: (id, seconds) => api(`/resources/${id}/progress`, { method: "POST", body: { seconds } }),
  mine: () => api("/my/resources"),
};

export const tasks = {
  list: (params = {}) => api("/assignments?" + new URLSearchParams(params)),
  get: (id) => api(`/assignments/${id}`),
  create: (body) => api("/assignments", { method: "POST", body }),
  update: (id, body) => api(`/assignments/${id}`, { method: "PATCH", body }),
  remove: (id) => api(`/assignments/${id}`, { method: "DELETE" }),
  submit: (id, body) => api(`/assignments/${id}/submit`, { method: "POST", body }),
  grade: (id, body) => api(`/submissions/${id}/grade`, { method: "POST", body }),
};

export const me = {
  prefs: () => api("/me/preferences"),
  savePrefs: (patch) => api("/me/preferences", { method: "PATCH", body: patch }),
  clearActivity: () => api("/me/activity", { method: "DELETE" }),
  exportUrl: "/api/me/export",
  apiTokens: () => api("/me/api-tokens"),
  createApiToken: (body) => api("/me/api-tokens", { method: "POST", body }),
  revokeApiToken: (id) => api(`/me/api-tokens/${id}`, { method: "DELETE" }),
};

export const checkin = {
  status: () => api("/checkin"),
  checkIn: () => api("/checkin", { method: "POST" }),
};

export const cards = {
  summary: () => api("/cards/summary"),
  mine: () => api("/cards/mine"),
};

export const guest = {
  session: () => api("/guest/session"),
  overview: () => api("/guest/overview"),
  resources: (params = {}) => api("/guest/resources?" + new URLSearchParams(params)),
  resource: (id) => api(`/guest/resources/${id}`),
  leaderboard: (range = "week") => api("/guest/leaderboard?range=" + (range === "all" ? "all" : "week")),
  announcements: (limit = 20) => api("/guest/announcements?limit=" + limit),
};

export const social = {
  overview: () => api("/overview"),
  announcements: () => api("/announcements"),
  announce: (body) => api("/announcements", { method: "POST", body }),
  leaderboard: (params = {}) => api("/leaderboard?" + new URLSearchParams(params)),
  profile: () => api("/profile"),
};

export const admin = {
  overview: () => api("/admin/overview"),
  users: (params = {}) => api("/admin/users?" + new URLSearchParams(params)),
  createUser: (body) => api("/admin/users", { method: "POST", body }),
  updateUser: (id, body) => api(`/admin/users/${id}`, { method: "PATCH", body }),
  removeUser: (id) => api(`/admin/users/${id}`, { method: "DELETE" }),
  settings: () => api("/admin/settings"),
  saveSettings: (body) => api("/admin/settings", { method: "POST", body }),
};
