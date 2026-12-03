/**
 * 极简 ZIP 解析（仅支持 stored / deflate，足够课件包使用）
 * 运行在 Worker 与浏览器（都提供 DecompressionStream）
 */

const SIG_EOCD = 0x06054b50;
const SIG_CEN = 0x02014b50;
const SIG_LOC = 0x04034b50;

const TEXT_EXT = new Set([
  "html", "htm", "css", "js", "mjs", "json", "svg", "txt", "md", "xml", "csv", "map",
]);

export function extOf(path) {
  const m = /\.([a-z0-9]+)$/i.exec(path);
  return m ? m[1].toLowerCase() : "";
}

const MIME = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  webm: "video/webm",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  txt: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  wasm: "application/wasm",
};

export function mimeOf(path) {
  return MIME[extOf(path)] || "application/octet-stream";
}

export function isTextPath(path) {
  return TEXT_EXT.has(extOf(path));
}

/** 统一成 a/b/c 形式，拒绝 ../ 与绝对路径 */
export function normalizePath(raw) {
  let p = String(raw || "").replace(/\\/g, "/").trim();
  if (p.startsWith("/")) p = p.slice(1);
  const parts = [];
  for (const seg of p.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") return null;
    parts.push(seg);
  }
  if (!parts.length) return null;
  return parts.join("/");
}

async function inflateRaw(bytes) {
  const stream = new Response(bytes).body.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * 解析 zip → [{ path, bytes, size, type }]
 * 超限直接抛错，错误信息会原样展示给上传者
 */
export async function unzip(buffer, opts = {}) {
  const maxFiles = opts.maxFiles || 120;
  const maxTotal = opts.maxTotal || 20 * 1024 * 1024;
  const maxFile = opts.maxFile || 4 * 1024 * 1024;

  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // 找 EOCD（从尾部往前扫，容忍注释最多 64KB）
  let eocd = -1;
  const scanFrom = Math.max(0, bytes.length - 66000);
  for (let i = bytes.length - 22; i >= scanFrom; i--) {
    if (view.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("不是有效的 ZIP 文件（找不到目录区）");

  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  if (!count) throw new Error("压缩包里没有文件");
  if (count > maxFiles) throw new Error(`文件数量过多（${count} 个，上限 ${maxFiles} 个）`);

  const dec = new TextDecoder("utf-8");
  const out = [];
  let total = 0;

  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== SIG_CEN) throw new Error("ZIP 目录区损坏");
    const method = view.getUint16(offset + 10, true);
    const compSize = view.getUint32(offset + 20, true);
    const rawSize = view.getUint32(offset + 24, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOff = view.getUint32(offset + 42, true);
    const name = dec.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue; // 目录
    if (/^__MACOSX\//i.test(name) || /(^|\/)\._/.test(name) || /(^|\/)\.DS_Store$/i.test(name)) continue;
    const path = normalizePath(name);
    if (!path) continue;

    if (view.getUint32(localOff, true) !== SIG_LOC) throw new Error(`文件头损坏：${path}`);
    const locNameLen = view.getUint16(localOff + 26, true);
    const locExtraLen = view.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + locNameLen + locExtraLen;
    const raw = bytes.subarray(dataStart, dataStart + compSize);

    let data;
    if (method === 0) data = new Uint8Array(raw);
    else if (method === 8) data = await inflateRaw(raw);
    else throw new Error(`不支持压缩方式 ${method}（请用标准 zip）`);

    if (data.byteLength > maxFile) throw new Error(`文件过大：${path}（超过 ${(maxFile / 1048576).toFixed(0)}MB）`);
    total += data.byteLength;
    if (total > maxTotal) throw new Error(`压缩包解压后过大（上限 ${(maxTotal / 1048576).toFixed(0)}MB）`);

    out.push({ path, bytes: data, size: data.byteLength || rawSize, type: mimeOf(path) });
  }

  if (!out.length) throw new Error("压缩包里没有可用的文件");
  return out;
}

/** 猜测入口 HTML：index.html 优先，其次唯一的 .html */
export function pickEntry(files) {
  const lower = (p) => p.toLowerCase();
  const direct = files.find((f) => lower(f.path) === "index.html");
  if (direct) return direct.path;
  const nested = files
    .filter((f) => lower(f.path).endsWith("index.html"))
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length)[0];
  if (nested) return nested.path;
  const htmls = files.filter((f) => /\.html?$/i.test(f.path));
  if (htmls.length === 1) return htmls[0].path;
  return null;
}
