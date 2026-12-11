import { gzipBuffer, gunzipBuffer, uid } from "../lib/crypto.js";
import { unzip, pickEntry, normalizePath } from "../lib/zip.js";
import { buildZipStore } from "../lib/zipstore.js";
import { ok, fail, parseBody, str, num, clamp, nowIso, today } from "../lib/http.js";
import { isTeacher, isAdmin } from "../lib/session.js";

export const KINDS = ["html", "game", "pkg", "link"];
export const CATEGORIES = [
  "chinese", "math", "english", "physics", "chemistry", "biology",
  "history", "geography", "politics", "it", "art", "pe", "other",
];

const MAX_RAW = 4 * 1024 * 1024; // 原始 HTML 上限 4MB
const MAX_GZIP = 1.9 * 1024 * 1024; // D1 单行上限约 2MB

// 课件包（zip）限制
const MAX_ZIP = 24 * 1024 * 1024; // 上传 zip 体积
const MAX_PKG_TOTAL = 20 * 1024 * 1024; // 解压后总大小
const MAX_PKG_FILES = 120;
const MAX_PKG_FILE = 4 * 1024 * 1024; // 单文件解压后

const SANDBOX_CSP =
  "sandbox allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock allow-downloads";

function truthyFlag(value) {
  if (value === true) return true;
  const text = String(value ?? "").trim().toLowerCase();
  return text === "1" || text === "true" || text === "on" || text === "yes";
}

function downloadName(title, fallback) {
  const base = String(title || "resource")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .slice(0, 60)
    .trim() || "resource";
  return fallback ? `${base}-${fallback}` : base;
}

