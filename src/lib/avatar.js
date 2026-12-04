/**
 * 头像取值统一为 `themeKey:glyph`，glyph 可为空，空时回退到昵称首字。
 * 旧的随机主题键（grad/leaf/rocket…）仍然接受，但会被前端映射到默认配色。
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

const THEME_SET = new Set(AVATAR_THEME_KEYS);

export function normalizeAvatar(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;
  const sep = raw.indexOf(":");
  const key = (sep === -1 ? raw : raw.slice(0, sep)).trim();
  if (!THEME_SET.has(key)) return null;
  const glyph = sep === -1 ? "" : raw.slice(sep + 1).trim();
  if ([...glyph].length > 2 || /[\u0000-\u001f\u007f]/.test(glyph)) return null;
  return glyph ? `${key}:${glyph}` : key;
}

export function randomAvatar() {
  return AVATAR_THEME_KEYS[Math.floor(Math.random() * AVATAR_THEME_KEYS.length)];
}
