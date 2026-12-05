# CloudClass 云课堂

> 一套可以**完全免费**跑在 Cloudflare 上的智慧学校教学系统 —— 老师发布 HTML 课件与小游戏，学生打开就能用，学习时长、作业与成绩自动记录。

[![Deploy to Cloudflare](https://img.shields.io/badge/Deploy-Cloudflare%20Workers-orange?logo=cloudflare)](https://github.com/KJLLin/cloudclass)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Tests](https://github.com/KJLLin/cloudclass/actions/workflows/ci.yml/badge.svg)](https://github.com/KJLLin/cloudclass/actions/workflows/ci.yml)

**在线站点**：<https://class.bj12z.dpdns.org> —— 首次打开会直接进入初始化向导，填学校名称和管理员账号即可用

![首页](docs/screenshots/02-home.png)

---

## 这是什么

一个面向中小学的轻量教学平台：**以学生为中心**，老师只需要把做好的 HTML 互动课件、小游戏上传上去，学生点开就能在浏览器里直接玩、直接用，不需要下载、不需要装软件。

整个系统只有两个 Cloudflare 组件：**Workers**（跑后端 + 托管前端）和 **D1**（SQLite 数据库）。没有服务器、没有容器、没有对象存储，日常访问量完全落在免费额度内。

## 功能

**学生端**

- 资源库：按学科、类型（互动课件 / 课件包 / 小游戏 / 外链）、最新或最热筛选，支持关键词搜索
- 沉浸式播放：课件直接在页面内全屏运行，自动记录学习时长
- 任务中心：查看老师布置的任务、在线提交文字或作品链接、查看分数与评语
- 成长体系：积分、徽章、连续学习天数、28 天学习热力图、班级学习排行榜
- 每日打卡：首页一键打卡，每次 +2 积分；连续天数自动累计，并配一张图和一句衬线体的每日一言
- 讨论区：给资源和同学留言互动
- 图片头像：注册默认生成昵称首字图片，可在头像库选插画或上传自己的图片；个人主页、评论、排行榜、作业提交和账号菜单同步显示

**教师端**

- 上传单个 HTML 课件 / 小游戏（拖拽文件或粘贴代码），支持实时预览
- 上传**多文件课件包**：把 HTML + CSS + JS + 图片打成一个 zip，自动解压成站点，本地即可看到文件树与入口
- 设置学科、标签、封面配色、可见范围（全校 / 指定班级）
- 布置任务并关联资源，查看提交进度，在线打分写评语
- 发布班级公告

**管理员**

- 数据概览：用户数、资源数、提交量、近 14 天学习行为曲线
- 用户管理：新建、改角色、重置密码、停用、删除
- 系统设置：平台名称、是否开放注册、教师邀请码
- 第三方登录：GitHub OAuth 开关，默认关闭；Client ID / Secret 可直接在管理后台填写，也可继续使用 Worker Secret。配置完成后登录页和用户设置里的绑定入口才会生效，说明见 [`docs/OAUTH.md`](docs/OAUTH.md)
- 访客浏览：决定未登录的人能看哪些页面（首页 / 资源库 / 排行榜 / 公告），默认关闭。未登录时沿用同一套站点界面，只显示已开放页面；访问任务中心、发布、后台、个人中心会提示登录。访客只能读公开内容

### 多文件课件包

很多互动课件不止一个文件：`index.html` 之外还有 `style.css`、`app.js`、数据 JSON、贴图。云课堂支持直接上传 zip：

1. 发布页把资源类型切到**课件包**，拖入 zip，前端先用同一套解析器在浏览器里解出文件树（不联网、不上传就能看到结构），标出入口文件；
2. Worker 再在服务端解压，每个文件 gzip 后单独存一行，HTML / CSS / JS / JSON / 图片各自带正确 MIME；
3. 播放页用 `/pkg/:id/` 挂一个沙箱 iframe，**相对路径天然可用**，`fetch("assets/planets.json")` 这种同包内请求也能跑通；
4. 资源详情右侧列出「包含文件」，入口高亮，点任意一行可在新窗口单独打开该文件。

限制（都写在上传接口里，超了会给出明确报错）：

| 项 | 上限 | 原因 |
| --- | --- | --- |
| zip 文件体积 | 24 MB | Workers 请求体上限 |
| 解压后总大小 | 20 MB | 控制 D1 占用 |
| 单文件解压后 | 4 MB | — |
| 单文件压缩后 | 1.9 MB | D1 单行约 2 MB |
| 文件数量 | 120 个 | 一次上传的行数预算 |

沙箱策略与单文件课件一致：`sandbox allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock allow-downloads`，**不含 `allow-same-origin`**，课件拿不到主站 Cookie 与 localStorage；包内非 HTML 资源带 `Access-Control-Allow-Origin: *`，让沙箱（不透明 origin）里的 ES Module 与 fetch 能正常加载。

播放资源前，前端会先把单文件或包内全部文件写入浏览器 Cache Storage，显示逐文件进度；全部完成后把入口 HTML、CSS、脚本、数据与图片拼成一份本地文档，再交给沙箱 iframe 播放。缓存失败、浏览器不支持或用户点「直接在线播放」时自动回退网络。外链、动态 `import()` 等无法内联的资源仍按原地址加载。

本地文档分两批拼：第一批只有页面本身（HTML/CSS/JS/图片），入口页几 KB、子页约 2.5 MB，缓存一完成就能出画面；视频、音频这类大文件不参与首屏，等页面已经播起来后由后台读成 data URL，用 `postMessage({ccMedia})` 补进同一个 iframe，原地替换 `<video>`/`<audio>` 的 `src` 并保留播放进度，不重载页面。全屏层用的是同一份本地文档，所以全屏同样先出页面、随后媒体也变本地。

站点图片也走同一套本地缓存：Service Worker 安装时预缓存头像库 8 款插画、每日一图 4 张、站点图标；运行时按 `request.destination === "image"` 缓存其余同源图片，后续打开优先从 `cc-img-v1` 返回。上传头像本身是资料里的 data URI，不额外产生图片请求。

`seed/demo/pkg-solar/` 是一个可直接参考的示例包（太阳系轨道模拟，canvas + JSON 数据 + 变速控制），`npm run build:demo` 会把它一起打进演示数据。

## 界面预览

| 资源库 | 资源播放 |
| --- | --- |
| ![资源库](docs/screenshots/03-library.png) | ![播放](docs/screenshots/04-resource.png) |

| 多文件课件包播放 | 上传课件包（教师） |
| --- | --- |
| ![课件包](docs/screenshots/10-package.png) | ![上传课件包](docs/screenshots/11-publish-package.png) |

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
        ├── /pkg/:id/*     课件包文件 → Worker 按路径取文件，入口 HTML 加沙箱
        └── /api/*         JSON API  → Worker 路由 → D1 (SQLite)
```

- **后端**：Cloudflare Workers（ES Module 格式），零依赖，手写路由 + PBKDF2 密码哈希 + 会话 Cookie
- **数据库**：D1，首次请求自动建表（`CREATE TABLE IF NOT EXISTS`），无需手动迁移
- **前端**：原生 JavaScript + ES Module，**没有打包步骤**，改完代码刷新即可
- **设计**：Material 3 / Google 风格，CSS 变量驱动，内置浅色与深色主题、响应式（桌面侧边栏 + 移动端底部导航）
- **课件包**：服务端手写 ZIP 解析（EOCD / 中央目录 / deflate-raw），逐文件 gzip 存 D1，`/pkg/:id/*` 按相对路径服务
- **测试**：`node:test` 单元测试（密码哈希、建表 SQL、ZIP 解析）+ `scripts/smoke.mjs` 线上冒烟测试 + GitHub Actions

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

![初始化向导](docs/screenshots/00-setup.png)

首次打开站点会出现「初始化向导」，填写学校名称和管理员账号即可。

**默认不生成任何演示数据**：初始化完成后是一间干净的云课堂，资源库、任务、公告、排行榜都是空的，首页会显示「三步把课堂开起来」的引导（发布第一个课件 → 添加老师与学生 → 发一条公告）。

![初始化之后](docs/screenshots/12-first-run.png)

如果想先看看效果，再勾选「顺便生成演示数据」，会得到：

| 角色 | 账号 | 密码 |
| --- | --- | --- |
| 教师 | `wang` | `Teacher@123` |
| 学生 | `xiaoming` | `Student@123` |
| 管理员 | 初始化时自己设置 | — |

> 在线站点目前是**未初始化**状态，打开就是上面的向导页；完成初始化后这页会自动切到登录界面。

演示数据（可选）包含 6 个单文件互动课件（函数图像实验室、光合作用模拟实验室、单词配对消消乐、元素周期表、打字速度挑战、抛体运动模拟器），外加 1 个**多文件课件包**「太阳系轨道模拟」（HTML + CSS + JS + JSON 四个文件）。

> ⚠️ 上线后请第一时间在「个人中心 → 修改密码」修改管理员密码，并在「管理后台 → 系统设置」里设置教师邀请码。

## 本地开发

```bash
npm install
npm run dev      # http://localhost:8787，使用本地 D1（.wrangler/state）
npm test         # 单元测试
node scripts/smoke.mjs http://localhost:8787   # 冒烟测试
```

新增示例资源：把 HTML 放到 `seed/demo/`，在 `scripts/build-demo.mjs` 的 `META` 里补一条元信息；多文件课件包则把整个目录命名为 `seed/demo/pkg-xxx/`（含 `index.html`），在 `PKG_META` 里补元信息，然后：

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
| `resources` | 教学资源，HTML 正文 gzip 后存 BLOB；课件包正文为空，文件在下一张表 |
| `resource_files` | 课件包内的每个文件（路径、MIME、大小、gzip 后的 BLOB） |
| `likes` / `comments` | 点赞与讨论 |
| `assignments` / `submissions` | 任务与提交、批改 |
| `announcements` | 公告 |
| `activities` | 学习行为（浏览、学习时长、提交、打卡），驱动排行榜与热力图 |
| `checkins` | 每日打卡记录（用户 / 日期唯一），驱动连续天数与打卡配额 |
| `settings` | 平台配置 |

## 主要接口

```
GET    /api/setup/status          初始化状态
POST   /api/setup                 首次初始化
POST   /api/auth/login|register   登录 / 注册
GET    /api/resources             资源列表（q / kind / category / sort / mine）
POST   /api/resources             发布资源（教师，multipart：html 或 zip）
GET    /files/:id                 沙箱播放 HTML
GET    /pkg/:id/*                 课件包文件（入口 HTML 带沙箱，其余带 CORS）
POST   /api/resources/:id/progress 上报学习时长
GET    /api/assignments           任务列表
POST   /api/assignments/:id/submit 提交作业
POST   /api/submissions/:id/grade  批改（教师）
GET    /api/leaderboard           学习排行榜
GET    /api/checkin               今日打卡状态（连续 / 累计 / 积分）
POST   /api/checkin               打卡（幂等，重复请求返回已打卡）
GET    /api/admin/users           用户管理（管理员）

# 访客浏览（管理员开放后可用，只读）
GET    /api/guest/session         访客开关与已开放页面
GET    /api/guest/overview        公开统计、推荐资源、全校公告
GET    /api/guest/resources       公开资源列表
GET    /api/guest/leaderboard     匿名排行榜
GET    /api/guest/announcements   全校公告

# 自动化（Bearer 令牌，详见 docs/API.md）
POST   /api/v1/resources          上传 HTML / zip 课件包
GET    /api/v1/resources          资源列表
GET    /api/v1/resources/:id      资源详情
PATCH  /api/v1/resources/:id      修改资源
DELETE /api/v1/resources/:id      删除资源
```

自动化令牌在 **个人中心 → 设置 → 开发者 API** 生成，所有登录用户都可用，权限跟随本人账号。生成后页面会同时给出一段可复制的 MCP 配置提示词，可以直接交给支持 MCP 的 AI 客户端；给 AI 的完整接法见 [`docs/MCP-SETUP.md`](docs/MCP-SETUP.md)。完整的 curl 示例、字段和体积限制见 [`docs/API.md`](docs/API.md)。

## 安全设计

- 密码使用 **PBKDF2-SHA256 / 10 万次迭代 + 随机盐**，数据库里看不到明文
- 会话 Cookie 为 `HttpOnly` + `SameSite=Lax`，HTTPS 下自动加 `Secure`；服务端只保存哈希，可随时批量失效
- 全站强制 HTTPS：非本地 HTTP 请求返回 308 跳转到 HTTPS，并在所有响应上发送 `Strict-Transport-Security`（一年，含子域）
- 上传的 HTML 通过 **CSP `sandbox`** 与独立 iframe 双重隔离：拿不到站点 Cookie、调不到同源接口
- 登录失败 8 次锁定 10 分钟；所有写接口都做角色校验与资源归属校验
- 因为沙箱隔离，课件里**无法使用 `localStorage`**（这是有意的取舍），需要保存进度请引导学生用账号体系
- 访客页面只调用 `/api/guest/*`：仅公开资源、全校公告和匿名排行榜，不返回班级、真实姓名、用户 ID 或任何个人学习数据；关闭开关后接口立即返回 403
- 未登录访问与登录后共用同一套前端路由，但服务端仍按页面白名单校验；未开放的页面和接口不会因为前端隐藏入口而放行

## 常见问题

**课件超过 4MB 怎么办？**
单文件上限 4MB（压缩后需 < 2MB，这是 D1 单行限制）。建议把图片转成 base64 前先压缩，或改用外链资源类型。

**课件有多个文件怎么办？**
打成 zip 用「课件包」类型上传即可，入口自动识别 `index.html`，限制见上面的「多文件课件包」表格。

**课件包里能用 localStorage / Cookie 吗？**
不能。课件包和单文件课件一样跑在不透明 origin 的沙箱里，`localStorage` 直接抛错，`fetch` 只能用相对路径取包内文件（已带 CORS）。学习时长与积分由主站按停留时间统计，课件内部不需要自己存档；如果要做答题计分，建议走「任务 + 提交」流程。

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