function attachment(text) {
  const ascii = String(text).replace(/[^\x20-\x7e]+/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(text);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function canSee(user, row) {
  if (row.visibility === "public") return true;
  if (!user) return false;
  if (isTeacher(user)) return true;
  return Boolean(row.class_name) && row.class_name === user.class_name;
}

export async function listResources(env, user, url) {
  const params = url.searchParams;
  const keyword = str(params.get("q"), 60);
  const kind = str(params.get("kind"), 20);
  const category = str(params.get("category"), 20);
  const sort = str(params.get("sort"), 20) || "latest";
  const mine = params.get("mine") === "1";
  const page = clamp(num(params.get("page"), 1), 1, 500);
  const size = clamp(num(params.get("size"), 24), 1, 60);
  const offset = (page - 1) * size;

  const where = [];
  const args = [];

  if (mine) {
    if (!user) return fail("请先登录", 401);
    where.push("r.author_id = ?");
    args.push(user.id);
  } else {
    where.push("r.status = 'published'");
    if (user && isTeacher(user)) {
      where.push("(r.visibility = 'public' OR r.class_name = ? OR r.author_id = ?)");
      args.push(user.class_name || "", user.id);
    } else {
      where.push("(r.visibility = 'public' OR r.class_name = ?)");
      args.push((user && user.class_name) || "\u0000");
    }
  }
  if (keyword) {
    where.push("(r.title LIKE ? OR r.summary LIKE ? OR r.tags LIKE ?)");
    const like = `%${keyword}%`;
    args.push(like, like, like);
  }
  if (KINDS.includes(kind)) {
    where.push("r.kind = ?");
    args.push(kind);
  }
  if (CATEGORIES.includes(category)) {
    where.push("r.category = ?");
    args.push(category);
  }

  const order =
    sort === "popular" ? "r.views DESC, r.created_at DESC"
    : sort === "liked" ? "r.likes DESC, r.created_at DESC"
    : sort === "oldest" ? "r.created_at ASC"
    : "r.created_at DESC";

  const sql = `
    SELECT r.id, r.title, r.summary, r.kind, r.category, r.tags, r.cover, r.views, r.likes,
           r.featured, r.visibility, r.class_name, r.created_at, r.updated_at, r.status, r.allow_download, r.nested,
           (r.content IS NOT NULL) AS has_file, r.link_url,
           (CASE WHEN (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) > 1
                     AND ( r.entry_generated = 1
                        OR ( EXISTS (SELECT 1 FROM resource_files f WHERE f.resource_id = r.id AND lower(f.path) = 'index.html')
                             AND (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id AND (lower(f.path) LIKE '%.html' OR lower(f.path) LIKE '%.htm')) > 1 ) )
                 THEN (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) - 1
                 ELSE (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) END) AS file_count,
           u.display_name AS author, u.avatar AS author_avatar,
           (SELECT COUNT(*) FROM comments c WHERE c.resource_id = r.id) AS comment_count
      FROM resources r JOIN users u ON u.id = r.author_id
     WHERE ${where.join(" AND ")}
     ORDER BY ${order}
     LIMIT ? OFFSET ?`;

  const total = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM resources r WHERE ${where.join(" AND ")}`
  )
    .bind(...args)
    .first();

  const rows = await env.DB.prepare(sql).bind(...args, size, offset).all();
  return ok({
    items: (rows.results || []).map(mapResource),
    total: total ? total.n : 0,
    page,
    size,
  });
}

/** 单层嵌套上限：一个课件包最多挂 12 个其他课件包 */
const MAX_NESTED = 12;

function readNestedIds(raw) {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && /^r_[a-z0-9]+$/i.test(x)) : [];
  } catch {
    return [];
  }
}

function nestedCount(row) {
  return readNestedIds(row.nested).length;
}

function mapResource(row) {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    kind: row.kind,
    category: row.category,
    tags: row.tags ? row.tags.split(",").filter(Boolean) : [],
    cover: row.cover,
    views: row.views,
    likes: row.likes,
    featured: row.featured === 1,
    visibility: row.visibility,
    className: row.class_name,
    status: row.status,
    allowDownload: row.allow_download === 1,
    hasFile: Boolean(row.has_file) || (row.file_count || 0) > 0,
    fileCount: row.file_count || 0,
    nestedCount: nestedCount(row),
    linkUrl: row.link_url || "",
    author: row.author || "未知",
    authorAvatar: row.author_avatar || "grad",
    authorId: row.author_id,
    commentCount: row.comment_count || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** 详情页的“内含资源包”卡片：只要 id / 标题 / 封面 / 文件数，够了 */
async function loadNestedCards(env, user, ids) {
  const ph = ids.map(() => "?").join(",");
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.title, r.summary, r.cover, r.category, r.kind, r.size, r.visibility, r.class_name,
       r.author_id, r.status,
       (CASE WHEN r.kind <> 'pkg' THEN 1
         WHEN (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) > 1
              AND ( r.entry_generated = 1
                 OR ( EXISTS (SELECT 1 FROM resource_files f WHERE f.resource_id = r.id AND lower(f.path) = 'index.html')
                      AND (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id AND (lower(f.path) LIKE '%.html' OR lower(f.path) LIKE '%.htm')) > 1 ) )
         THEN (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) - 1
         ELSE (SELECT COUNT(*) FROM resource_files f WHERE f.resource_id = r.id) END) AS file_count
     FROM resources r WHERE r.id IN (${ph})`
  )
    .bind(...ids)
    .all();
  const byId = new Map((results || []).map((r) => [r.id, r]));
  // 顺带带上子包的文件清单：前端要把它们也缓存下来，断网时跨包引用才不破图
  if (ids.length) {
    const fr = await env.DB.prepare(
      `SELECT resource_id, path, content_type, size FROM resource_files WHERE resource_id IN (${ph}) ORDER BY path`
    )
      .bind(...ids)
      .all();
    const grouped = new Map();
    for (const f of fr.results || []) {
      if (!grouped.has(f.resource_id)) grouped.set(f.resource_id, []);
      grouped.get(f.resource_id).push({ path: f.path, type: f.content_type, size: f.size });
    }
    byId.forEach((r) => {
      const all = grouped.get(r.id) || [];
      const split = splitPackageFiles(all, r.entry_generated === 1);
      r.files = split.files;
    });
  }
  return ids
    .map((id) => byId.get(id))
    .filter((r) => r && r.status === "published")
    .filter(
      (r) =>
        r.visibility === "public" ||
        Boolean(user && (isAdmin(user) || r.author_id === user.id || (user.class_name && r.class_name === user.class_name)))
    )
    .map((r) => ({
      id: r.id,
      title: r.title,
      summary: r.summary || "",
      cover: r.cover,
      category: r.category,
      fileCount: r.file_count || 0,
      size: r.size || 0,
      files: r.files || [],
    }));
}

/** 这个包被哪些上层资源包嵌套了（只可能有一层） */
async function loadNestedParents(env, user, id) {
  const { results } = await env.DB.prepare(
    `SELECT id, title, cover, visibility, class_name, author_id FROM resources
      WHERE kind = 'pkg' AND status = 'published' AND nested LIKE ?`
  )
    .bind(`%"${id}"%`)
    .all();
  return (results || [])
    .filter(
      (r) =>
        r.visibility === "public" ||
        Boolean(user && (isAdmin(user) || r.author_id === user.id || (user.class_name && r.class_name === user.class_name)))
    )
    .map((r) => ({ id: r.id, title: r.title, cover: r.cover }));
}

export async function getResource(env, user, id) {
  const row = await env.DB.prepare(
    `SELECT r.*, u.display_name AS author, u.avatar AS author_avatar
       FROM resources r JOIN users u ON u.id = r.author_id WHERE r.id = ?`
  )
    .bind(id)
    .first();
  if (!row) return fail("资源不存在或已下架", 404);
  if (!canSee(user, row)) return fail("该资源仅对指定班级开放", 403);

  let liked = false;
  if (user) {
    const l = await env.DB.prepare("SELECT 1 AS x FROM likes WHERE resource_id = ? AND user_id = ?")
      .bind(id, user.id)
      .first();
    liked = Boolean(l);
  }
  let files = [];
  let entry = null;
  let contentSize = 0;
  if (row.kind === "pkg") {
    const fr = await env.DB.prepare(
      "SELECT path, content_type, size FROM resource_files WHERE resource_id = ? ORDER BY path"
    )
      .bind(id)
      .all();
    const all = (fr.results || []).map((f) => ({ path: f.path, type: f.content_type, size: f.size }));
    const split = splitPackageFiles(all, row.entry_generated === 1);
    entry = split.entry;
    files = split.files;
    contentSize = files.reduce((sum, f) => sum + (Number(f.size) || 0), 0);
  }
  // 上传者/管理员自己始终能拿到原文件；普通用户要看资源是否开放下载
  const canDownload = row.allow_download === 1 || Boolean(user && (isAdmin(user) || row.author_id === user.id));
  const mapped = {
    ...mapResource(row),
    liked,
    size: row.kind === "pkg" ? contentSize : row.size,
    files,
    entry,
    canDownload,
  };
  if (row.kind === "pkg") {
    mapped.fileCount = files.length;
    mapped.hasFile = files.length > 0;
    const childIds = readNestedIds(row.nested);
    mapped.nested = childIds.length ? await loadNestedCards(env, user, childIds) : [];
    mapped.nestedIn = await loadNestedParents(env, user, row.id);
  } else {
    mapped.nested = [];
    mapped.nestedIn = [];
  }
  return ok({ resource: mapped });
}

async function readUpload(req) {
  const type = req.headers.get("content-type") || "";
  if (type.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    const fields = {};
    for (const [key, value] of form.entries()) {
      if (key !== "file" && typeof value === "string") fields[key] = value;
    }
    const isZip = file && typeof file === "object" && (/zip/i.test(file.type || "") || /\.zip$/i.test(file.name || ""));
    if (isZip) return { fields, html: null, zip: file };
    if (file && typeof file === "object" && "text" in file) {
      return { fields, html: await file.text(), zip: null };
    }
    return { fields, html: null, zip: null };
  }
  const body = await parseBody(req);
  return { fields: body, html: typeof body.html === "string" ? body.html : null, zip: null };
}


/** 没有入口页的压缩包：上传时自动生成一份入口，按文件名列目录 */
function autoEntryHtml(files, { title, summary }) {
  const esc = (v) =>
    String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = (n) => (!n ? "—" : n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
  const rows = files
    .map((f) => {
      const href = f.path.split("/").map(encodeURIComponent).join("/");
      return `<li><a href="${href}"><span>${esc(f.path)}</span><em>${fmt(f.size)}</em></a></li>`;
    })
    .join("");
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 32px 20px;
    background: #f6f8fc; color: #1b2130; font: 15px/1.6 -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
  main { width: min(640px, 100%); background: #fff; border: 1px solid #e5eaf2; border-radius: 18px;
    box-shadow: 0 2px 6px rgba(16,24,40,.06), 0 18px 44px rgba(16,24,40,.08); padding: 28px 26px 22px; }
  .k { font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: #7c8796; margin: 0; }
  h1 { margin: 8px 0 6px; font-size: 22px; letter-spacing: -.01em; }
  .sub { margin: 0 0 18px; color: #5b6676; font-size: 13.5px; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  li a { display: flex; justify-content: space-between; gap: 14px; padding: 10px 12px; border-radius: 11px;
    border: 1px solid #e5eaf2; color: inherit; text-decoration: none; background: #fbfcff; }
  li a:hover { background: #f1f5fb; border-color: #cdd6e3; }
  li a span { overflow-wrap: anywhere; }
  li a em { font-style: normal; color: #7c8796; font-size: 12px; flex: none; }
  .foot { margin: 18px 0 0; font-size: 12px; color: #7c8796; }
  @media (prefers-color-scheme: dark) {
    body { background: #0d1015; color: #e8edf6; }
    main { background: #151a22; border-color: #232b37; box-shadow: none; }
    li a { background: #1b212b; border-color: #232b37; }
    li a:hover { background: #222a35; }
    .sub, .foot, .k, li a em { color: #8b96a8; }
  }
</style></head>
<body><main>
  <p class="k">课件包 · 入口</p>
  <h1>${esc(title)}</h1>
  ${summary ? `<p class="sub">${esc(summary)}</p>` : ""}
  <ul>${rows}</ul>
  <p class="foot">这个入口由云课堂在上传时自动生成，点上面的文件即可查看。</p>
</main></body></html>`;
}


/** 根目录 index.html 作为目录页时不算内容；单页应用的 index.html 仍算内容 */
function splitPackageFiles(all, entryGenerated = false) {
  const entry = pickEntry(all);
  if (!entry || all.length < 2) return { entry, files: all, hidden: false };
  const htmlCount = all.filter((f) => /\.html?$/i.test(f.path)).length;
  const hide = entry.toLowerCase() === "index.html" && (entryGenerated || htmlCount > 1);
  return { entry, files: hide ? all.filter((f) => f.path !== entry) : all, hidden: hide };
}

/** 校验待嵌套的课件包：必须是已发布的 pkg、可见、且自身还没嵌套过（只允许一层） */
async function resolveNestedIds(env, user, raw, selfId) {
  const ids = [...new Set(String(raw || "").split(",").map((v) => v.trim()).filter(Boolean))];
  if (!ids.length) return { ids: [] };
  if (ids.length > MAX_NESTED) return { error: `最多嵌套 ${MAX_NESTED} 个资源包` };
  if (selfId && ids.includes(selfId)) return { error: "不能把资源包嵌套到自己里面" };
  const ph = ids.map(() => "?").join(",");
  const { results } = await env.DB.prepare(
    `SELECT id, title, kind, status, visibility, class_name, author_id, nested FROM resources WHERE id IN (${ph})`
  )
    .bind(...ids)
    .all();
  const rows = results || [];
  if (rows.length !== ids.length) return { error: "有资源包不存在或已被删除" };
  for (const r of rows) {
    if (r.kind !== "pkg") return { error: `「${r.title}」不是课件包，不能放进课件包里` };
    if (r.status !== "published") return { error: `「${r.title}」还没发布，不能嵌套` };
    if (readNestedIds(r.nested).length) {
      return { error: `「${r.title}」本身已经嵌套了别的资源包，最多只支持一层嵌套` };
    }
    const visible =
      r.visibility === "public" ||
      Boolean(user && (isAdmin(user) || r.author_id === user.id || (user.class_name && r.class_name === user.class_name)));
    if (!visible) return { error: `「${r.title}」的可见范围不包含你，不能嵌套` };
  }
  return { ids };
}

export async function createResource(env, user, req) {
  if (!isTeacher(user)) return fail("只有教师或管理员可以发布资源", 403);
  const { fields, html, zip } = await readUpload(req);

  const title = str(fields.title, 60);
  if (title.length < 2) return fail("请填写资源标题（至少 2 个字）");

  let kind = KINDS.includes(str(fields.kind, 10)) ? str(fields.kind, 10) : "html";
  if (zip) kind = "pkg";
  const category = CATEGORIES.includes(str(fields.category, 20)) ? str(fields.category, 20) : "other";
  const summary = str(fields.summary, 200);
  const tags = str(fields.tags, 120);
  const cover = str(fields.cover, 20) || "blue";
  const visibility = str(fields.visibility, 10) === "class" ? "class" : "public";
  const className = visibility === "class" ? str(fields.className, 30) : "";
  const linkUrl = str(fields.linkUrl, 500);
  const allowDownload = truthyFlag(fields.allowDownload) ? 1 : 0;
  const nestedIds = fields.nested !== undefined ? await resolveNestedIds(env, user, fields.nested, null) : { ids: [] };
  if (nestedIds.error) return fail(nestedIds.error);

  let content = null;
  let size = 0;
  let prepared = [];
  let entryGenerated = 0;

  if (kind === "link") {
    if (!/^https?:\/\//i.test(linkUrl)) return fail("请填写以 http(s):// 开头的链接");
  } else if (kind === "pkg") {
    if (!zip) return fail("请上传一个 .zip 课件包");
    if (zip.size > MAX_ZIP) return fail(`压缩包过大（上限 ${(MAX_ZIP / 1048576).toFixed(0)}MB）`, 413);

    let files;
    try {
      files = await unzip(new Uint8Array(await zip.arrayBuffer()), {
        maxFiles: MAX_PKG_FILES,
        maxTotal: MAX_PKG_TOTAL,
        maxFile: MAX_PKG_FILE,
      });
    } catch (err) {
      return fail(err.message || "压缩包解析失败");
    }
    if (!files.length) return fail("压缩包里没有可用的文件");
    if (!pickEntry(files)) {
      const html = autoEntryHtml(files, { title, summary });
      const bytes = new TextEncoder().encode(html);
      files.push({ path: "index.html", bytes, size: bytes.byteLength, type: "text/html; charset=utf-8" });
      entryGenerated = 1;
    }

    let totalGz = 0;
    for (const f of files) {
      const gz = await gzipBuffer(f.bytes);
      if (gz.byteLength > MAX_GZIP) return fail(`文件 ${f.path} 压缩后仍然过大`, 413);
      totalGz += gz.byteLength;
      size += f.size;
      prepared.push({ path: f.path, type: f.type, size: f.size, gz });
    }
    if (totalGz > 12 * 1024 * 1024) return fail("课件包压缩后总大小超过 12MB", 413);
  } else {
    if (!html || html.trim().length < 30) return fail("请上传 HTML 文件或粘贴 HTML 代码");
    if (!/<\s*(html|body|div|canvas|script|style|h1|p|section)/i.test(html)) {
      return fail("内容看起来不是有效的 HTML");
    }
    const raw = new TextEncoder().encode(html);
    if (raw.byteLength > MAX_RAW) return fail("文件过大（上限 4MB）", 413);
    const gz = await gzipBuffer(raw);
    if (gz.byteLength > MAX_GZIP) return fail("内容压缩后仍然过大，请精简后重试", 413);
    content = gz;
    size = raw.byteLength;
  }

  const id = uid("r_");
  const ts = nowIso();
  await env.DB.prepare(
    `INSERT INTO resources (id, title, summary, kind, category, tags, cover, content, link_url, size,
      author_id, visibility, class_name, status, allow_download, entry_generated, nested, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?, ?, ?)`
  )
    .bind(
      id, title, summary, kind, category, tags, cover,
      content, linkUrl || null, size,
      user.id, visibility, className, allowDownload, entryGenerated,
      JSON.stringify(kind === "pkg" ? nestedIds.ids : []), ts, ts
    )
    .run();

  if (prepared.length) {
    // 逐个文件写入：D1 的 batch RPC 会把多个 BLOB 一起序列化，大包容易超过 32MiB。
    // 单条写入虽然多几次往返，但能稳定容纳接近 2MB 的单文件。
    try {
      for (const f of prepared) {
        await env.DB.prepare(
          `INSERT INTO resource_files (id, resource_id, path, content_type, size, data, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).bind(uid("f_"), id, f.path, f.type, f.size, f.gz, ts).run();
      }
    } catch (err) {
      // 不留下“有资源、没文件”的半成品，方便自动化直接重试
      await env.DB.batch([
        env.DB.prepare("DELETE FROM resource_files WHERE resource_id = ?").bind(id),
        env.DB.prepare("DELETE FROM resources WHERE id = ?").bind(id),
      ]).catch(() => {});
      return fail("课件包写入失败：" + (err && err.message ? err.message : "未知错误"), 500);
    }
  }

  return ok({ id, kind, files: prepared.length });
}

export async function updateResource(env, user, id, req) {
  const row = await env.DB.prepare("SELECT * FROM resources WHERE id = ?").bind(id).first();
  if (!row) return fail("资源不存在", 404);
  if (row.author_id !== user.id && !isAdmin(user)) return fail("无权修改该资源", 403);

  const body = await parseBody(req);
  const title = str(body.title, 60) || row.title;
  const summary = body.summary === undefined ? row.summary : str(body.summary, 200);
  const tags = body.tags === undefined ? row.tags : str(body.tags, 120);
  const cover = str(body.cover, 20) || row.cover;
  const category = CATEGORIES.includes(str(body.category, 20)) ? str(body.category, 20) : row.category;
  const visibility = body.visibility === "class" ? "class" : body.visibility === "public" ? "public" : row.visibility;
  const className = visibility === "class" ? str(body.className, 30) : "";
  const allowDownload =
    body.allowDownload === undefined ? row.allow_download === 1 : truthyFlag(body.allowDownload);

  await env.DB.prepare(
    `UPDATE resources SET title = ?, summary = ?, tags = ?, cover = ?, category = ?,
       visibility = ?, class_name = ?, allow_download = ?, updated_at = ? WHERE id = ?`
  )
    .bind(title, summary, tags, cover, category, visibility, className, allowDownload ? 1 : 0, nowIso(), id)
    .run();
  return ok();
}

export async function deleteResource(env, user, id) {
  const row = await env.DB.prepare("SELECT * FROM resources WHERE id = ?").bind(id).first();
  if (!row) return fail("资源不存在", 404);
  if (row.author_id !== user.id && !isAdmin(user)) return fail("无权删除该资源", 403);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM resources WHERE id = ?").bind(id),
    env.DB.prepare("DELETE FROM comments WHERE resource_id = ?").bind(id),
    env.DB.prepare("DELETE FROM likes WHERE resource_id = ?").bind(id),
    env.DB.prepare("DELETE FROM assignments WHERE resource_id = ?").bind(id),
    env.DB.prepare("DELETE FROM resource_files WHERE resource_id = ?").bind(id),
  ]);
  return ok();
}

export async function toggleLike(env, user, id) {
  const row = await env.DB.prepare("SELECT id FROM resources WHERE id = ?").bind(id).first();
  if (!row) return fail("资源不存在", 404);
  const liked = await env.DB.prepare("SELECT 1 AS x FROM likes WHERE resource_id = ? AND user_id = ?")
    .bind(id, user.id)
    .first();

  if (liked) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM likes WHERE resource_id = ? AND user_id = ?").bind(id, user.id),
      env.DB.prepare("UPDATE resources SET likes = MAX(likes - 1, 0) WHERE id = ?").bind(id),
    ]);
    return ok({ liked: false });
  }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO likes (resource_id, user_id, created_at) VALUES (?, ?, ?)").bind(id, user.id, nowIso()),
    env.DB.prepare("UPDATE resources SET likes = likes + 1 WHERE id = ?").bind(id),
  ]);
  return ok({ liked: true });
}

export async function listComments(env, id) {
  const rows = await env.DB.prepare(
    `SELECT c.id, c.content, c.created_at, c.user_id, u.display_name, u.avatar, u.role
       FROM comments c JOIN users u ON u.id = c.user_id
      WHERE c.resource_id = ? ORDER BY c.created_at DESC LIMIT 100`
  )
    .bind(id)
    .all();
  return ok({
    items: (rows.results || []).map((r) => ({
      id: r.id,
      content: r.content,
      createdAt: r.created_at,
      userId: r.user_id,
      author: r.display_name,
      avatar: r.avatar,
      role: r.role,
    })),
  });
}

export async function addComment(env, user, id, req) {
  const body = await parseBody(req);
  const content = str(body.content, 500);
  if (content.length < 1) return fail("评论不能为空");
  const exists = await env.DB.prepare("SELECT id FROM resources WHERE id = ?").bind(id).first();
  if (!exists) return fail("资源不存在", 404);
  await env.DB.prepare("INSERT INTO comments (id, resource_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(uid("c_"), id, user.id, content, nowIso())
    .run();
  await env.DB.prepare("UPDATE users SET points = points + 1 WHERE id = ?").bind(user.id).run();
  return ok();
}

export async function deleteComment(env, user, commentId) {
  const row = await env.DB.prepare("SELECT * FROM comments WHERE id = ?").bind(commentId).first();
  if (!row) return fail("评论不存在", 404);
  if (row.user_id !== user.id && !isTeacher(user)) return fail("无权删除", 403);
  await env.DB.prepare("DELETE FROM comments WHERE id = ?").bind(commentId).run();
  return ok();
}

/** 上报学习时长 + 计入浏览量（同一用户同一资源每天只计一次浏览） */
export async function reportProgress(env, user, id, req) {
  const body = await parseBody(req);
  const seconds = clamp(num(body.seconds, 0), 0, 7200);
  const row = await env.DB.prepare("SELECT id FROM resources WHERE id = ?").bind(id).first();
  if (!row) return fail("资源不存在", 404);

  const day = today();
  const seen = await env.DB.prepare(
    "SELECT id FROM activities WHERE user_id = ? AND resource_id = ? AND action = 'view' AND day = ?"
  )
    .bind(user.id, id, day)
    .first();

  const stmts = [];
  if (!seen) {
    stmts.push(
      env.DB.prepare("INSERT INTO activities (id, user_id, resource_id, action, seconds, day, created_at) VALUES (?, ?, ?, 'view', ?, ?, ?)")
        .bind(uid("a_"), user.id, id, 0, day, nowIso()),
      env.DB.prepare("UPDATE resources SET views = views + 1 WHERE id = ?").bind(id),
      env.DB.prepare("UPDATE users SET points = points + 2 WHERE id = ?").bind(user.id)
    );
  }
  if (seconds > 0) {
    stmts.push(
      env.DB.prepare("INSERT INTO activities (id, user_id, resource_id, action, seconds, day, created_at) VALUES (?, ?, ?, 'study', ?, ?, ?)")
        .bind(uid("a_"), user.id, id, Math.round(seconds), day, nowIso())
    );
  }
  if (stmts.length) await env.DB.batch(stmts);
  return ok();
}

/** 输出 HTML 资源正文，使用 CSP sandbox 隔离，防止上传内容读取站点 Cookie */
export async function serveFile(env, user, id) {
  const row = await env.DB.prepare("SELECT * FROM resources WHERE id = ?").bind(id).first();
  if (!row || !row.content) return new Response("Not Found", { status: 404 });
  if (!canSee(user, row)) return new Response("Forbidden", { status: 403 });

  const raw = row.content instanceof ArrayBuffer ? new Uint8Array(row.content) : row.content;
  const html = await gunzipBuffer(new Uint8Array(raw));
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": SANDBOX_CSP,
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=120",
    },
  });
}

