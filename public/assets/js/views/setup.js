import { auth } from "../api.js";
import { icon, toast, activateRipples } from "../ui.js";

export function renderSetup(app, { onDone }) {
  app.className = "";
  app.innerHTML = `
  <div class="auth-wrap">
    <div class="auth-side">
      <div>
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:38px;position:relative">
          <div style="width:44px;height:44px;border-radius:14px;background:rgba(255,255,255,.18);display:grid;place-items:center">
            ${icon("book", 24)}
          </div>
          <div style="font-size:18px;font-weight:600">云课堂</div>
        </div>
        <h1>欢迎，<br />先把你的学校建起来</h1>
        <p>只需 30 秒完成初始化。所有数据都存放在你自己的 Cloudflare D1 数据库中，永久免费额度足够一所学校日常使用。</p>
        <div class="auth-feats">
          <div class="auth-feat"><span class="ico">${icon("upload", 18)}</span><div>老师一键上传 HTML 课件、多文件课件包，学生打开即用</div></div>
          <div class="auth-feat"><span class="ico">${icon("tasks", 18)}</span><div>发布任务、在线提交、批改打分，学习进度一目了然</div></div>
          <div class="auth-feat"><span class="ico">${icon("trophy", 18)}</span><div>学习时长、积分与徽章，让坚持变得更有成就感</div></div>
        </div>
      </div>
      <div style="position:relative;font-size:12px;opacity:.75">Deployed on Cloudflare Workers + D1，全球边缘加速</div>
    </div>

    <div class="auth-main">
      <div class="auth-card">
        <h2>初始化系统</h2>
        <p class="sub">创建学校信息与第一个管理员账号</p>
        <form id="setup-form">
          <div class="field">
            <label>学校 / 平台名称</label>
            <input class="input" name="appName" value="云课堂" placeholder="例如：XX学校云课堂" maxlength="40" required />
          </div>
          <div class="field">
            <label>管理员账号</label>
            <input class="input" name="username" placeholder="例如 admin" autocomplete="username" required />
            <div class="hint">3-20 位字母、数字或 _ . -</div>
          </div>
          <div class="field">
            <label>管理员昵称</label>
            <input class="input" name="displayName" placeholder="例如 张老师" maxlength="20" />
          </div>
          <div class="field">
            <label>密码</label>
            <input class="input" name="password" type="password" placeholder="至少 6 位" autocomplete="new-password" required />
          </div>
          <div class="field">
            <label>确认密码</label>
            <input class="input" name="password2" type="password" placeholder="再输入一次" required />
          </div>
          <label style="display:flex;gap:10px;align-items:flex-start;font-size:13px;color:var(--ink-2);margin:18px 0 6px;cursor:pointer">
            <input type="checkbox" name="demo" style="margin-top:3px;width:16px;height:16px;accent-color:var(--brand)" />
            <span>顺便生成演示数据<em style="font-style:normal;color:var(--ink-3)">（可选）</em><br />
            <span style="font-size:11.5px;color:var(--ink-3)">1 位老师、6 位学生、7 个示例资源、任务与公告<br />演示账号 wang / Teacher@123、xiaoming / Student@123；不勾选则从空系统开始</span></span>
          </label>
          <button class="btn lg block" type="submit" style="margin-top:18px">创建我的云课堂</button>
        </form>
        <div class="auth-note">初始化完成后可在「管理后台 → 系统设置」修改名称与注册策略</div>
      </div>
    </div>
  </div>`;

  const form = app.querySelector("#setup-form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    if (data.password !== data.password2) return toast("两次输入的密码不一致", "error");
    if (data.password.length < 6) return toast("密码至少 6 位", "error");

    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "正在创建…";
    try {
      await auth.setup({
        appName: data.appName,
        username: data.username,
        displayName: data.displayName || "管理员",
        password: data.password,
        demo: data.demo === "on",
      });
      const { user, prefs } = await auth.me();
      toast("初始化完成，欢迎使用云课堂！", "success");
      onDone(user, prefs);
    } catch (err) {
      toast(err.message, "error");
      btn.disabled = false;
      btn.textContent = "创建我的云课堂";
    }
  });

  activateRipples(app);
}
