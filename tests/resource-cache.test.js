import test from "node:test";
import assert from "node:assert/strict";
import { resourceEntryUrl } from "../public/assets/js/resource-cache.js";

test("资源入口：课件包按入口文件编码路径", () => {
  assert.equal(
    resourceEntryUrl({ id: "r_1", kind: "pkg", entry: "章节 1/index.html" }),
    "/pkg/r_1/%E7%AB%A0%E8%8A%82%201/index.html"
  );
});

test("资源入口：单文件指向 files 接口", () => {
  assert.equal(resourceEntryUrl({ id: "r_2", kind: "html" }), "/files/r_2");
});

test("资源入口：外链与缺少入口的包没有本地入口", () => {
  assert.equal(resourceEntryUrl({ id: "r_3", kind: "link", linkUrl: "https://example.com" }), "");
  assert.equal(resourceEntryUrl({ id: "r_4", kind: "pkg", entry: "" }), "");
});