/** 定位课件包入口页 */
async function resolveEntry(env, id) {
  const idx = await env.DB.prepare(
    "SELECT path FROM resource_files WHERE resource_id = ? AND lower(path) LIKE '%index.html' ORDER BY length(path) ASC LIMIT 1"
  )
    .bind(id)
    .first();
  if (idx) return idx.path;
  const only = await env.DB.prepare(
    "SELECT path FROM resource_files WHERE resource_id = ? AND (lower(path) LIKE '%.html' OR lower(path) LIKE '%.htm') LIMIT 2"
  )
    .bind(id)
    .all();
  const list = only.results || [];
  return list.length === 1 ? list[0].path : null;
}

/** 读取课件包内的单个文件；路径非法或文件不存在返回 null */
async function readPackageFile(env, id, relPath) {
  // 浏览器发来的是百分号编码，库里存的是原始文件名，逐段解码后再匹配
  const decoded = (relPath || "")
    .split("/")
    .map((seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    })
    .join("/");
  let clean = "";
  if (decoded) {
    clean = normalizePath(decoded);
    if (!clean) return null; // 目录穿越/非法路径
  }
  const path = clean || (await resolveEntry(env, id));
  if (!path) return null;

  const f = await env.DB.prepare(
    "SELECT path, content_type, data FROM resource_files WHERE resource_id = ? AND path = ?"
  )
    .bind(id, path)
    .first();
  if (!f) return null;

  const raw = f.data instanceof ArrayBuffer ? new Uint8Array(f.data) : f.data;
  const bytes = await gunzipBuffer(new Uint8Array(raw));
  return { path, type: f.content_type || "application/octet-stream", bytes };
}

