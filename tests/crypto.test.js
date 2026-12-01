import test from "node:test";
import assert from "node:assert/strict";

import {
  hashPassword,
  verifyPassword,
  gzipBuffer,
  gunzipBuffer,
  uid,
  randomToken,
  sha256,
} from "../src/lib/crypto.js";

test("密码哈希可以正确校验", async () => {
  const hash = await hashPassword("Teacher@123");
  assert.match(hash, /^pbkdf2\$100000\$/);
  assert.equal(await verifyPassword("Teacher@123", hash), true);
  assert.equal(await verifyPassword("teacher@123", hash), false);
  assert.equal(await verifyPassword("", hash), false);
});

test("同一密码两次哈希结果不同（含随机盐）", async () => {
  const a = await hashPassword("same-password");
  const b = await hashPassword("same-password");
  assert.notEqual(a, b);
});

test("非法哈希串直接返回 false 而不是抛错", async () => {
  assert.equal(await verifyPassword("x", "not-a-hash"), false);
  assert.equal(await verifyPassword("x", null), false);
});

test("gzip / gunzip 往返一致", async () => {
  const html = "<!doctype html><html><body><h1>你好，云课堂</h1></body></html>".repeat(40);
  const gz = await gzipBuffer(new TextEncoder().encode(html));
  assert.ok(gz.byteLength < html.length);
  const back = new TextDecoder().decode(await gunzipBuffer(gz));
  assert.equal(back, html);
});

test("uid 只包含安全字符且长度稳定", () => {
  for (let i = 0; i < 50; i++) {
    const id = uid("r_");
    assert.match(id, /^r_[a-z0-9]{12}$/);
  }
});

test("sha256 输出稳定的 64 位十六进制", async () => {
  const h = await sha256("cloudclass");
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, await sha256("cloudclass"));
});

test("randomToken 长度与唯一性", () => {
  const set = new Set();
  for (let i = 0; i < 200; i++) set.add(randomToken(16));
  assert.equal(set.size, 200);
});
