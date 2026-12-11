# 自动化 API

给脚本、CI 或 AI 用的稳定接口。所有 `/api/v1/*` 请求只认 **Bearer 令牌**，不读取网页登录 Cookie。

## 1. 生成令牌

个人中心 → **设置** → **开发者 API** → **生成令牌**。所有登录用户都可以为自己签发，管理员也不例外。

- 令牌形如 `cc_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`，**只显示一次**，请立即存进密码管理器或 `.env`。
- 令牌权限跟随创建它的账号：管理员令牌可以上传、修改、删除所有资源；教师令牌只能操作自己的资源；学生令牌只能读取资源列表与详情。
- 每人最多同时保留 5 枚有效令牌，超出需先撤销。可查看最近使用时间并随时撤销，撤销后立即失效。
- 令牌只能用于 `/api/v1/*`，**不能**登录网页、修改资料或密码、进入管理后台；也不能查看或撤销别人的令牌。

设置环境变量：

```bash
export CC_URL="https://class.bj12z.dpdns.org"
export CC_TOKEN="cc_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
```

## 2. 验证令牌

```bash
curl -s "$CC_URL/api/v1/me" \
  -H "Authorization: Bearer $CC_TOKEN"
```

```json
{ "ok": true, "user": { "id": "u_...", "username": "admin", "role": "admin" } }
```

## 3. 上传课件

### 3.1 上传 zip 课件包（推荐）

zip 根目录必须有 `index.html`，或只有一个 HTML 文件。包内相对路径、`fetch()`、ES Module 都能正常工作。

```bash
curl -s "$CC_URL/api/v1/resources" \
  -H "Authorization: Bearer $CC_TOKEN" \
  -F "file=@中国农业分布与发展.zip;type=application/zip" \
  -F "title=中国农业的分布与发展" \
  -F "summary=初中地理：从一顿午饭走到地图上的东西差异" \
  -F "category=geography" \
  -F "tags=农业,地理,课件包" \
  -F "cover=green" \
  -F "visibility=public"
```

返回：

```json
{ "ok": true, "id": "r_xxxxxxxxxxxx", "kind": "pkg", "files": 8 }
```

上传后打开 `https://你的站点/#/r/<id>` 即可预览。

### 3.1.1 声明引用其他资源包（跨包嵌入）

如果这个课件包要用到别的资源包里的图片、页面或文件，上传时用 `nested` 声明（逗号分隔的资源 ID，最多 12 个，只支持一层）：

```bash
curl -s "$CC_URL/api/v1/resources" \
  -H "Authorization: Bearer $CC_TOKEN" \
  -F "file=@课堂合集.zip;type=application/zip" \
  -F "title=课堂合集" \
  -F "kind=pkg" \
  -F "nested=r_pic0001,r_page0002"
```

声明之后，课件 HTML 里写 `/embed/<资源包 id>/<文件名>` 就能引用：

```html
<img src="/embed/r_pic0001/农田分布.svg">
<iframe src="/embed/r_page0002/交互演示.html"></iframe>
<a href="/embed/r_pic0001/资料.txt">下载资料</a>
```

放行条件三个同时满足：已登录且对该包可见、外层包在上传时声明过、请求来自云课堂页面。把地址复制到浏览器地址栏或别的网站会返回 403。整包本地缓存时，被引用包的文件会一起存下来。

### 3.2 上传单个 HTML

```bash
curl -s "$CC_URL/api/v1/resources" \
  -H "Authorization: Bearer $CC_TOKEN" \
  -F "file=@index.html;type=text/html" \
  -F "title=函数图像实验室" \
  -F "category=math" \
  -F "cover=blue"
```

也可以直接发 JSON，把 HTML 放在 `html` 字段：

```bash
curl -s "$CC_URL/api/v1/resources" \
  -H "Authorization: Bearer $CC_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"函数图像实验室","category":"math","html":"<!doctype html><html>...</html>"}'
```

### 3.3 字段

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `file` | 二选一 | `.zip` 或 `.html` 文件；zip 自动识别为课件包 |
| `html` | 二选一 | JSON 方式提交的 HTML 字符串 |
| `title` | 是 | 2–60 字 |
| `summary` | 否 | 200 字以内 |
| `category` | 否 | `chinese` / `math` / `english` / `physics` / `chemistry` / `biology` / `history` / `geography` / `politics` / `it` / `art` / `pe` / `other` |
| `tags` | 否 | 逗号分隔，120 字以内 |
| `cover` | 否 | `blue` / `indigo` / `violet` / `green` / `cyan` / `amber` / `rose` / `slate` |
| `visibility` | 否 | `public`（默认）或 `class` |
| `className` | 否 | `visibility=class` 时必填 |

体积限制与网页上传一致：zip ≤ 24 MB；解压后 ≤ 20 MB；单文件 ≤ 4 MB；单文件 gzip 后 ≤ 1.9 MB；最多 120 个文件。超限时会返回中文错误信息。

> 视频、大图等已压缩资源不要再重复打包压缩；如果单个文件压缩后仍超过 1.9 MB，请先转码或拆分。

## 4. 查询与维护

```bash
# 资源列表（支持 q / kind / category / sort / page / size）
curl -s "$CC_URL/api/v1/resources?q=农业&category=geography&size=10" \
  -H "Authorization: Bearer $CC_TOKEN"

# 资源详情（含 files 与 entry）
curl -s "$CC_URL/api/v1/resources/r_xxxxxxxxxxxx" \
  -H "Authorization: Bearer $CC_TOKEN"

# 修改标题 / 简介 / 标签 / 可见性
curl -s -X PATCH "$CC_URL/api/v1/resources/r_xxxxxxxxxxxx" \
  -H "Authorization: Bearer $CC_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"新标题","summary":"新简介","tags":"农业,复习"}'

# 删除
curl -s -X DELETE "$CC_URL/api/v1/resources/r_xxxxxxxxxxxx" \
  -H "Authorization: Bearer $CC_TOKEN"
```

## 5. 接入 AI 的推荐方式

官方 MCP 连接器：[KJLLin/cloudclass-mcp](https://github.com/KJLLin/cloudclass-mcp)。在自己的「设置 → 开发者 API」里生成令牌后，页面会给出一段包含站点地址、令牌和 [AI 配置方法](MCP-SETUP.md) 链接的提示词，点「复制提示词」即可交给支持 MCP 的 AI 客户端完成配置。

把下面三件事交给模型或工作流：

1. 产出 `index.html` 与静态资源，放进一个文件夹；
2. 用 `zip -r course.zip .` 打包，确保 `index.html` 在根目录；
3. 调用 `POST /api/v1/resources`，把返回的 `id` 写进课程表或公告。

如果模型平台支持自定义工具，可直接声明一个 `upload_course` 工具，参数为 `zip_path`、`title`、`category`、`tags`，由执行端读取文件并转发到上面的接口。令牌只放在执行端的环境变量里，不要写进模型提示词或前端代码。

## 6. 安全约定

- 令牌等价于账号密码，**不要**提交到 Git、截图或前端 bundle。
- 每个用途单独生成一枚令牌，泄漏时只撤销那一枚。
- `POST /api/v1/resources` 会做教师/管理员角色校验；学生令牌无法上传。
- 令牌管理接口（`/api/me/api-tokens`）只接受网页会话，Bearer 令牌访问会返回 401；撤销只对本人令牌生效，别人的令牌一律返回 404。
- 网页端登录仍使用 `cc_session` Cookie；`/api/v1/*` 不接受 Cookie，避免 CSRF。
