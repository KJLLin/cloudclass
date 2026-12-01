/* 浏览器端 ZIP 解析（用于上传前预览文件树，与 Worker 端逻辑一致） */

const SIG_EOCD = 0x06054b50;
const SIG_CEN = 0x02014b50;
const SIG_LOC = 0x04034b50;

export function normalizePath(raw) {
  let p = String(raw || "").replace(/\\/g, "/").trim();
  if (p.startsWith("/")) p = p.slice(1);
  const parts = [];
  for (const seg of p.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") return null;
    parts.push(seg);
  }
  return parts.length ? parts.join("/") : null;
}

async function inflateRaw(bytes) {
  const stream = new Response(bytes).body.pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzip(buffer, opts = {}) {
  const maxFiles = opts.maxFiles || 120;
  const maxTotal = opts.maxTotal || 20 * 1024 * 1024;
  const maxFile = opts.maxFile || 4 * 1024 * 1024;

  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let eocd = -1;
  const scanFrom = Math.max(0, bytes.length - 66000);
  for (let i = bytes.length - 22; i >= scanFrom; i--) {
    if (view.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("不是有效的 ZIP 文件");

  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  if (!count) throw new Error("压缩包里没有文件");
  if (count > maxFiles) throw new Error(`文件太多了（${count} 个，上限 ${maxFiles} 个）`);

  const dec = new TextDecoder("utf-8");
  const out = [];
  let total = 0;

  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== SIG_CEN) throw new Error("ZIP 目录区损坏");
    const method = view.getUint16(offset + 10, true);
    const compSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOff = view.getUint32(offset + 42, true);
    const name = dec.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue;
    if (/^__MACOSX\//i.test(name) || /(^|\/)\._/.test(name) || /(^|\/)\.DS_Store$/i.test(name)) continue;
    const path = normalizePath(name);
    if (!path) continue;

    if (view.getUint32(localOff, true) !== SIG_LOC) throw new Error(`文件头损坏：${path}`);
    const locNameLen = view.getUint16(localOff + 26, true);
    const locExtraLen = view.getUint16(localOff + 28, true);
    const start = localOff + 30 + locNameLen + locExtraLen;
    const raw = bytes.subarray(start, start + compSize);

    let data;
    if (method === 0) data = new Uint8Array(raw);
    else if (method === 8) data = await inflateRaw(raw);
    else throw new Error(`不支持压缩方式 ${method}`);

    if (data.byteLength > maxFile) throw new Error(`文件过大：${path}`);
    total += data.byteLength;
    if (total > maxTotal) throw new Error(`解压后超过 ${(maxTotal / 1048576).toFixed(0)}MB`);

    out.push({ path, size: data.byteLength });
  }

  if (!out.length) throw new Error("压缩包里没有可用文件");
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export function pickEntry(files) {
  const lower = (p) => p.toLowerCase();
  const direct = files.find((f) => lower(f.path) === "index.html");
  if (direct) return direct.path;
  const nested = files
    .filter((f) => lower(f.path).endsWith("index.html"))
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length)[0];
  if (nested) return nested.path;
  const htmls = files.filter((f) => /\.html?$/i.test(f.path));
  return htmls.length === 1 ? htmls[0].path : null;
}

export function fileKind(path) {
  const ext = (/\.([a-z0-9]+)$/i.exec(path) || [])[1]?.toLowerCase() || "";
  if (["png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "ico"].includes(ext)) return "image";
  if (["js", "mjs", "ts"].includes(ext)) return "js";
  if (["css", "scss"].includes(ext)) return "css";
  if (["html", "htm"].includes(ext)) return "html";
  if (["json", "csv", "xml", "md", "txt"].includes(ext)) return "data";
  if (["mp3", "wav", "ogg", "mp4", "webm"].includes(ext)) return "media";
  return "file";
}

export function formatSize(n) {
  if (n == null) return "";
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB";
  return (n / 1048576).toFixed(1) + " MB";
}
