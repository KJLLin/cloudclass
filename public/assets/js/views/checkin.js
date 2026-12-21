import { checkin } from "../api.js";
import { icon, toast, dayKey } from "../ui.js";
import { mountActionButton, mountButton } from "../glass.js";

const QUOTES = [
  "把今天的一小步，留给明天的自己。",
  "慢一点没关系，方向对就好。",
  "你不是在熬时间，你在长本事。",
  "先做完，再做好。",
  "真正的进步，常常安静得听不见。",
  "把不会的题，留到会为止。",
  "今天的专注，会在某一天回礼。",
  "别急着证明自己，先照顾好手里的这一页。",
  "读过的书，会在你需要时回来。",
  "与其担心结果，不如把下一步走稳。",
  "休息不是偷懒，是为了走更远。",
  "你只需要比昨天多懂一点点。",
  "把复杂的事，拆成今天能做的一件。",
  "答案会迟到，但不会缺席。",
  "认真是一种可以练习的习惯。",
  "不必和谁比，和昨天的自己比。",
  "每一个普通的日子，都算数。",
  "先理解，再记住。",
  "心情不好时，先把书翻到今天这一页。",
  "你正在成为更耐心的自己。",
];

const WEEK = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const BRAND_TINT = "bg-[#1967d2] text-white dark:bg-[#2b7de9]";
const IMG_COUNT = 4;


function dayIndex(key) {
  return Math.floor(Date.parse(key + "T00:00:00Z") / 86400000);
}

function quoteOf(key) {
  const i = dayIndex(key) % QUOTES.length;
  return { text: QUOTES[i], no: i + 1 };
}

function imageOf(key) {
  return `/assets/img/checkin/ci-${(dayIndex(key) % IMG_COUNT) + 1}.webp`;
}

const dateOf = (key) => new Date(key + "T00:00:00Z");

function prettyDate(key) {
  const d = dateOf(key);
  return `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日 · ${WEEK[d.getUTCDay()]}`;
}

function dayNumber(key) {
  return dateOf(key).getUTCDate();
}

function monthLabel(key) {
  return `${dateOf(key).getUTCMonth() + 1} 月`;
}

function artHtml(status, animate = false) {
  const q = quoteOf(status.day);
  return `<article class="checkin-art${animate ? " enter" : ""}" data-checkin-state="done">
    <img src="${imageOf(status.day)}" alt="" fetchpriority="high" decoding="async" />
    <div class="ci-art-top">
      <span class="ci-streak">${icon("flame", 13)} 连续 ${status.streak} 天</span>
      <span class="ci-date-mini">${prettyDate(status.day)}</span>
    </div>
    <div class="ci-art-body">
      <p class="ci-quote">${q.text}</p>
      <span class="ci-from">每日一言 · ${monthLabel(status.day)} ${dayNumber(status.day)} 日</span>
    </div>
    <div class="ci-art-foot">
      <span>${status.gained ? `+${status.gained} 积分已记入` : "今天已打卡"}</span>
      <span>共 ${status.total} 天</span>
    </div>
  </article>`;
}

function compactHtml(status) {
  const subtitle =
    status.streak > 0
      ? `连续 ${status.streak} 天 · 共 ${status.total} 天`
      : status.total > 0
        ? `共打卡 ${status.total} 天 · 今天继续`
        : "每天打卡 +2 积分，坚持会留下记录";
  // 宽屏时这条卡片很宽，中部要有一句有分量的话，不能只是两端对齐后的空白
  const streakLine =
    status.streak > 0
      ? `已经在云课堂连续打卡 ${status.streak} 天`
      : status.total > 0
        ? `已经在云课堂打卡 ${status.total} 天，今天打卡就接上`
        : "今天第一次打卡，开启你在云课堂的第 1 天";
  return `<div class="checkin-card">
    <div class="ci-date"><b>${dayNumber(status.day)}</b><span>${monthLabel(status.day)}</span></div>
    <div class="ci-copy">
      <h2>今天还没打卡<span class="ci-mid">${streakLine}</span></h2>
      <p>${subtitle}</p>
    </div>
    <span class="glass-btn-host" data-checkin-action>
      <button class="btn" data-do-checkin>${icon("check", 17)} 打卡 +2</button>
    </span>
  </div>`;
}

