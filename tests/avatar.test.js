import test from "node:test";
import assert from "node:assert/strict";

import {
  AVATAR_PRESET_KEYS,
  AVATAR_THEME_KEYS,
  initialAvatar,
  normalizeAvatar,
  randomAvatar,
} from "../src/lib/avatar.js";

test("头像接受首字、头像库、上传图片和旧底色", () => {
  assert.equal(normalizeAvatar("initial:blue"), "initial:blue");
  assert.equal(normalizeAvatar("preset:sky"), "preset:sky");
  assert.equal(
    normalizeAvatar("data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA"),
    "data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA"
  );
  assert.equal(normalizeAvatar("blue"), "blue");
  assert.equal(normalizeAvatar("leaf:🌱"), "leaf:🌱");
  assert.equal(normalizeAvatar("paper:云"), "paper:云");
});

test("头像拒绝未知底色、字符、头像库和数据类型", () => {
  assert.equal(normalizeAvatar("grad"), null);
  assert.equal(normalizeAvatar("rainbow:🌈"), null);
  assert.equal(normalizeAvatar("blue:abc"), null);
  assert.equal(normalizeAvatar("initial:rainbow"), null);
  assert.equal(normalizeAvatar("preset:cat"), null);
  assert.equal(normalizeAvatar("data:image/svg+xml;base64,PHN2Zy8+"), null);
  assert.equal(normalizeAvatar("data:text/html;base64,PGgxPg=="), null);
  assert.equal(normalizeAvatar("blue:\u0001"), null);
  assert.equal(normalizeAvatar(""), null);
  assert.equal(normalizeAvatar(null), null);
});

test("上传图片限制在 60KB 字符串内", () => {
  assert.ok(normalizeAvatar(`data:image/png;base64,${"A".repeat(59000)}`));
  assert.equal(normalizeAvatar(`data:image/png;base64,${"A".repeat(61000)}`), null);
});

test("新注册默认头像是按昵称生成的首字图片值", () => {
  const value = initialAvatar("小明");
  assert.ok(value.startsWith("initial:"));
  assert.ok(AVATAR_THEME_KEYS.includes(value.slice(8)));
  assert.equal(initialAvatar("小明"), value);
});

test("头像库键都在服务端白名单里", () => {
  for (const key of AVATAR_PRESET_KEYS) {
    const requested = `preset:${key}`;
    assert.equal(normalizeAvatar(requested), requested);
  }
});

test("随机头像只从预设底色里取", () => {
  for (let i = 0; i < 50; i += 1) assert.ok(AVATAR_THEME_KEYS.includes(randomAvatar()));
});
