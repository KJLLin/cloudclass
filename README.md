# CloudClass 云课堂

> 一套可以**完全免费**跑在 Cloudflare 上的智慧学校教学系统 —— 老师发布 HTML 课件与小游戏，学生打开就能用，学习时长、作业与成绩自动记录。

[![Deploy to Cloudflare](https://img.shields.io/badge/Deploy-Cloudflare%20Workers-orange?logo=cloudflare)](https://github.com/KJLLin/cloudclass)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Tests](https://github.com/KJLLin/cloudclass/actions/workflows/ci.yml/badge.svg)](https://github.com/KJLLin/cloudclass/actions/workflows/ci.yml)

**在线演示**：<https://class.bj12z.dpdns.org>
**演示账号**：管理员 `admin / CloudClass@2026` · 教师 `wang / Teacher@123` · 学生 `xiaoming / Student@123`

![首页](docs/screenshots/02-home.png)

---

## 这是什么

一个面向中小学的轻量教学平台：**以学生为中心**，老师只需要把做好的 HTML 互动课件、小游戏上传上去，学生点开就能在浏览器里直接玩、直接用，不需要下载、不需要装软件。

整个系统只有两个 Cloudflare 组件：**Workers**（跑后端 + 托管前端）和 **D1**（SQLite 数据库）。没有服务器、没有容器、没有对象存储，日常访问量完全落在免费额度内。

## 功能

**学生端**

- 资源库：按学科、类型（互动课件 / 小游戏 / 外链）、热度筛选，支持关键词搜索
- 沉浸式播放：课件直接在页面内全屏运行，自动记录学习时长
- 任务中心：查看老师布置的任务、在线提交文字或作品链接、查看分数与评语
- 成长体系：积分、徽章、连续学习天数、28 天学习热力图、班级学习排行榜
- 讨论区：给资源和同学留言互动

**教师端**

- 上传 HTML 课件 / 小游戏（拖拽文件或粘贴代码），支持实时预览
- 设置学科、标签、封面配色、可见范围（全校 / 指定班级）
- 布置任务并关联资源，查看提交进度，在线打分写评语
- 发布班级公告

**管理员**

- 数据概览：用户数、资源数、提交量、近 14 天学习行为曲线
- 用户管理：新建、改角色、重置密码、停用、删除
- 系统设置：平台名称、是否开放注册、教师邀请码

## 界面预览

| 资源库 | 资源播放 |
| --- | --- |
| ![资源库](docs/screenshots/03-library.png) | ![播放](docs/screenshots/04-resource.png) |

| 任务中心 | 个人中心 |
| --- | --- |
| ![任务](docs/screenshots/05-tasks.png) | ![个人](docs/screenshots/06-profile.png) |

| 发布资源（教师） | 管理后台（管理员） |
| --- | --- |
| ![发布](docs/screenshots/07-publish.png) | ![后台](docs/screenshots/08-admin.png) |

<p align="center">
  <img src="docs/screenshots/09-mobile.png" width="360" alt="移动端" />
</p>

## 技术架构

```
浏览器（原生 ES Module SPA，无构建步骤）
        │
        ├── /              静态资源  → Cloudflare Assets（全球边缘节点）
        ├── /files/:id     沙箱 HTML → Worker 解压后返回，CSP sandbox 隔离
        └── /api/*         JSON API  → Worker 路由 → D1 (SQLite)
```

- **后端**：Cloudflare Workers（ES Module 格式），零依赖，手写路由 + PBKDF2 密码哈希 + 会话 Cookie
- **数据库**：D1，首次请求自动建表（`CREATE TABLE IF NOT EXISTS`），无需手动迁移
- **前端**：原生 JavaScript + ES Module，**没有打包步骤**，改完代码刷新即可
- **设计**：Material 3 / Google 风格，CSS 变量驱动，内置浅色与深色主题、响应式（桌面侧边栏 + 移动端底部导航）
- **测试**：`node:test` 单元测试 + `scripts/smoke.mjs` 线上冒烟测试 + GitHub Actions

## 免费额度

| 资源 | 免费额度 | 说明 |
| --- | --- | --- |
| Workers | 10 万次请求 / 天 | 一所学校日常使用绰绰有余 |
| D1 | 5 GB 存储、500 万行读 / 天 | 存 HTML 资源会自动 gzip 压缩 |
| Assets | 不限请求 | 前端静态文件 |

也就是说，**只要不超量，一年 0 元**。

---

## 部署（3 分钟）

### 方式 A：命令行（推荐）

```bash
git clone https://github.com/KJLLin/cloudclass.git
cd cloudclass
npm install

npx wrangler login     # 浏览器里授权一次
npm run setup          # 自动创建 D1 数据库 → 回填配置 → 发布
```

`npm run setup` 会打印出你的访问地址，形如 `https://cloudclass.你的子域.workers.dev`。

### 方式 B：Cloudflare 控制台

1. 打开 Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository**
2. 选择本仓库，构建命令留空，部署命令 `npx wrangler deploy`
3. 在 **Settings → Bindings** 里添加 **D1 database**，变量名必须是 `DB`
4. 重新部署即可

### 方式 C：GitHub Actions 自动部署

在仓库 **Settings → Secrets and variables → Actions** 中添加：

| Secret | 说明 |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | 在 Cloudflare 「我的个人资料 → API 令牌」创建，权限选 *Edit Cloudflare Workers* |
| `CLOUDFLARE_ACCOUNT_ID` | Dashboard 右侧栏的账户 ID |

之后每次 push 到 `main` 都会自动跑测试并部署。若配置了仓库变量 `SMOKE_URL`，部署后还会自动做一次冒烟测试。

## 初始化

首次打开站点会出现「初始化向导」，填写学校名称和管理员账号即可。

勾选**填充演示数据**会生成：

| 角色 | 账号 | 密码 |
| --- | --- | --- |
| 教师 | `wang` | `Teacher@123` |
| 学生 | `xiaoming` | `Student@123` |
| 管理员 | 初始化时自己设置 | — |

（上面的在线演示站点已用 `admin / CloudClass@2026` 初始化，正式环境请自行改名改密）

演示数据包含 6 个可直接玩的互动课件：函数图像实验室、光合作用模拟实验室、单词配对消消乐、元素周期表、打字速度挑战、抛体运动模拟器。

> ⚠️ 上线后请第一时间在「个人中心 → 修改密码」修改管理员密码，并在「管理后台 → 系统设置」里设置教师邀请码。

## 本地开发

```bash
npm install
npm run dev      # http://localhost:8787，使用本地 D1（.wrangler/state）
npm test         # 单元测试
node scripts/smoke.mjs http://localhost:8787   # 冒烟测试
```

新增示例资源：把 HTML 放到 `seed/demo/`，在 `scripts/build-demo.mjs` 的 `META` 里补一条元信息，然后：

```bash
npm run build:demo   # 重新生成 src/seed/demo-data.js
```

## 目录结构

```
cloudclass/
├── src/
│   ├── index.js              # Worker 入口：路由表 + 静态资源 + 沙箱播放
│   ├── lib/                  # 数据库、加密、会话、HTTP 工具
│   ├── routes/               # auth / resources / assignments / social / admin
│   └── seed/                 # 演示数据（demo-data.js 由脚本生成）
├── public/                   # 前端（无构建步骤）
│   ├── index.html
│   └── assets/
│       ├── css/app.css       # Material 3 设计系统
│       └── js/
│           ├── app.js        # 应用外壳与路由
│           ├── api.js        # 接口封装
│           ├── ui.js         # 图标、弹窗、Toast、格式化
│           └── views/        # 首页 / 资源库 / 播放页 / 任务 / 发布 / 后台 / 个人 / 登录
├── migrations/0001_init.sql  # 数据库结构（npm run schema 生成）
├── scripts/                  # setup / smoke / build-demo / export-schema
├── tests/                    # node:test 单元测试
└── wrangler.toml
```

## 数据模型

| 表 | 作用 |
| --- | --- |
| `users` | 用户（学生 / 教师 / 管理员），PBKDF2 密码，积分 |
| `sessions` | 会话（只存 token 的 SHA-256） |
| `resources` | 教学资源，HTML 正文 gzip 后存 BLOB |
| `likes` / `comments` | 点赞与讨论 |
| `assignments` / `submissions` | 任务与提交、批改 |
| `announcements` | 公告 |
| `activities` | 学习行为（浏览、学习时长、提交），驱动排行榜与热力图 |
| `settings` | 平台配置 |

## 主要接口

```
GET    /api/setup/status          初始化状态
POST   /api/setup                 首次初始化
POST   /api/auth/login|register   登录 / 注册
GET    /api/resources             资源列表（q / kind / category / sort / mine）
POST   /api/resources             发布资源（教师）
GET    /files/:id                 沙箱播放 HTML
POST   /api/resources/:id/progress 上报学习时长
GET    /api/assignments           任务列表
POST   /api/assignments/:id/submit 提交作业
POST   /api/submissions/:id/grade  批改（教师）
GET    /api/leaderboard           学习排行榜
GET    /api/admin/users           用户管理（管理员）
```

## 安全设计

- 密码使用 **PBKDF2-SHA256 / 10 万次迭代 + 随机盐**，数据库里看不到明文
- 会话 Cookie 为 `HttpOnly` + `SameSite=Lax`，HTTPS 下自动加 `Secure`；服务端只保存哈希，可随时批量失效
- 上传的 HTML 通过 **CSP `sandbox`** 与独立 iframe 双重隔离：拿不到站点 Cookie、调不到同源接口
- 登录失败 8 次锁定 10 分钟；所有写接口都做角色校验与资源归属校验
- 因为沙箱隔离，课件里**无法使用 `localStorage`**（这是有意的取舍），需要保存进度请引导学生用账号体系

## 常见问题

**课件超过 4MB 怎么办？**
单文件上限 4MB（压缩后需 < 2MB，这是 D1 单行限制）。建议把图片转成 base64 前先压缩，或改用外链资源类型。

**能绑定自己的域名吗？**
可以。Workers → 你的 Worker → Settings → Domains & Routes → Add custom domain。

**数据怎么备份？**
```bash
npx wrangler d1 export cloudclass-db --output=backup.sql
```

**想改成多学校 / 多租户？**
目前是单校部署（一个 Worker 一套 D1）。多学校最简单的做法是每所学校 fork 一份部署，互不影响。

## Roadmap

- [ ] 资源支持多文件（zip 上传 + 静态目录）
- [ ] 课堂实时互动（Durable Objects：抢答、投票、实时排行）
- [ ] 作业附件上传与图片批注
- [ ] 家长只读视图
- [ ] 数据看板导出 Excel

## License

[MIT](LICENSE) © 2026 KJLLin
