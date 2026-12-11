# 云课堂 MCP 配置方法（给 AI 客户端）

这份文档用于让支持 MCP 的 AI 客户端（Claude Desktop、Cursor、Cherry Studio 等）把云课堂接入为本地 stdio MCP Server。用户会在提示词里给出**站点地址**和**自动化令牌**，按本文完成安装、配置与验证。

> 连接器项目：[KJLLin/cloudclass-mcp](https://github.com/KJLLin/cloudclass-mcp)
> 以该项目 README 为最新事实来源；本文给出稳定的配置路径与验收标准。

## 1. 开始前先确认

- 本机 Node.js 版本 ≥ 20。
- 用户提供的是云课堂「设置 → 开发者 API」生成的 `cc_` 开头令牌，不是网页登录 Cookie。
- 令牌所属账号必须是教师或管理员，学生令牌不能上传资源。
- 不要把令牌写进 Git、代码注释、截图或公开聊天；它只应出现在最终的 MCP `env` 配置里。

如果缺少 Node.js，先告诉用户需要安装哪个版本，不要跳过验证直接改配置。

## 2. 获取并构建连接器

```bash
git clone https://github.com/KJLLin/cloudclass-mcp.git
cd cloudclass-mcp
npm install
npm run build
```

构建产物入口是仓库内的 `dist/index.js`，配置 MCP 时必须使用它的**绝对路径**。

如果用户已经安装过，可先检查目录与构建产物是否存在，避免重复克隆。

## 3. 先做一次令牌自检

把占位值换成用户提供的站点和令牌后运行：

```bash
CLOUDCLASS_URL="<站点地址>" \
CLOUDCLASS_TOKEN="<自动化令牌>" \
node dist/index.js --check
```

验收标准：

- 命令退出码为 0；
- 输出当前账号与角色；
- 角色为 `teacher` 或 `admin`；
- 输出里不包含完整令牌。

若返回 401，优先检查令牌是否被撤销、是否复制时带了空格；不要改用网页 Cookie 绕过。

## 4. 写入 MCP 客户端配置

在用户使用的 MCP 客户端配置里加入名为 `cloudclass` 的 stdio server：

```json
{
  "mcpServers": {
    "cloudclass": {
      "command": "node",
      "args": ["/absolute/path/to/cloudclass-mcp/dist/index.js"],
      "env": {
        "CLOUDCLASS_URL": "<站点地址>",
        "CLOUDCLASS_TOKEN": "<自动化令牌>"
      }
    }
  }
}
```

可选加固：用 `CLOUDCLASS_MCP_ROOTS` 限定允许读取的本地目录，多个目录用英文逗号分隔：

```json
"CLOUDCLASS_MCP_ROOTS": "/Users/me/课件,/Users/me/课堂素材"
```

常见位置：

- **Claude Desktop（macOS）**：`~/Library/Application Support/Claude/claude_desktop_config.json`
- **Claude Desktop（Windows）**：`%APPDATA%\Claude\claude_desktop_config.json`
- **Cursor / Cherry Studio / 其他客户端**：使用客户端自身的 MCP 设置入口；不要猜测不存在的路径，找不到就向用户确认。

写入前先备份原配置文件；只新增或合并 `cloudclass` 这一项，不要覆盖用户已有的其他 MCP Server。

## 5. 重连并验收

保存配置后重启或重连 MCP 客户端，然后：

1. 调用 `cloudclass_whoami`，确认返回账号与角色；
2. 再让用户明确指定要做的操作，例如列出资源或上传课件；
3. 不要在没有用户明确指令时上传、修改或删除资源。

`cloudclass_delete_resource` 是破坏性操作，必须得到用户明确同意后才能传 `confirm: true`。

## 6. 无法直接操作本机时

如果当前环境不能执行命令或不能写入客户端配置文件：

- 不要假装已经配置成功；
- 按本文给用户完整的 `mcpServers` JSON、需要执行的命令和应放入的配置文件位置；
- 明确说明哪一步需要用户手动完成；
- 仍需保留令牌保密要求：只在最终配置的 `env` 中出现，不在解释、日志或截图里复述。

## 7. 常见问题

| 现象 | 处理 |
| --- | --- |
| `缺少 CLOUDCLASS_TOKEN` | 检查 `env` 变量名与值，令牌不是网页 Cookie |
| `401 / unauthorized` | 令牌被撤销、账号停用或复制带空格；重新生成一枚 |
| `413` 或压缩后仍过大 | 单文件 gzip 上限 1.9MB，压缩图片或拆分课件包 |
| `路径不在 CLOUDCLASS_MCP_ROOTS 允许范围内` | 把课件目录加入 `CLOUDCLASS_MCP_ROOTS` |
| 客户端显示 server disconnected | 先手动执行第 3 节的 `--check`，再看 stderr |

## 6. 让 AI 声明跨资源包引用

连接器 1.1 起，`cloudclass_upload_resource` 与 `cloudclass_create_html_resource` 支持 `nested` 参数（资源 ID 数组，最多 12 个、只支持一层）。声明后课件里写 `/embed/<资源包 id>/<文件名>` 即可嵌入那个包的图片、页面和文件。

给 AI 的指令可以写成：

> 把 `~/课件/课堂合集` 发布成课件包，标题「课堂合集」，声明引用 `r_pic0001` 和 `r_page0002` 两个资源包。

如果 AI 不知道资源 ID，先让它用 `cloudclass_list_resources`（`kind: "pkg"`）列一遍；`cloudclass_get_resource` 的返回里也会带 `nested`、`nestedIn`，能看出谁引用了谁。
