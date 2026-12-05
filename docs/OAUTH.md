# GitHub 第三方登录配置

云课堂的第三方登录默认关闭。管理员在后台打开开关之前，需要先给 Worker 配好 GitHub OAuth 应用。只打开开关而没有配置时，后台会拒绝保存，登录页也不会出现入口。

## 1. 创建 GitHub OAuth App

打开 GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**，填写：

| 字段 | 值 |
| --- | --- |
| Application name | 云课堂（或学校自己的名字） |
| Homepage URL | `https://class.bj12z.dpdns.org` |
| Authorization callback URL | `https://class.bj12z.dpdns.org/api/auth/oauth/github/callback` |

创建后记下 **Client ID**，再点 **Generate a new client secret** 生成 **Client secret**。Secret 只显示一次。

如果是自定义域名，把上面的域名换成实际访问地址；本地调试则用 `http://127.0.0.1:8787` 再建一个 OAuth App。

## 2. 填写 Client ID 与 Secret

有两种方式，可以只用一种，也可以混用。同一项配置里，后台保存的值优先，环境变量作为回退。

**方式 A：管理员后台填写（推荐给学校管理员）**

进入 **管理后台 → 第三方登录**，把 Client ID 与 Client Secret 填进对应输入框，保存后立即生效，不需要重新部署。

- Client ID 会回显，Secret 不会回显，也不会被任何设置接口返回。
- Secret 留空保存表示“保持原值”；要替换就输入新的 Secret。
- 后台值保存在 Cloudflare D1 的 `settings` 表中，只允许管理员写入。发现泄露时，先在 GitHub 重新生成 Secret，再回后台替换。
- 如果要彻底停用，先关闭开关，再清除已保存的 Secret。

**方式 B：写入 Worker 环境变量**

在仓库目录执行（不要把 Secret 写进 `wrangler.toml` 或提交到 Git）：

```bash
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
```

本地 `wrangler dev` 调试时，在仓库根目录新建 `.dev.vars`（该文件已被 `.gitignore` 忽略）：

```dotenv
GITHUB_CLIENT_ID=你的_client_id
GITHUB_CLIENT_SECRET=你的_client_secret
# wrangler dev 会按 wrangler.toml 的自定义域名生成 URL，本地调试用它把回调拉回本机
OAUTH_BASE_URL=http://127.0.0.1:8787
```

改完环境变量需要重新部署：

```bash
CLOUDFLARE_API_TOKEN=$(cat ~/.config/cloudclass/cloudflare-token) \
CLOUDFLARE_ACCOUNT_ID=e691c09ecfbb49a42f057e83a2f999cc \
npx wrangler deploy
```

## 3. 在后台打开开关

进入 **管理后台 → 第三方登录**。页面会显示 OAuth 应用是否已配置：

- 配置齐全：可以打开开关并保存，登录页立即出现“使用 GitHub 登录”。
- 未配置：开关保存会被拒绝，提示先填写 Client ID 与 Client Secret。

关闭开关后：

- 登录页不再显示 GitHub 入口；
- 新用户无法用 GitHub 登录或绑定；
- 已绑定的用户仍可用账号密码登录，绑定记录保留，重新开启后继续有效。

## 4. 用户怎么绑定

1. 用账号密码登录云课堂。
2. 打开 **设置 → 账号 → GitHub 账号**，点“绑定 GitHub”。
3. 跳转 GitHub 授权页，确认后回到设置页，提示“GitHub 账号已绑定”。
4. 下次在登录页点“使用 GitHub 登录”，会直接进入对应云课堂账号。

解绑在同一位置点“解除绑定”。解绑只删除第三方绑定，不影响账号密码和其他学习数据。

## 5. 数据与安全

- 只申请 `read:user` 权限，读取 GitHub 数字 ID、登录名和昵称，不读取邮箱、仓库或组织数据。
- `oauth_accounts` 表保存 `provider + provider_id → user_id` 的映射；GitHub 登录名可以改，数字 ID 不变，所以以 ID 为准。
- 后台填写的 Client Secret 只存服务端，管理接口只返回“是否已设置”，不会返回明文。数据库备份或 D1 查询权限仍应只授予可信人员。
- 授权请求带一次性 `state`，存在 HttpOnly、SameSite=Lax、10 分钟有效的 Cookie 中，回调时校验，防止登录 CSRF。
- 一个云课堂账号在同一 provider 下只能绑定一个第三方账号；一个 GitHub 账号也只能绑定一个云课堂账号。
- 账号被停用后，GitHub 登录会被拒绝；仍可用管理员恢复账号。
- 第三方登录不会自动创建新账号。没有绑定记录的 GitHub 账号会回到登录页，提示先绑定。

## 6. 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/auth/oauth/github/start` | 发起登录授权；`?mode=bind` 为绑定 |
| GET | `/api/auth/oauth/github/callback` | GitHub 回调，仅由 GitHub 跳转 |
| GET | `/api/me/oauth` | 当前账号的第三方绑定状态 |
| DELETE | `/api/me/oauth/github` | 解除 GitHub 绑定 |

`/api/setup/status` 会返回公开状态，前端据此决定是否显示登录入口：

```json
{
  "oauth": {
    "github": { "enabled": true, "configured": true }
  }
}
```