function guestHtml() {
  const key = dayKey();
  return `<div class="checkin-guest">
    <div class="cg-img" style="background-image:url('${imageOf(key)}')" aria-hidden="true"></div>
    <div class="cg-body">
      <span class="cg-label">${icon("sun", 14)} 每日打卡</span>
      <h2>登录后，收下今天的一句话</h2>
      <p>每天一张图、一句衬线小字，打卡 +2 积分，连续天数会一直记着。</p>
      <span class="glass-btn-host" data-guest-checkin-host>
        <button class="btn tonal sm" data-guest-checkin>登录后打卡</button>
      </span>
    </div>
  </div>`;
}

export function checkinSlot() {
  return `<div class="checkin-slot" id="checkin-slot"></div>`;
}

/** 访客首页首帧就把今日配图放上，让图片与接口同时出发，LCP 少等一个来回 */
export function guestPreview() {
  return guestHtml();
}

export async function mountCheckin(view, ctx) {
  const slot = view.querySelector("#checkin-slot");
  if (!slot) return;

  if (ctx.guest) {
    slot.innerHTML = guestHtml();
    slot.querySelector("[data-guest-checkin]")?.addEventListener("click", () => ctx.login && ctx.login());
    // 图片上的「登录后打卡」→ 清玻璃按钮（玻璃会折入射像头里的照片）
    const guestHost = slot.querySelector("[data-guest-checkin-host]");
    if (guestHost) {
      mountButton(guestHost, {
        label: "登录后打卡",
        size: "md",
        material: "tinted",
        className: "bg-white/85 text-[#12233d] ci-guest-btn",
        onClick: () => ctx.login && ctx.login(),
      });
    }
    return;
  }

  slot.innerHTML = `<div class="checkin-card loading"><span class="ci-load"></span></div>`;
  let status;
  try {
    status = await checkin.status();
  } catch {
    slot.innerHTML = `<div class="checkin-card">
      <div class="ci-copy"><h2>打卡暂时没加载出来</h2><p>网络不稳定，点一下重试即可。</p></div>
      <button class="btn ghost sm" data-checkin-retry>重新加载</button>
    </div>`;
    // 只重新挂载这一小块，不整页刷新
    slot.querySelector("[data-checkin-retry]")?.addEventListener("click", () => {
      if (slot.isConnected) mountCheckin(view, ctx);
    });
    return;
  }

  const doCheckIn = async () => {
    const res = await checkin.checkIn();
    paint(res, res.gained > 0);
    if (res.gained > 0) toast(`打卡成功，+${res.gained} 积分，已连续 ${res.streak} 天`, "success");
    else toast("今天已经打过卡了", "info");
    ctx.refreshPoints && ctx.refreshPoints(res.points);
    return res;
  };

  const paint = (data, animate = false) => {
    slot.innerHTML = data.done ? artHtml(data, animate) : compactHtml(data);
    // 原生回退按钮（玻璃未就绪时）
    slot.querySelector("[data-do-checkin]")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.classList.add("pressed");
      btn.innerHTML = "打卡中…";
      try {
        await doCheckIn();
      } catch (err) {
        btn.disabled = false;
        btn.classList.remove("pressed");
        btn.innerHTML = `${icon("check", 17)} 打卡 +2`;
        toast(err.message || "打卡失败，请稍后再试", "error");
      }
    });
    // 玻璃动作按钮：打卡中 → 已打卡，成功后整张卡片换成今日签图
    const actHost = slot.querySelector("[data-checkin-action]");
    if (actHost) {
      mountActionButton(actHost, {
        label: "打卡 +2",
        pendingLabel: "打卡中",
        successLabel: "已打卡",
        icon: icon("check", 17),
        material: "tinted",
        size: "md",
        className: "ci-action " + BRAND_TINT,
        onAction: doCheckIn,
        onActionError: (err) => toast((err && err.message) || "打卡失败，请稍后再试", "error"),
      });
    }
  };

  paint(status);
}
