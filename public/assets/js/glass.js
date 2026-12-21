/* 液态玻璃增强层（渐进增强）
 * ------------------------------------------------------------------
 * 异步加载 React 组件岛 /assets/glass/glass.js（由 glass/ 子工程 vite 构建），
 * 并把命令式接口暴露给站点的 vanilla 视图。
 *
 * 原则：
 *  - 组件岛加载失败 / 离线不可用时，站点保持原有的原生控件，功能不受影响；
 *  - 所有挂载函数都接受一个已经在 DOM 里的宿主元素（内含原生回退标记），
 *    玻璃就绪后把宿主整块替换为液态玻璃组件；
 *  - 不在这里处理 WebGL2 / reduced-motion 回退：liquid-glass 组件自带。 */

const V = () => window.__CC_V || "0";

let mod = null; // 组件岛模块命名空间
let state = "idle"; // idle | loading | ready | failed
let bootPromise = null;

/* 首屏闸门：站点的玻璃宿主通常在第一帧就挂载了，如果这里立刻 import() 组件岛，
   304KB 的 React 岛会跟首屏接口/视图模块抢带宽和主线程。app.js 在模块顶层先 holdGlass()，
   等首屏真正渲染出来、浏览器空闲后再 releaseGlass()；期间挂载请求排队，就绪后一起升级。
   直接调用 loadGlass() 则不受闸门影响（强制立即加载）。 */
let gate = null;
let openGate = null;

export function holdGlass() {
  if (gate || state !== "idle") return;
  gate = new Promise((resolve) => {
    openGate = resolve;
  });
}

export function releaseGlass() {
  if (!openGate) return;
  const open = openGate;
  openGate = null;
  gate = null;
  open();
}

function bootGlass() {
  return gate ? gate.then(() => loadGlass()) : loadGlass();
}

/** 组件岛是否已就绪（此后 toast / confirm 走液态玻璃）。 */
export function glassReady() {
  return state === "ready";
}

/** 开始（或复用）组件岛下载。永不 reject：失败时只记日志，调用方保留原生回退。 */
export function loadGlass() {
  if (state === "ready") return Promise.resolve(mod);
  if (bootPromise) return bootPromise;
  state = "loading";
  bootPromise = new Promise((resolve) => {
    const v = V();
    if (!document.getElementById("cc-glass-css")) {
      const link = document.createElement("link");
      link.id = "cc-glass-css";
      link.rel = "stylesheet";
      link.href = `/assets/glass/glass.css?v=${v}`;
      document.head.appendChild(link);
    }
    import(`/assets/glass/glass.js?v=${v}`)
      .then((m) => {
        // 入口作为应用构建时出口导出会被摇掉，接口挂在 window.__ccGlass 上
        mod = window.__ccGlass || m;
        mountHosts(mod);
        state = "ready";
        resolve(mod);
      })
      .catch((err) => {
        state = "failed";
        console.warn("[glass] 液态玻璃组件岛加载失败，继续使用原生控件", err);
        resolve(null);
      });
  });
  return bootPromise;
}

function mountHosts(m) {
  if (!document.getElementById("glass-toast-host")) {
    const toastHost = document.createElement("div");
    toastHost.id = "glass-toast-host";
    const dialogHost = document.createElement("div");
    dialogHost.id = "glass-dialog-host";
    document.body.append(toastHost, dialogHost);
    m.mountToaster(toastHost);
    m.mountConfirm(dialogHost);
  }
}

/** 玻璃就绪且宿主已挂进文档时执行 fn(mod)；超时放弃（原生回退接管）。 */
function whenReady(host, fn) {
  if (state === "failed") return;
  const run = (m) => {
    if (!m || !host) return;
    const fire = () => {
      try {
        fn(m);
      } catch (err) {
        console.warn("[glass] 挂载失败", err);
      }
    };
    if (host.isConnected) return fire();
    // 视图先渲染在离屏 stage 里，route() 最后才把它换进文档：等挂上再升级
    let tries = 0;
    const tick = () => {
      if (host.isConnected) return fire();
      if (++tries > 120) return; // ~3.6s 后放弃，原生控件留在原地
      setTimeout(tick, 30);
    };
    tick();
  };
  if (state === "ready") run(mod);
  else bootGlass().then(run);
}

/** 清空宿主并放一个 display:contents 的挂载点（不额外产生布局盒）。 */
function slot(host) {
  host.innerHTML = "";
  const inner = document.createElement("div");
  inner.style.display = "contents";
  host.appendChild(inner);
  host.classList.add("glass-on");
  return inner;
}

