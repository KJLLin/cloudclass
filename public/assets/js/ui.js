/* 通用 UI 工具：图标、提示、弹窗、格式化 */
import { glassToast, glassConfirm } from "./glass.js";

const ICONS = {
  home: '<path d="M3 10.6 12 3l9 7.6"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1H10v-5.5h4V21h3.5a1 1 0 0 0 1-1V9.5"/>',
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 1 5.5 18H20v3H5.5A1.5 1.5 0 0 1 4 19.5z"/>',
  tasks: '<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="m8 12 2.6 2.6L16.5 9"/>',
  megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h2l4.5 3.6V6.4L6 10H4a1 1 0 0 0-1 1z"/><path d="M14 8.5a4.6 4.6 0 0 1 0 7"/><path d="M17 6a8.4 8.4 0 0 1 0 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrowUp: '<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>',
  settings: '<path d="M4 7h9M18.5 7H21M4 17h3M12.5 17H21"/><circle cx="15.5" cy="7" r="2.4"/><circle cx="9.5" cy="17" r="2.4"/>',
  user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.6 20c.9-3.6 3.9-5.5 7.4-5.5s6.5 1.9 7.4 5.5"/>',
  search: '<circle cx="11" cy="11" r="6.6"/><path d="m16 16 4.5 4.5"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="m10 8-4 4 4 4"/><path d="M6 12h10"/>',
  heart: '<path d="M12 20s-7-4.3-7-9.3A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.7C19 15.7 12 20 12 20z"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  play: '<path d="M8 5.4 18.5 12 8 18.6z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 5H5.5v1.6A3.6 3.6 0 0 0 9 10.2M16 5h2.5v1.6a3.6 3.6 0 0 1-3.5 3.6"/><path d="M12 13v4M9 20h6"/>',
  back: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
  trash: '<path d="M4 7h16"/><path d="M9.5 7V5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7"/><path d="M6.5 7l.9 12a2 2 0 0 0 2 1.9h5.2a2 2 0 0 0 2-1.9l.9-12"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/>',
  upload: '<path d="M12 16.5V4"/><path d="m7 9 5-5 5 5"/><path d="M4.5 16v2.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V16"/>',
  link: '<path d="M10.5 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5L12 7"/><path d="M13.5 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5L12 17"/>',
  code: '<path d="m8 8-4 4 4 4"/><path d="m16 8 4 4-4 4"/>',
  star: '<path d="m12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.8l5.9-.9z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/>',
  message: '<path d="M21 12a8 8 0 0 1-8 8H8.2L4 22l1-4.4A8 8 0 1 1 21 12z"/>',
  game: '<rect x="2.8" y="7" width="18.4" height="10.6" rx="5.3"/><path d="M7.6 10.6v3.4M5.9 12.3h3.4"/><circle cx="16" cy="11.4" r=".9"/><circle cx="18" cy="13.6" r=".9"/>',
  sparkle: '<path d="M12 3.5 13.6 9 19 10.5 13.6 12 12 17.5 10.4 12 5 10.5 10.4 9z"/><path d="m18 16.4.7 2.2 2.3.7-2.3.7-.7 2.2-.7-2.2-2.3-.7 2.3-.7z"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2"/><path d="M12 7.9v.1"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chart: '<path d="M4 20V10M9.3 20V4M14.7 20v-7M20 20V7"/>',
  file: '<path d="M14 3.5v5h5"/><path d="M19 21H5.5a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 5.5 3H14l5 5v11.5A1.5 1.5 0 0 1 17.5 21z"/>',
  shield: '<path d="M12 3 5 6v6c0 4.6 3.1 7.8 7 9 3.9-1.2 7-4.4 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  send: '<path d="M21 3 10.5 13.5"/><path d="M21 3l-7 18-3.5-7.5L3 10z"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
  flame: '<path d="M12 21c3.9 0 6-2.6 6-5.8 0-4.2-4-6.4-4-10.2 0 0-4 2-4 6 0-1-1-2.5-1-2.5-1.4 1.7-3 4-3 6.7C6 18.4 8.1 21 12 21z"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.7-3.1 3.2-4.8 6-4.8s5.3 1.7 6 4.8"/><path d="M16 5.4a3 3 0 0 1 0 5.8M18 19c-.2-2.2-1-3.9-2.2-5"/>',
  folder: '<path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18z"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4.5V11h-6.5"/>',
  /* 学科：统一 1.7 线宽，与导航同一家族 */
  setSquare: '<path d="M4 20V5.5L18.5 20z"/><path d="M8.6 20v-2.6M11.6 20v-2.6M14.6 17.4v-2.6"/>',
  type: '<path d="M5 19 12 5l7 14"/><path d="M8.3 13.8h7.4"/>',
  orbit: '<circle cx="12" cy="12" r="2.9"/><ellipse cx="12" cy="12" rx="9.3" ry="4" transform="rotate(-30 12 12)"/>',
  flask: '<path d="M9.5 3.5h5M10 3.5v4.9L5.7 16.6A2.4 2.4 0 0 0 7.8 20h8.4a2.4 2.4 0 0 0 2.1-3.4L14 8.4V3.5"/><path d="M7.6 14.5h8.8"/>',
  leaf: '<path d="M20 4c-8.2 0-14 4.4-14 11a5 5 0 0 0 5 5c6.6 0 9-6.2 9-16z"/><path d="M6 20c1.8-6 5.8-9.2 10.4-11"/>',
  landmark: '<path d="M3.5 9.5 12 4l8.5 5.5"/><path d="M5.5 10.5v7.5M9.8 10.5v7.5M14.2 10.5v7.5M18.5 10.5v7.5"/><path d="M3 20.5h18"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.3 2.4 3.5 5.3 3.5 8.5S14.3 18.1 12 20.5c-2.3-2.4-3.5-5.3-3.5-8.5S9.7 5.9 12 3.5z"/>',
  scale: '<path d="M12 4.5v15"/><path d="M7.5 19.5h9"/><path d="M4 8.5h16"/><path d="M4 8.5 2 13.6a2.6 2.6 0 0 0 4 0z"/><path d="M20 8.5l2 5.1a2.6 2.6 0 0 1-4 0z"/>',
  cpu: '<rect x="7" y="7" width="10" height="10" rx="2.2"/><path d="M10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.9-.9 1.9-1.9 0-1.1-.8-1.7-.8-2.6 0-.9.7-1.4 1.7-1.4h1.5a4.2 4.2 0 0 0 4.2-4.2c0-3.8-3.8-6.9-8.5-6.9z"/><circle cx="8.2" cy="9.6" r=".9"/><circle cx="12" cy="7.6" r=".9"/><circle cx="15.8" cy="9.6" r=".9"/>',
  ball: '<circle cx="12" cy="12" r="8.5"/><path d="M4.2 9.2c4.6 1.5 11 1.5 15.6 0M4.2 14.8c4.6-1.5 11-1.5 15.6 0"/><path d="M12 3.5v17"/>',
  stack: '<path d="M12 3.8 20 7.6l-8 3.8-8-3.8z"/><path d="M4 12l8 3.8 8-3.8"/><path d="M4 16.4l8 3.8 8-3.8"/>',
  package: '<path d="M12 3.6 20 7.5v9L12 20.4 4 16.5v-9z"/><path d="M4 7.5l8 3.9 8-3.9"/><path d="M12 11.4v9"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1z"/>',
  lock: '<rect x="4.5" y="10" width="15" height="10.5" rx="2.6"/><path d="M8 10V7.6a4 4 0 0 1 8 0V10"/>',
  inbox: '<path d="M3.5 13.5 6.2 5.5h11.6l2.7 8"/><path d="M3.5 13.5h4.8l1 2.4h5.4l1-2.4h4.8v5.4a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2z"/>',
  plug: '<path d="M9 3.5v5M15 3.5v5"/><path d="M6.5 8.5h11V12a5.5 5.5 0 0 1-11 0z"/><path d="M12 17.5v3"/>',
  copy: '<rect x="8" y="8" width="11" height="11" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/>',
  download: '<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4.5 17.5V19a1.5 1.5 0 0 0 1.5 1.5h12A1.5 1.5 0 0 0 19 19v-1.5"/>',
  monitor: '<rect x="3" y="4.5" width="18" height="12.5" rx="2.4"/><path d="M8 20.5h8M12 17v3.5"/>',
};

