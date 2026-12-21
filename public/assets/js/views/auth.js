import { auth } from "../api.js";
import { icon, toast, activateRipples } from "../ui.js";
import { mountTabs, mountButton, mountActionButton } from "../glass.js";

const BRAND_TINT = "bg-[#1967d2] text-white dark:bg-[#2b7de9]";

const GH_ICON = `<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="currentColor" d="M12 2C6.48 2 2 6.58 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49 0-.24-.01-.87-.01-1.71-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.62.07-.62 1 .07 1.53 1.06 1.53 1.06.89 1.56 2.34 1.11 2.91.85.09-.66.35-1.11.63-1.37-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.7 0 0 .84-.28 2.75 1.05a9.37 9.37 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.4.2 2.44.1 2.7.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.8-4.57 5.06.36.32.68.94.68 1.9 0 1.37-.01 2.47-.01 2.81 0 .27.18.59.69.49C19.13 20.62 22 16.78 22 12.25 22 6.58 17.52 2 12 2z"/></svg>`;

export const OAUTH_ERRORS = {
  unbound: "这个 GitHub 账号还没有绑定本站账号。请先用账号密码登录，再到「设置 → 账号」绑定。",
  conflict: "这个 GitHub 账号已经绑定本站其他账号，请先解绑或换一个 GitHub 账号。",
  state: "登录请求已过期，请重新发起一次。",
  denied: "你取消了 GitHub 授权，账号密码登录仍然可用。",
  disabled: "站点暂未开放第三方登录。",
  config: "站点的 GitHub 登录尚未配置完成，请联系管理员。",
  session: "登录状态已过期，请重新登录后再绑定。",
  failed: "GitHub 登录暂时不可用，请稍后再试。",
  inactive: "这个账号已被停用，请联系管理员。",
};