/* ------------------------------- 通知 / 确认 ------------------------------- */

/** 返回 true 表示已交给 GlassToaster 显示；false 时调用方走原生 toast。 */
export function glassToast(message, kind = "info") {
  if (state !== "ready" || !mod) return false;
  mod.toast(String(message ?? ""), kind);
  return true;
}

/** 液态玻璃确认框；未就绪返回 null，由调用方走原生 <dialog>。 */
export function glassConfirm(opts) {
  if (state !== "ready" || !mod) return null;
  return mod.confirm({
    title: opts?.title || "确认操作",
    message: opts?.message || "",
    okText: opts?.okText || "确定",
    cancelText: opts?.cancelText || "取消",
    danger: !!opts?.danger,
  });
}

/* --------------------------------- 分段切换 -------------------------------- */

/**
 * 分段切换（GlassTabs）。
 * host 内原本放着原生回退的 .segmented；玻璃就绪后整块替换。
 * @returns {{ setValue(v:string|null):void, destroy():void }}
 */
export function mountTabs(host, opts) {
  let handle = null;
  let dead = false;
  let current = opts.value ?? opts.options?.[0]?.value ?? null;
  whenReady(host, (m) => {
    if (dead || typeof m.mountTabs !== "function") return;
    handle = m.mountTabs(slot(host), {
      options: opts.options,
      value: current,
      size: opts.size || "md",
      ariaLabel: opts.ariaLabel || "切换",
      className: opts.className || "",
      onChange: (v) => {
        current = v;
        opts.onChange?.(v);
      },
    });
  });
  return {
    setValue(v) {
      current = v ?? null;
      if (handle) handle.setValue(current);
    },
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/* ---------------------------------- 按钮 ---------------------------------- */

/** 玻璃按钮（GlassButton）。opts: {label,icon,iconPosition,material,size,className,ariaLabel,disabled,onClick} */
export function mountButton(host, opts) {
  let handle = null;
  let dead = false;
  whenReady(host, (m) => {
    if (dead || typeof m.mountButton !== "function") return;
    handle = m.mountButton(slot(host), opts);
  });
  return {
    update(patch) {
      if (handle) handle.update(patch);
    },
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/** 工具栏玻璃组（GlassButtonGroup）。opts: {ariaLabel,size,material,items:[{key,label,icon,reveal,ariaLabel,onClick}]} */
export function mountGroup(host, opts) {
  let handle = null;
  let dead = false;
  whenReady(host, (m) => {
    if (dead || typeof m.mountGroup !== "function") return;
    handle = m.mountGroup(slot(host), opts);
  });
  return {
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/** 开关（Switch）。opts: {checked,label,description,labelSide,size,color,onChange} */
export function mountSwitch(host, opts) {
  let handle = null;
  let dead = false;
  let current = { ...opts, checked: !!opts.checked };
  whenReady(host, (m) => {
    if (dead || typeof m.mountSwitch !== "function") return;
    handle = m.mountSwitch(slot(host), {
      ...current,
      onChange: (next) => {
        current.checked = next;
        current.onChange?.(next);
      },
    });
  });
  return {
    update(patch) {
      if (patch.checked !== undefined) current.checked = !!patch.checked;
      if (handle) handle.update(patch);
    },
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/** 勾选框（Checkbox）。opts: {checked,label,description,size,color,shape,disabled,name,onChange} */
export function mountCheckbox(host, opts) {
  let handle = null;
  let dead = false;
  let current = { ...opts, checked: !!opts.checked };
  whenReady(host, (m) => {
    if (dead || typeof m.mountCheckbox !== "function") return;
    handle = m.mountCheckbox(slot(host), {
      ...current,
      onChange: (next) => {
        current.checked = next;
        current.onChange?.(next);
      },
    });
  });
  return {
    update(patch) {
      if (patch.checked !== undefined) current.checked = !!patch.checked;
      if (handle) handle.update(patch);
    },
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/** 异步动作按钮（GlassActionButton）。opts: {label,pendingLabel,successLabel,errorLabel,icon,material,size,className,onAction,sweep,resetKey} */
export function mountActionButton(host, opts) {
  let handle = null;
  let dead = false;
  whenReady(host, (m) => {
    if (dead || typeof m.mountActionButton !== "function") return;
    handle = m.mountActionButton(slot(host), opts);
  });
  return {
    update(patch) {
      if (handle) handle.update(patch);
    },
    reset() {
      if (handle) handle.reset();
    },
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/** 玻璃小卡片（GlassCard），内容为静态 HTML 字符串。opts: {html,material,tint,blur,live,className,style} */
export function mountCard(host, opts) {
  let handle = null;
  let dead = false;
  whenReady(host, (m) => {
    if (dead || typeof m.mountCard !== "function") return;
    handle = m.mountCard(slot(host), opts);
  });
  return {
    setHtml(html) {
      if (handle) handle.setHtml(html);
    },
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/** 全局搜索（GlassSearch）。opts: {label,placeholder,className,limit,arrive,layersAfter,empty,layers,onAction,onLayerChange} */
export function mountSearch(host, opts) {
  let handle = null;
  let dead = false;
  whenReady(host, (m) => {
    if (dead || typeof m.mountSearch !== "function") return;
    handle = m.mountSearch(slot(host), opts);
    try {
      opts.onReady?.();
    } catch (err) {
      console.warn("[glass] onReady 回调出错", err);
    }
  });
  return {
    focus() {
      if (handle) handle.focus();
      else {
        // 还没挂上：等就绪后再聚焦
        bootGlass().then((m) => {
          if (m && handle && !dead) handle.focus();
        });
      }
    },
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/* ------------------------------ 导航透镜 / 菜单 / 滑块 ------------------------------ */

/**
 * 导航透镜（GlassLens）：挂进已有的导航容器（侧栏 / 手机底栏 / 设置分区）。
 * 容器里需要 [role="radio"] 选项，选中项内含 [data-glass-highlight] 作为静止高亮与落点。
 * @returns {{ setValue(v:string|null):void, destroy():void }}
 */
export function mountLens(container, opts) {
  let handle = null;
  let dead = false;
  let current = opts?.value ?? null;
  whenReady(container, (m) => {
    if (dead || typeof m.mountLens !== "function") return;
    handle = m.mountLens(container, { value: current, orientation: opts?.orientation });
  });
  return {
    setValue(v) {
      current = v ?? null;
      if (handle) handle.setValue(current);
    },
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/** 账号菜单（GlassMenu）。opts: {ariaLabel, avatar, label, items, onSelect} */
export function mountAccountMenu(host, opts) {
  let handle = null;
  let dead = false;
  whenReady(host, (m) => {
    if (dead || typeof m.mountAccountMenu !== "function") return;
    handle = m.mountAccountMenu(slot(host), opts);
  });
  return {
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/** 目标滑块（RangeSlider）。opts: {label, value, min, max, step, color, size, onChange} */
export function mountRangeSlider(host, opts) {
  let handle = null;
  let dead = false;
  whenReady(host, (m) => {
    if (dead || typeof m.mountRangeSlider !== "function") return;
    handle = m.mountRangeSlider(slot(host), opts);
  });
  return {
    update(patch) {
      if (handle) handle.update(patch);
    },
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/* --------------------------------- 下拉选择 --------------------------------- */

/**
 * 下拉选择（GlassSelect）。
 * host 内原本放着原生 <select> 作为未就绪/无 WebGL 时的回退；玻璃就绪后整块替换。
 * opts: { label, options:[{value,label,disabled}], value, placeholder, disabled, width:"xs"|"sm"|"md"|"full", onChange(v) }
 * @returns {{ setValue(v:string|null):void, update(patch:object):void, destroy():void }}
 */
export function mountSelect(host, opts) {
  let handle = null;
  let dead = false;
  let current = opts.value ?? null;
  const state = { ...opts };
  whenReady(host, (m) => {
    if (dead || typeof m.mountSelect !== "function") return;
    handle = m.mountSelect(slot(host), {
      ...state,
      value: current,
      onChange: (v) => {
        current = v ?? null;
        opts.onChange?.(v ?? null);
      },
    });
  });
  return {
    setValue(v) {
      current = v ?? null;
      if (handle) handle.setValue(current);
    },
    update(patch) {
      Object.assign(state, patch);
      if ("value" in patch) current = patch.value ?? null;
      if (handle) handle.update({ ...patch, value: current });
    },
    destroy() {
      dead = true;
      if (handle) handle.destroy();
      handle = null;
    },
  };
}

/** 挂载后等组件岛就绪时聚焦（用于移动端点开搜索时）。 */
export function focusSearchWhenReady(host) {
  bootGlass().then((m) => {
    if (!m || !host || !host.isConnected) return;
    requestAnimationFrame(() => host.querySelector("input")?.focus());
  });
}