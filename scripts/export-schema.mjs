import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { SCHEMA_SQL } from "../src/lib/schema.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sql = `-- CloudClass 数据库结构（由 npm run schema 生成，与 src/lib/schema.js 保持一致）\n${SCHEMA_SQL.trim()}\n`;

writeFileSync(join(root, "migrations", "0001_init.sql"), sql, "utf8");
writeFileSync(join(root, "schema.sql"), sql, "utf8");
console.log("✅ 已导出 migrations/0001_init.sql 与 schema.sql");
