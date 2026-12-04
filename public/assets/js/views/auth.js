import { auth } from "../api.js";
import { icon, toast, activateRipples } from "../ui.js";

export function renderAuth(app, { settings, onLogin, onGuest }) {
  app.className = "";
  let mode = "login";

  app.innerHTML = `
  <div class="auth-wrap">
    <div class="auth-side">
      <div>
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:38px;position:relative">
          <div style="width:44px;height:44px;border-radius:14px;background:rgba(255,255,255,.18);display:grid;place-items:center">
            ${icon("book", 24)}
          </div>
          <div style="font-size:18px;font-weight:600">${settings.appName || "云课堂"}</div>
        </div>
        <h1>让每一节课，<br />都能被反复打开</h1>
        <p>老师把互动课件、小游戏发布到云课堂，学生随时随地在浏览器里打开，学习时长、任务提交与成绩全部自动记录。</p>
        <div class="auth-feats">
          <div class="auth-feat"><span class="ico">${icon("stack", 18)}</span><div>开箱即用的互动课件与游戏化练习</div></div>
          <div class="auth-feat"><span class="ico">${icon("chart", 18)}</span><div>学习时长、积分排行、徽章成就体系</div></div>
          <div class="auth-feat"><span class="ico">${icon("shield", 18)}</span><div>基于 Cloudflare 边缘网络，全球访问加速</div></div>
        </div>
      </div>
      <div style="position:relative;font-size:12px;opacity:.75">无需服务器，全年 0 成本运行</div>
    </div>

    <div class="auth-main">
      <div class="auth-card">
        <h2 id="auth-title">欢迎回来</h2>
        <p class="sub" id="auth-sub">登录你的云课堂账号，继续上次的学习</p>
        <div class="auth-tabs">
          <button data-mode="login" class="active">登录</button>
          <button data-mode="register">注册</button>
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
          <button class="btn lg block" type="submit" id="auth-submit" style="margin-top:8px">登录</button>
        </form>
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

  function setMode(next) {
    mode = next;
    app.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    app.querySelectorAll("[data-only=register]").forEach((el) => (el.style.display = mode === "register" ? "" : "none"));
    title.textContent = mode === "login" ? "欢迎回来" : "加入云课堂";
    sub.textContent = mode === "login" ? "登录你的云课堂账号，继续上次的学习" : "几秒钟即可创建学生账号";
    submit.textContent = mode === "login" ? "登录" : "注册并进入";
    note.textContent = mode === "login" ? "还没有账号？点击上方「注册」即可加入" : "已注册？切回「登录」";
    form.querySelector("[name=password]").autocomplete = mode === "login" ? "current-password" : "new-password";
  }

  app.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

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

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    submit.disabled = true;
    const original = submit.textContent;
    submit.textContent = "处理中…";
    try {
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
      onLogin(res.user, res.prefs);
    } catch (err) {
      toast(err.message, "error");
      submit.disabled = false;
      submit.textContent = original;
    }
  });

  app.querySelector("#auth-peek")?.addEventListener("click", () => onGuest && onGuest());
  activateRipples(app);
}
