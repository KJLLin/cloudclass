import test from "node:test";
import assert from "node:assert/strict";
import { unzip, pickEntry, normalizePath, mimeOf } from "../src/lib/zip.js";

/** 造一个 stored（不压缩）的 zip，便于在测试里验证解析逻辑 */
function makeZip(entries) {
  const enc = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const [name, content] of Object.entries(entries)) {
    const nameBytes = enc.encode(name);
    const data = enc.encode(content);
    const crc = 0; // 解析器不校验 CRC
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    const cen = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cen.set(nameBytes, 46);

    locals.push(local, data);
    centrals.push(cen);
    offset += local.length + data.length;
  }

  const cenSize = centrals.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centrals.length, true);
  ev.setUint16(10, centrals.length, true);
  ev.setUint32(12, cenSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cenSize + 22;
  const out = new Uint8Array(total);
  let p = 0;
  for (const part of [...locals, ...centrals, eocd]) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

test("normalizePath 拦截目录穿越", () => {
  assert.equal(normalizePath("a/b/c.js"), "a/b/c.js");
  assert.equal(normalizePath("/index.html"), "index.html");
  assert.equal(normalizePath("./assets/./a.css"), "assets/a.css");
  assert.equal(normalizePath("../etc/passwd"), null);
  assert.equal(normalizePath("a/../../b"), null);
  assert.equal(normalizePath(""), null);
});

test("mimeOf 识别常见课件文件", () => {
  assert.match(mimeOf("index.html"), /text\/html/);
  assert.match(mimeOf("a/b.css"), /text\/css/);
  assert.match(mimeOf("app.js"), /javascript/);
  assert.match(mimeOf("data.json"), /application\/json/);
  assert.equal(mimeOf("logo.png"), "image/png");
  assert.equal(mimeOf("weird.xyz"), "application/octet-stream");
});

test("unzip 解析 stored zip 并跳过目录与系统文件", async () => {
  const buf = makeZip({
    "index.html": "<h1>hi</h1>",
    "assets/app.js": "console.log(1)",
    "assets/": "",
    "__MACOSX/._index.html": "junk",
  });
  const files = await unzip(buf);
  assert.deepEqual(
    files.map((f) => f.path),
    ["index.html", "assets/app.js"]
  );
  assert.equal(new TextDecoder().decode(files[0].bytes), "<h1>hi</h1>");
});

test("unzip 保留中文与空格文件名", async () => {
  const buf = makeZip({
    "index.html": "<p>hi</p>",
    "assets/图 1.svg": "<svg/>",
    "assets/样式 表.css": "body{}",
  });
  const files = await unzip(buf);
  assert.deepEqual(files.map((f) => f.path), ["index.html", "assets/图 1.svg", "assets/样式 表.css"]);
});

test("unzip 对超出数量限制的包报错", async () => {
  const entries = {};
  for (let i = 0; i < 5; i++) entries[`f${i}.txt`] = "x";
  await assert.rejects(() => unzip(makeZip(entries), { maxFiles: 3 }), /文件数量过多/);
});

test("pickEntry 优先根目录 index.html", () => {
  assert.equal(pickEntry([{ path: "a/b/index.html" }, { path: "index.html" }]), "index.html");
  assert.equal(pickEntry([{ path: "site/index.html" }, { path: "site/x.css" }]), "site/index.html");
  assert.equal(pickEntry([{ path: "only.html" }, { path: "x.css" }]), "only.html");
  assert.equal(pickEntry([{ path: "a.html" }, { path: "b.html" }]), null);
});
