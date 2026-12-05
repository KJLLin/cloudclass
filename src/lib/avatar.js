/**
 * 头像存三种值：
 * - `initial:<theme>` 昵称首字生成的图片（新注册默认）
 * - `preset:<key>` 头像库里的固定插画
 * - `data:image/{png,jpeg,webp};base64,...` 用户上传并压到 200px 的图片
 *
 * 旧的 `theme:glyph` 仍然原样接受，前端会继续把它画成首字图片，避免历史账号丢失头像。
 */
export const AVATAR_THEME_KEYS = [
  "blue",
  "leaf",
  "indigo",
  "amber",
  "coral",
  "teal",
  "clay",
  "slate",
  "paper",
  "night",
];

export const AVATAR_PRESET_KEYS = ["sky", "leaf", "sun", "rose", "violet", "teal", "slate", "night"];

const THEME_SET = new Set(AVATAR_THEME_KEYS);
const PRESET_SET = new Set(AVATAR_PRESET_KEYS);
const IMAGE_DATA_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_AVATAR_LENGTH = 60000;

function hashCode(value) {
  let h = 0;
  const str = String(value || "云");
  for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** 同一昵称始终得到同一种首字底色，注册和后台建号都走这里。 */
export function initialAvatar(seed = "") {
  return `initial:${AVATAR_THEME_KEYS[hashCode(seed) % AVATAR_THEME_KEYS.length]}`;
}

export function normalizeAvatar(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > MAX_AVATAR_LENGTH) return null;

  if (raw.startsWith("initial:")) {
    const key = raw.slice("initial:".length);
    return THEME_SET.has(key) ? raw : null;
  }

  if (raw.startsWith("preset:")) {
    const key = raw.slice("preset:".length);
    return PRESET_SET.has(key) ? raw : null;
  }

  if (raw.startsWith("data:image/")) {
    return IMAGE_DATA_RE.test(raw) ? raw : null;
  }

  const sep = raw.indexOf(":");
  const key = (sep === -1 ? raw : raw.slice(0, sep)).trim();
  if (!THEME_SET.has(key)) return null;
  const glyph = sep === -1 ? "" : raw.slice(sep + 1).trim();
  if ([...glyph].length > 2 || /[\u0000-\u001f\u007f]/.test(glyph)) return null;
  return glyph ? `${key}:${glyph}` : key;
}

/** 保留给旧调用方；新账号默认头像请用 initialAvatar。 */
export function randomAvatar() {
  return AVATAR_THEME_KEYS[Math.floor(Math.random() * AVATAR_THEME_KEYS.length)];
}
