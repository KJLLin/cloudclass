import test from "node:test";
import assert from "node:assert/strict";

import { checkinDay, countStreak } from "../src/routes/checkin.js";

test("签到日期按北京时间切日，格式为 YYYY-MM-DD", () => {
  assert.match(checkinDay(), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(checkinDay(-1), /^\d{4}-\d{2}-\d{2}$/);
});

test("连续天数从今天往前数", () => {
  const today = "2026-12-04";
  assert.equal(countStreak([], today), 0);
  assert.equal(countStreak(["2026-12-04"], today), 1);
  assert.equal(countStreak(["2026-12-04", "2026-12-03", "2026-12-02"], today), 3);
  assert.equal(countStreak(["2026-12-04", "2026-12-03", "2026-12-01"], today), 2);
});

test("今天还没打卡时，从昨天起算仍然连续", () => {
  const today = "2026-12-04";
  assert.equal(countStreak(["2026-12-03", "2026-12-02"], today), 2);
  assert.equal(countStreak(["2026-12-02", "2026-12-01"], today), 0);
});
