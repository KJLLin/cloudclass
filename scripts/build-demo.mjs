import { readFile, writeFile, readdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const demoDir = join(root, "seed", "demo");
const outFile = join(root, "src", "seed", "demo-data.js");

const META = {
  "math-function-lab.html": {
    title: "函数图像实验室",
    summary: "拖动 a、b、c 三个滑块，实时观察二次函数图像、顶点、对称轴与判别式的变化。",
    kind: "html",
    category: "math",
    cover: "indigo",
    tags: ["二次函数", "图像变换", "九年级"],
  },
  "photosynthesis-lab.html": {
    title: "光合作用模拟实验室",
    summary: "调节光照与二氧化碳浓度，观察叶片产氧速率变化，找出限制因素。",
    kind: "html",
    category: "biology",
    cover: "green",
    tags: ["光合作用", "实验模拟", "七年级"],
  },
  "word-match-game.html": {
    title: "单词配对消消乐",
    summary: "中英文单词配对闯关小游戏，60 秒内配对尽可能多的单词，连击得分更高。",
    kind: "game",
    category: "english",
    cover: "amber",
    tags: ["单词", "记忆", "小游戏"],
  },
  "periodic-table.html": {
    title: "元素周期表 · 互动版",
    summary: "点击前 36 号元素查看原子序数、相对原子质量、类别与生活用途。",
    kind: "html",
    category: "chemistry",
    cover: "violet",
    tags: ["元素周期表", "化学", "九年级"],
  },
  "typing-challenge.html": {
    title: "打字速度挑战",
    summary: "边打字边背单词：根据中文释义拼写英文，统计正确率、连击与 WPM。",
    kind: "game",
    category: "it",
    cover: "cyan",
    tags: ["打字", "单词", "信息技术"],
  },
  "projectile-motion.html": {
    title: "抛体运动模拟器",
    summary: "调节初速度、抛射角与重力加速度，观察平抛/斜抛轨迹并计算射程与最大高度。",
    kind: "html",
    category: "physics",
    cover: "blue",
    tags: ["抛体运动", "运动学", "高一"],
  },
};

const files = (await readdir(demoDir)).filter((f) => f.endsWith(".html")).sort();
const items = [];
for (const file of files) {
  const html = await readFile(join(demoDir, file), "utf8");
  const meta = META[file] || { title: file, summary: "", kind: "html", category: "other", cover: "blue", tags: [] };
  items.push({ ...meta, html });
}

const banner = `// 本文件由 scripts/build-demo.mjs 自动生成，请勿手动修改。
// 源文件位于 seed/demo/*.html，新增示例资源后执行 npm run build:demo 重新生成。
`;

await writeFile(outFile, banner + "export const DEMO_RESOURCES = " + JSON.stringify(items, null, 2) + ";\n", "utf8");
console.log(`✅ 已打包 ${items.length} 个示例资源 -> src/seed/demo-data.js`);