/**
 * 包内 HTML 里写的 /embed/<目标包>/<文件>，在出站时补上外层包语境，
 * 变成 /embed/<外层包>/<目标包>/<文件>，服务端才能校验"是否声明过引用"。
 */
function rewriteEmbedPaths(text, outerId) {
  const esc = String(outerId).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`/embed/(?!${esc}/)`, "g"), `/embed/${outerId}/`);
}

function packageResponse(file, outerId) {
  const headers = {
    "content-type": file.type,
    "x-content-type-options": "nosniff",
    "cache-control": "private, max-age=300",
    "access-control-allow-origin": "*",
  };
  let body = file.bytes;
  if (file.type.includes("text/html")) {
    headers["content-security-policy"] = SANDBOX_CSP;
    body = new TextEncoder().encode(rewriteEmbedPaths(new TextDecoder().decode(file.bytes), outerId));
  }
  if (file.type.includes("svg")) headers["content-security-policy"] = "sandbox";
  return new Response(body, { headers });
}

/** 课件包：/pkg/:id/<相对路径> */
export async function servePackage(env, user, id, relPath) {
  const row = await env.DB.prepare("SELECT * FROM resources WHERE id = ?").bind(id).first();
  if (!row || row.kind !== "pkg") return new Response("Not Found", { status: 404 });
  if (!canSee(user, row)) return new Response("Forbidden", { status: 403 });

  const file = await readPackageFile(env, id, relPath);
  if (!file) {
    return new Response("Not Found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return packageResponse(file, row.id);
}

/**
 * 跨包引用：/embed/<外层包>/<被引用包>/<相对路径>
 * 三个条件同时满足才返回内容：已登录且可见、外层包在上传时声明了引用该包、请求来自云课堂页面。
 */
export async function serveEmbed(env, user, outerId, targetId, relPath, ctx = {}) {
  const deny = (msg, status = 403) =>
    new Response(msg, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
  if (!user) return deny("请先登录", 401);
  if (outerId === targetId) return deny("不能通过引用接口读取自身", 400);

  const outer = await env.DB.prepare(
    "SELECT id, kind, status, visibility, class_name, author_id, nested FROM resources WHERE id = ?"
  )
    .bind(outerId)
    .first();
  if (!outer || outer.kind !== "pkg") return deny("Not Found", 404);
  if (!canSee(user, outer)) return deny("该资源仅对指定班级开放");
  if (!readNestedIds(outer.nested).includes(targetId)) return deny("这个课件包没有声明引用该资源包");

  const target = await env.DB.prepare(
    "SELECT id, kind, status, visibility, class_name, author_id FROM resources WHERE id = ?"
  )
    .bind(targetId)
    .first();
  if (!target || target.kind !== "pkg") return deny("Not Found", 404);
  if (!canSee(user, target)) return deny("该资源仅对指定班级开放");

  const site = String(ctx.secFetchSite || "").toLowerCase();
  const referer = String(ctx.referer || "");
  const fromPage = site === "same-origin" || site === "same-site" || Boolean(ctx.origin && referer.startsWith(ctx.origin + "/"));
  if (!fromPage) return deny("这个地址只能在云课堂网页内加载");

  const file = await readPackageFile(env, targetId, relPath);
  if (!file) return deny("Not Found", 404);
  return packageResponse(file, outerId);
}

/** 下载原文件：受「允许下载」控制，上传者与管理员自己不受限 */
export async function downloadResource(env, user, id, url) {
  if (!user) return fail("请先登录", 401);
  const row = await env.DB.prepare("SELECT * FROM resources WHERE id = ?").bind(id).first();
  if (!row) return fail("资源不存在或已下架", 404);
  if (!canSee(user, row)) return fail("该资源仅对指定班级开放", 403);
  if (row.kind === "link") return fail("这是一条外链资源，请直接打开链接", 400);

  const allowed = row.allow_download === 1 || isAdmin(user) || row.author_id === user.id;
  if (!allowed) return fail("上传者没有开放这份资源的下载", 403);

  const wantPath = str(url.searchParams.get("path"), 400);
  const wantAll = url.searchParams.get("all") === "1" || (!wantPath && row.kind === "pkg");

  if (row.kind === "pkg" && !wantAll) {
    const clean = normalizePath(
      String(wantPath || "")
        .split("/")
        .map((seg) => {
          try {
            return decodeURIComponent(seg);
          } catch {
            return seg;
          }
        })
        .join("/")
    );
    if (!clean) return fail("文件路径不合法", 400);
    const f = await env.DB.prepare(
      "SELECT path, content_type, data FROM resource_files WHERE resource_id = ? AND path = ?"
    )
      .bind(id, clean)
      .first();
    if (!f) return fail("这个文件不在资源里", 404);
    const raw = f.data instanceof ArrayBuffer ? new Uint8Array(f.data) : f.data;
    const bytes = await gunzipBuffer(new Uint8Array(raw));
    const name = downloadName(row.title, clean.split("/").pop() || "file");
    return new Response(bytes, {
      headers: {
        "content-type": f.content_type || "application/octet-stream",
        "content-disposition": attachment(name),
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  }

  if (row.kind === "pkg") {
    const rows = await env.DB.prepare(
      "SELECT path, data FROM resource_files WHERE resource_id = ? ORDER BY path"
    )
      .bind(id)
      .all();
    const list = [];
    for (const f of rows.results || []) {
      const raw = f.data instanceof ArrayBuffer ? new Uint8Array(f.data) : f.data;
      list.push({ path: f.path, bytes: new Uint8Array(await gunzipBuffer(new Uint8Array(raw))) });
    }
    if (!list.length) return fail("课件包里没有文件", 404);
    const zip = buildZipStore(list);
    return new Response(zip, {
      headers: {
        "content-type": "application/zip",
        "content-disposition": attachment(downloadName(row.title) + ".zip"),
        "cache-control": "no-store",
        "content-length": String(zip.byteLength),
      },
    });
  }

  if (!row.content) return fail("这份资源没有可下载的文件", 404);
  const raw = row.content instanceof ArrayBuffer ? new Uint8Array(row.content) : row.content;
  const bytes = await gunzipBuffer(new Uint8Array(raw));
  return new Response(bytes, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-disposition": attachment(downloadName(row.title) + ".html"),
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export function resourceStats(rows) {
  const out = {};
  for (const r of rows) out[r.kind] = (out[r.kind] || 0) + 1;
  return out;
}