export function icon(name, size = 22) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ""}</svg>`;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const CATEGORY_LABELS = {
  chinese: "语文", math: "数学", english: "英语", physics: "物理", chemistry: "化学",
  biology: "生物", history: "历史", geography: "地理", politics: "道德与法治",
  it: "信息技术", art: "艺术", pe: "体育", other: "综合",
};

export const KIND_LABELS = { html: "互动课件", game: "小游戏", pkg: "课件包", link: "外部链接" };
export const ROLE_LABELS = { student: "学生", teacher: "教师", admin: "管理员" };
export function roleLabel(role) {
  return ROLE_LABELS[role] || role;
}

export const CATEGORY_ICONS = {
  chinese: "book", math: "setSquare", english: "type", physics: "orbit", chemistry: "flask",
  biology: "leaf", history: "landmark", geography: "globe", politics: "scale",
  it: "cpu", art: "palette", pe: "ball", other: "stack",
};
export const KIND_ICONS = { html: "code", game: "game", pkg: "package", link: "link" };
export const BADGE_ICONS = {
  newcomer: "leaf", explorer: "compass", marathon: "clock", homework: "edit",
  perfect: "trophy", social: "message", streak: "flame", author: "sparkle",
};
export function categoryIcon(category, size = 44) {
  return icon(CATEGORY_ICONS[category] || "stack", size);
}

const COVERS = ["blue", "indigo", "violet", "green", "cyan", "amber", "rose", "slate"];
export const COVER_LIST = COVERS;

export function coverClass(key) {
  return "cover-" + (COVERS.includes(key) ? key : COVERS[hashCode(String(key)) % COVERS.length]);
}

export const AVATAR_THEMES = [
  { key: "blue", label: "课堂蓝", bg: "#1967d2", ink: "#ffffff" },
  { key: "leaf", label: "草叶绿", bg: "#1f7a4d", ink: "#ffffff" },
  { key: "indigo", label: "夜读靛", bg: "#3d49bd", ink: "#ffffff" },
  { key: "amber", label: "书签黄", bg: "#8a5100", ink: "#fff8e7" },
  { key: "coral", label: "珊瑚红", bg: "#b3261e", ink: "#ffffff" },
  { key: "teal", label: "湖水青", bg: "#0f7b93", ink: "#ffffff" },
  { key: "clay", label: "陶土棕", bg: "#a04a1d", ink: "#ffffff" },
  { key: "slate", label: "石墨灰", bg: "#445365", ink: "#ffffff" },
  { key: "paper", label: "纸页米", bg: "#f3e8d5", ink: "#6b4a24" },
  { key: "night", label: "夜航黑", bg: "#232936", ink: "#f8faff" },
];

export const AVATAR_PRESETS = [
  { key: "sky", label: "晴空", theme: "blue" },
  { key: "leaf", label: "青叶", theme: "leaf" },
  { key: "sun", label: "暖阳", theme: "amber" },
  { key: "rose", label: "莓果", theme: "coral" },
  { key: "violet", label: "夜读", theme: "indigo" },
  { key: "teal", label: "海盐", theme: "teal" },
  { key: "slate", label: "石墨", theme: "slate" },
  { key: "night", label: "夜航", theme: "night" },
];

const PRESET_MAP = new Map(AVATAR_PRESETS.map((p) => [p.key, p]));
const THEME_MAP = new Map(AVATAR_THEMES.map((t) => [t.key, t]));

function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function themeForName(name = "") {
  return AVATAR_THEMES[hashCode(String(name || "云")) % AVATAR_THEMES.length];
}

function initialSvg(name, theme, glyph = "") {
  const ch = glyph || [...String(name || "?").trim()][0] || "?";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
    <rect width="96" height="96" fill="${theme.bg}"/>
    <text x="48" y="50" text-anchor="middle" dominant-baseline="central"
      font-family="PingFang SC,Microsoft YaHei,system-ui,sans-serif" font-size="42" font-weight="600"
      fill="${theme.ink}">${escapeHtml(ch)}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function initialAvatarValue(name = "") {
  return `initial:${themeForName(name).key}`;
}

export function presetAvatarSrc(key) {
  return PRESET_MAP.has(key) ? `/assets/avatars/${key}.svg` : "";
}

export function parseAvatar(value, name = "") {
  const raw = String(value || "").trim();
  if (raw.startsWith("data:image/")) {
    return { kind: "upload", src: raw, theme: themeForName(name), glyph: "" };
  }
  if (raw.startsWith("preset:")) {
    const preset = PRESET_MAP.get(raw.slice(7));
    if (preset) {
      return { kind: "preset", preset, theme: THEME_MAP.get(preset.theme), glyph: "" };
    }
  }
  if (raw.startsWith("initial:")) {
    const theme = THEME_MAP.get(raw.slice(8));
    if (theme) return { kind: "initial", theme, glyph: "" };
  }
  const sep = raw.indexOf(":");
  const key = sep === -1 ? raw : raw.slice(0, sep);
  const glyph = sep === -1 ? "" : [...raw.slice(sep + 1).trim()].slice(0, 2).join("");
  if (THEME_MAP.has(key)) return { kind: "initial", theme: THEME_MAP.get(key), glyph };
  return { kind: "initial", theme: themeForName(name), glyph: "" };
}

export function composeAvatar(themeKey, glyph = "") {
  const key = THEME_MAP.has(themeKey) ? themeKey : "blue";
  const chars = [...String(glyph || "").trim()].slice(0, 2).join("");
  return chars ? `${key}:${chars}` : key;
}

export function avatarImageSrc(name, avatar = "") {
  const parsed = parseAvatar(avatar, name);
  if (parsed.kind === "upload") return parsed.src;
  if (parsed.kind === "preset") return presetAvatarSrc(parsed.preset.key);
  return initialSvg(name, parsed.theme, parsed.glyph);
}

export function avatarHtml(name, { size = 34, cls = "", avatar = "", tag = "span", attrs = "" } = {}) {
  const parsed = parseAvatar(avatar, name);
  const src = avatarImageSrc(name, avatar);
  const background = parsed.kind === "upload" ? "var(--surface-2)" : parsed.theme.bg;
  const open = `<${tag}${attrs ? " " + attrs : ""} class="avatar avatar-image ${cls}" data-avatar-kind="${parsed.kind}" style="width:${size}px;height:${size}px;background:${background}">`;
  return `${open}<img src="${escapeHtml(src)}" alt="" draggable="false" decoding="async" /></${tag}>`;
}

export function toast(message, type = "info") {
  // 液态玻璃就绪后交给 GlassToaster；未就绪 / 加载失败时走下面的原生实现
  if (glassToast(message, type)) return;
  const root = document.getElementById("toast-root");
  if (!root) return;
  const text = String(message ?? "");
  // 连点同一个操作不堆叠重复提示
  const last = root.lastElementChild;
  if (last && last.dataset.text === text && !last.classList.contains("leaving")) {
    clearTimeout(last._timer);
    last._timer = setTimeout(() => dismissToast(last), 2400);
    return;
  }
  const node = document.createElement("div");
  node.className = "toast " + type;
  node.dataset.text = text;
  node.textContent = text;
  root.appendChild(node);
  while (root.children.length > 3) dismissToast(root.firstElementChild, true);
  requestAnimationFrame(() => node.classList.add("in"));
  node._timer = setTimeout(() => dismissToast(node), 2600);
}

function dismissToast(node, immediate = false) {
  if (!node || node.classList.contains("leaving")) return;
  clearTimeout(node._timer);
  node.classList.add("leaving");
  setTimeout(() => node.remove(), immediate ? 0 : 200);
}

export function confirmDialog({ title = "确认操作", message = "", okText = "确定", danger = false, cancelText = "取消" } = {}) {
  // 液态玻璃 alert dialog；组件岛未就绪时退回原生 <dialog>
  const glass = glassConfirm({ title, message, okText, danger, cancelText });
  if (glass) return glass;
  return new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "modal";
    dlg.innerHTML = `<div class="modal-inner">
      <div class="modal-head">
        <h3>${escapeHtml(title)}</h3><span class="spacer"></span>
        <button class="icon-btn modal-x" data-act="cancel" aria-label="关闭">${icon("close", 18)}</button>
      </div>
      <p style="color:var(--ink-2);font-size:13.5px;margin:0">${escapeHtml(message)}</p>
      <div class="modal-foot">
        <button class="btn ghost" data-act="cancel">${escapeHtml(cancelText)}</button>
        <button class="btn ${danger ? "danger" : ""}" data-act="ok">${escapeHtml(okText)}</button>
      </div>
    </div>`;
    document.body.appendChild(dlg);
    dlg.showModal();
    dlg.addEventListener("click", (e) => {
      // 点弹窗外的遮罩等同取消；点内容区不关
      if (e.target === dlg) { dlg.close(); resolve(false); return; }
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "ok") { dlg.close(); resolve(true); }
      if (act === "cancel") { dlg.close(); resolve(false); }
    });
    dlg.addEventListener("close", () => { setTimeout(() => dlg.remove(), 240); resolve(false); });
    requestAnimationFrame(() => activateRipples(dlg));
  });
}

export function formDialog({ title, fields = [], okText = "提交" }) {
  return new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "modal";
    const body = fields
      .map((f) => {
        const attrs = [
          f.required ? "required" : "",
          f.minLength ? `minlength="${f.minLength}"` : "",
          f.pattern ? `pattern="${escapeHtml(f.pattern)}"` : "",
          f.inputmode ? `inputmode="${f.inputmode}"` : "",
          f.autocomplete ? `autocomplete="${f.autocomplete}"` : "",
        ]
          .filter(Boolean)
          .join(" ");
        const hint = f.hint ? `<div class="hint">${escapeHtml(f.hint)}</div>` : "";
        if (f.type === "textarea") {
          return `<div class="field"><label>${escapeHtml(f.label)}</label>
            <textarea class="textarea" name="${f.name}" placeholder="${escapeHtml(f.placeholder || "")}" ${attrs}>${escapeHtml(f.value || "")}</textarea>${hint}</div>`;
        }
        const inputType = f.type || "text";
        return `<div class="field"><label>${escapeHtml(f.label)}</label>
          <input class="input" type="${inputType}" name="${f.name}" value="${escapeHtml(f.value || "")}" placeholder="${escapeHtml(f.placeholder || "")}" ${attrs} />${hint}</div>`;
      })
      .join("");
    dlg.innerHTML = `<div class="modal-inner">
      <div class="modal-head">
        <h3>${escapeHtml(title)}</h3><span class="spacer"></span>
        <button class="icon-btn modal-x" data-act="cancel" aria-label="关闭">${icon("close", 18)}</button>
      </div>
      <form method="dialog" id="dlg-form">${body}
        <div class="modal-foot">
          <button type="button" class="btn ghost" data-act="cancel">取消</button>
          <button type="submit" class="btn">${escapeHtml(okText)}</button>
        </div>
      </form>
    </div>`;
    document.body.appendChild(dlg);
    dlg.showModal();
    const first = dlg.querySelector("input, textarea");
    if (first) {
      first.focus();
      if (first.value) first.select?.();
    }
    dlg.querySelectorAll("[data-act=cancel]").forEach((b) => b.addEventListener("click", () => dlg.close()));
    dlg.querySelector("#dlg-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const data = {};
      new FormData(e.target).forEach((v, k) => (data[k] = v));
      dlg.close();
      resolve(data);
    });
    dlg.addEventListener("close", () => { setTimeout(() => dlg.remove(), 240); resolve(null); });
    requestAnimationFrame(() => activateRipples(dlg));
  });
}

export function activateRipples(root = document) {
  root.querySelectorAll(".btn, .chip, .rail-item").forEach((el) => {
    if (el.dataset.rippleBound) return;
    el.dataset.rippleBound = "1";
    el.addEventListener("pointerdown", (e) => {
      const rect = el.getBoundingClientRect();
      const size = 46;
      const span = document.createElement("span");
      span.className = "ripple";
      span.style.width = span.style.height = size + "px";
      span.style.left = e.clientX - rect.left - size / 2 + "px";
      span.style.top = e.clientY - rect.top - size / 2 + "px";
      el.appendChild(span);
      setTimeout(() => span.remove(), 520);
    });
  });
}

/** 北京时间（UTC+8）的日期键 YYYY-MM-DD，与服务端 today() 保持同一口径 */
export function dayKey(offsetDays = 0) {
  return new Date(Date.now() + 8 * 3600 * 1000 + offsetDays * 86400000).toISOString().slice(0, 10);
}

export function timeAgo(iso) {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const diff = Date.now() - t;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  const day = Math.floor(hour / 24);
  if (day < 30) return `${day} 天前`;
  const d = new Date(iso);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

export function formatDate(iso) {
  if (!iso) return "未设置";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "未设置";
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function countdown(iso) {
  if (!iso) return "不限时";
  const diff = new Date(iso).getTime() - Date.now();
  if (diff < 0) return "已截止";
  const day = Math.floor(diff / 86400000);
  if (day >= 1) return `还剩 ${day} 天`;
  const hour = Math.floor(diff / 3600000);
  if (hour >= 1) return `还剩 ${hour} 小时`;
  return "即将截止";
}

export function emptyState(text, sub = "") {
  return `<div class="empty"><div class="ico">${icon("folder", 44)}</div><p>${escapeHtml(text)}</p>${sub ? `<p style="font-size:12px">${escapeHtml(sub)}</p>` : ""}</div>`;
}

export function skeletonGrid(n = 6) {
  return `<div class="card-grid">${Array.from({ length: n })
    .map(() => `<div class="res-card"><div class="skeleton" style="aspect-ratio:16/10;border-radius:0"></div>
      <div style="padding:14px 16px"><div class="skeleton" style="height:14px;width:70%;margin-bottom:8px"></div>
      <div class="skeleton" style="height:11px;width:45%"></div></div></div>`)
    .join("")}</div>`;
}

/* 提交成功的小彩带 */
/** 数字滚动：只改 textContent，rAF 驱动，系统减弱动效时直接落位 */
/** 是否跟随系统的「减少动态效果」设置 */
export function prefersReducedMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function countUp(el, to, { duration = 420 } = {}) {
  if (!el) return;
  const target = Number(to);
  if (!Number.isFinite(target)) {
    el.textContent = String(to);
    return;
  }
  if (prefersReducedMotion()) {
    el.textContent = String(target);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = String(Math.round(target * eased));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function celebrate() {
  if (prefersReducedMotion()) return;
  const wrap = document.createElement("div");
  wrap.className = "confetti";
  const colors = ["#1967d2", "#34a853", "#fbbc04", "#e5484d", "#445365", "#0f7b93"];
  for (let i = 0; i < 26; i++) {
    const s = document.createElement("i");
    s.style.left = 50 + (Math.random() * 26 - 13) + "%";
    s.style.background = colors[i % colors.length];
    s.style.setProperty("--dx", (Math.random() * 280 - 140).toFixed(0) + "px");
    s.style.setProperty("--dy", (-170 - Math.random() * 200).toFixed(0) + "px");
    s.style.setProperty("--rot", (Math.random() * 720 - 360).toFixed(0) + "deg");
    s.style.animationDelay = (Math.random() * 0.14).toFixed(2) + "s";
    wrap.appendChild(s);
  }
  document.body.appendChild(wrap);
  setTimeout(() => wrap.remove(), 1700);
}