export function renderAuth(app, { settings, onLogin, onGuest }) {
  app.className = "";
  let mode = "login";
  const oauthGithub = settings.oauth?.github || {};
  const oauthReady = Boolean(oauthGithub.enabled && oauthGithub.configured);
  const oauthError = new URLSearchParams(location.search).get("oauth");
  const oauthMessage = OAUTH_ERRORS[oauthError] || "";
  if (oauthError) history.replaceState(null, "", location.pathname + location.hash);

  app.innerHTML = `
  <div class="auth-wrap">
    <div class="auth-side">
      <div>
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:38px;position:relative">
          <div style="width:44px;height:44px;border-radius:14px;background:rgba(255,255,255,.18);display:grid;place-items:center">
            <img src="/favicon.svg?v=2" alt="" width="44" height="44" style="display:block;border-radius:12px" />
          </div>
          <div style="font-size:18px;font-weight:600">${settings.appName || "云课堂"}</div>
        </div>
        <h1>让每一节课，<br />都能被反复打开</h1>
        <p>老师把互动课件、小游戏发布到云课堂，学生随时随地在浏览器里打开，学习时长、任务提交与成绩全部自动记录。</p>
        <div class="auth-feats">
          <div class="auth-feat"><span class="ico">${icon("stack", 18)}</span><div>开箱即用的互动课件与游戏化练习</div></div>
          <div class="auth-feat"><span class="ico">${icon("chart", 18)}</span><div>学习时长、积分排行、徽章成就体系</div></div>
          <div class="auth-feat"><span class="ico">${icon("shield", 18)}</span><div>浏览器直接上课，换台设备也能接着上次</div></div>
        </div>
      </div>
      <div class="auth-foot">无需安装客户端，打开浏览器就能上课</div>
    </div>

    <div class="auth-main">
      <div class="auth-card">
        <h2 id="auth-title">欢迎回来</h2>
        <p class="sub" id="auth-sub">登录你的云课堂账号，继续上次的学习</p>
        ${oauthMessage ? `<div class="auth-alert" role="alert">${icon("info", 16)}<span>${oauthMessage}</span></div>` : ""}
        <div class="glass-tabs-host auth-tabs-host" data-auth-tabs>
          <div class="auth-tabs">
            <button data-mode="login" class="active">登录</button>
            <button data-mode="register">注册</button>
          </div>
        </div>
        <form id="auth-form">
          <div class="field">
            <label>账号</label>
            <input class="input" name="username" placeholder="输入账号" autocomplete="username" required />
          </div>
          <div class="field" data-only="register" style="display:none">
            <label>昵称</label>
            <input class="input" name="displayName" placeholder="同学们看到的名字" maxlength="20" />
          </div>
          <div class="field" data-only="register" style="display:none">
            <label>班级</label>
            <input class="input" name="className" placeholder="例如 初二(3)班" maxlength="30" />
          </div>
          <div class="field">
            <label for="auth-pwd">密码</label>
            <div class="pwd-wrap">
              <input class="input" id="auth-pwd" name="password" type="password" placeholder="输入密码" autocomplete="current-password" required />
              <button type="button" class="pwd-toggle" id="pwd-toggle" aria-label="显示密码" aria-pressed="false">${icon("eye", 18)}</button>
            </div>
          </div>
          <div class="field" data-only="register" style="display:none">
            <label>教师邀请码（选填）</label>
            <input class="input" name="inviteCode" placeholder="有邀请码可注册为教师" />
          </div>
          <span class="glass-btn-host block auth-submit-host" data-auth-submit>
            <button class="btn lg block" type="submit" id="auth-submit" style="margin-top:8px">登录</button>
          </span>
        </form>
        ${
          oauthReady
            ? `<div class="auth-or"><span>或</span></div>
              <span class="glass-btn-host block" data-auth-oauth>
                <a class="btn outline block auth-oauth" href="/api/auth/oauth/github/start">${GH_ICON}<span>使用 GitHub 登录</span></a>
              </span>
              <p class="auth-oauth-hint">第一次用请先账号密码登录，在「设置 → 账号」里绑定</p>`
            : ""
        }
        ${onGuest ? `<button type="button" class="auth-peek" id="auth-peek">先随便看看，不登录 ${icon("chevron", 13)}</button>` : ""}
        <div class="auth-note" id="auth-note">还没有账号？点击上方「注册」即可加入</div>
      </div>
    </div>
  </div>`;

  const form = app.querySelector("#auth-form");
  const title = app.querySelector("#auth-title");
  const sub = app.querySelector("#auth-sub");
  const submit = app.querySelector("#auth-submit");
  const note = app.querySelector("#auth-note");

  let authTabs = null;
  let authAction = null;

  function setMode(next) {
    mode = next;
    app.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    app.querySelectorAll("[data-only=register]").forEach((el) => (el.style.display = mode === "register" ? "" : "none"));
    title.textContent = mode === "login" ? "欢迎回来" : "加入云课堂";
    sub.textContent = mode === "login" ? "登录你的云课堂账号，继续上次的学习" : "几秒钟即可创建学生账号";
    if (submit) submit.textContent = mode === "login" ? "登录" : "注册并进入";
    note.textContent = mode === "login" ? "还没有账号？点击上方「注册」即可加入" : "已注册？切回「登录」";
    form.querySelector("[name=password]").autocomplete = mode === "login" ? "current-password" : "new-password";
    authTabs?.setValue(mode);
    authAction?.update({
      label: mode === "login" ? "登录" : "注册并进入",
      successLabel: mode === "login" ? "欢迎回来" : "注册成功",
      pendingLabel: mode === "login" ? "正在登录" : "正在注册",
    });
  }

  app.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

  // 登录 / 注册分段 → 液态玻璃 GlassTabs
  const authTabsHost = app.querySelector("[data-auth-tabs]");
  if (authTabsHost) {
    authTabs = mountTabs(authTabsHost, {
      options: [
        { value: "login", label: "登录" },
        { value: "register", label: "注册" },
      ],
      value: mode,
      size: "lg",
      ariaLabel: "登录或注册",
      className: "auth-tabs-glass",
      onChange: (v) => {
        if (v !== mode) setMode(v);
      },
    });
  }

  const pwd = app.querySelector("#auth-pwd");
  const pwdBtn = app.querySelector("#pwd-toggle");
  pwdBtn?.addEventListener("click", () => {
    const show = pwd.type === "password";
    pwd.type = show ? "text" : "password";
    pwdBtn.setAttribute("aria-pressed", String(show));
    pwdBtn.setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
    pwdBtn.classList.toggle("off", !show);
    pwd.focus({ preventScroll: true });
  });

  // 真正的登录/注册请求（原生表单与玻璃动作按钮共用）
  async function runAuth() {
    if (!form.reportValidity()) {
      const err = new Error("请先填写完整信息");
      err.code = "invalid";
      throw err;
    }
    const data = Object.fromEntries(new FormData(form));
    const payload = { username: data.username, password: data.password };
    let res;
    if (mode === "login") {
      res = await auth.login(payload);
    } else {
      res = await auth.register({
        ...payload,
        displayName: data.displayName,
        className: data.className,
        inviteCode: data.inviteCode,
      });
    }
    toast(mode === "login" ? "登录成功" : "注册成功，欢迎加入！", "success");
    return res;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitHost = app.querySelector("[data-auth-submit]");
    // 玻璃按钮接管后：表单回车也直接提交（按钮动画由 GlassActionButton 自己负责）
    if (submitHost && submitHost.classList.contains("glass-on")) {
      if (authRunning) return;
      authRunning = true;
      try {
        const res = await runAuth();
        onLogin(res.user, res.prefs);
      } catch (err) {
        if (err.code !== "invalid") toast(err.message || "操作失败，请稍后再试", "error");
      } finally {
        authRunning = false;
      }
      return;
    }
    submit.disabled = true;
    const original = submit.textContent;
    submit.textContent = "处理中…";
    try {
      const res = await runAuth();
      onLogin(res.user, res.prefs);
    } catch (err) {
      toast(err.message, "error");
      submit.disabled = false;
      submit.textContent = original;
    }
  });

  // 提交 → 液态玻璃动作按钮：登录/注册成功后整页色带扫过（sweep），揭幕新页面
  let authRunning = false;
  let lastAuth = null;
  const submitHost = app.querySelector("[data-auth-submit]");
  if (submitHost) {
    authAction = mountActionButton(submitHost, {
      label: mode === "login" ? "登录" : "注册并进入",
      pendingLabel: mode === "login" ? "正在登录" : "正在注册",
      successLabel: mode === "login" ? "欢迎回来" : "注册成功",
      material: "tinted",
      size: "lg",
      className: BRAND_TINT + " w-full auth-submit-btn",
      sweep: {
        change: () => {
          if (!lastAuth) return undefined;
          const res = lastAuth;
          lastAuth = null;
          return onLogin(res.user, res.prefs);
        },
      },
      onAction: async () => {
        const res = await runAuth();
        lastAuth = res;
        return res;
      },
      onActionError: (err) => {
        if (err && err.code === "invalid") return;
        toast((err && err.message) || "操作失败，请稍后再试", "error");
      },
    });
  }

  // GitHub 登录
  const oauthHost = app.querySelector("[data-auth-oauth]");
  if (oauthHost) {
    mountButton(oauthHost, {
      label: "使用 GitHub 登录",
      icon: GH_ICON,
      iconPosition: "start",
      material: "clear",
      size: "lg",
      className: "w-full auth-oauth-btn",
      onClick: () => {
        location.href = "/api/auth/oauth/github/start";
      },
    });
  }

  app.querySelector("#auth-peek")?.addEventListener("click", () => onGuest && onGuest());
  activateRipples(app);
}
