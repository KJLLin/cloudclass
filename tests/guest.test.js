import test from "node:test";
import assert from "node:assert/strict";

import { GUEST_PAGES, normalizeGuestPages, guestPageEnabled } from "../src/lib/guest.js";

test("访客页面白名单只接受已知键并去重", () => {
  assert.deepEqual(normalizeGuestPages(["home", "library"]), ["home", "library"]);
  assert.deepEqual(normalizeGuestPages(["home", "home", "library"]), ["home", "library"]);
  assert.deepEqual(normalizeGuestPages(["home", "admin", "tasks", "__proto__"]), ["home"]);
  assert.deepEqual(normalizeGuestPages(JSON.stringify(["leaderboard"])), ["leaderboard"]);
});

test("损坏或非数组的配置回退为空", () => {
  assert.deepEqual(normalizeGuestPages(undefined), []);
  assert.deepEqual(normalizeGuestPages(null), []);
  assert.deepEqual(normalizeGuestPages("not json"), []);
  assert.deepEqual(normalizeGuestPages({ home: true }), []);
});

test("总开关关闭时任何页面都不放行", () => {
  const config = { enabled: false, pages: ["home", "library"] };
  assert.equal(guestPageEnabled(config, "home"), false);
  assert.equal(guestPageEnabled({ enabled: true, pages: ["home"] }, "home"), true);
  assert.equal(guestPageEnabled({ enabled: true, pages: ["home"] }, "leaderboard"), false);
});

test("访客页面清单稳定为四页", () => {
  assert.deepEqual(
    GUEST_PAGES.map((p) => p.key),
    ["home", "library", "leaderboard", "announcements"]
  );
});
