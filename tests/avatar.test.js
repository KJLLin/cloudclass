import test from "node:test";
import assert from "node:assert/strict";

import { AVATAR_THEME_KEYS, normalizeAvatar, randomAvatar } from "../src/lib/avatar.js";

test("头像接受预设底色与 1–2 个字符", () => {
  assert.equal(normalizeAvatar("blue"), "blue");
  assert.equal(normalizeAvatar("leaf:🌱"), "leaf:🌱");
  assert.equal(normalizeAvatar("paper:云"), "paper:云");
  assert.equal(normalizeAvatar("  night:🌙  "), "night:🌙");
});

test("头像拒绝未知底色、超长字符和控制字符", () => {
  assert.equal(normalizeAvatar("grad"), null);
  assert.equal(normalizeAvatar("rainbow:🌈"), null);
  assert.equal(normalizeAvatar("blue:abc"), null);
  assert.equal(normalizeAvatar("blue:\u0001"), null);
  assert.equal(normalizeAvatar(""), null);
  assert.equal(normalizeAvatar(null), null);
});

test("随机头像只从预设底色里取", () => {
  for (let i = 0; i < 50; i += 1) assert.ok(AVATAR_THEME_KEYS.includes(randomAvatar()));
});
