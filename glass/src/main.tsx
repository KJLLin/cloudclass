/**
 * CloudClass · Liquid Glass bridge
 * ------------------------------------------------------------------
 * 把 shadcn CLI 原样安装的 liquid-glass 组件（React 19）包装成 vanilla ESM 能直接调用的
 * 命令式接口。站点其它部分不需要知道 React 的存在：每个函数把一个 DOM 容器挂载成一个
 * 独立的小 React 根，并返回可更新的句柄。
 *
 * 约束（来自 liquid-glass 技能）：
 *  - 只通过组件公开的 props / className 定制，绝不改动 components/liquid-glass/ 下的文件；
 *  - 不自己写玻璃/回退：无 WebGL2 时组件自带 CSS 回退，reduced-motion 由组件冻结；
 *  - 一行控件统一高度（md=40px / lg=48px），相邻玻璃按钮间距 ≥ 8px。
 */
import "./glass.css";

/* 运行时由 vanilla 侧传入的 className 不出现在 TSX 里，Tailwind 扫描不到就不会生成对应工具类；
   在这里登记一次（只是字符串，不参与任何逻辑）。 */
const GLASS_CLASS_SAFELIST =
  "w-10 !px-0 px-0! w-12 w-full bg-[#1967d2] text-white dark:bg-[#2b7de9] bg-[#0b57d0] bg-[#1a73e8] text-[15px] " +
  "bg-white/85 text-[#12233d] bg-white text-[#12233d]";
void GLASS_CLASS_SAFELIST;
import { createRoot, type Root } from "react-dom/client";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  GlassButton,
  GlassTabs,
  GlassActionButton,
  GlassCard,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassLens,
} from "@/components/liquid-glass";
import {
  GlassMenu,
  GlassMenuTrigger,
  GlassMenuContent,
  GlassMenuItem,
  GlassMenuSeparator,
  GlassMenuLabel,
  GlassMenuGroup,
} from "@/components/liquid-glass/glass-menu";
import { RangeSlider } from "@/components/liquid-glass/controls/RangeSlider";
import {
  GlassToaster,
  toast as kitToast,
} from "@/components/liquid-glass/glass-toast";
import {
  GlassDialog,
  GlassDialogContent,
  GlassDialogTitle,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogClose,
  createAlertDialogController,
} from "@/components/liquid-glass/glass-dialog";
import { Switch } from "@/components/liquid-glass/controls/Switch";
import { Checkbox } from "@/components/liquid-glass/controls/Checkbox";
import { GlassSearch } from "@/components/liquid-glass/glass-search";
import { GlassSelect } from "@/components/liquid-glass/glass-select";

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

/** 把 ui.js 的 icon() 输出的内联 SVG 字符串变成 ReactNode（尺寸由组件统一控制）。 */
function rawIcon(html?: string): ReactNode {
  if (!html) return undefined;
  return (
    <span
      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function safeUnmount(root: Root) {
  queueMicrotask(() => {
    try {
      root.unmount();
    } catch {
      /* 容器已被整块替换时忽略 */
    }
  });
}

/* ------------------------------------------------------------------ */
/* 1. 通知（GlassToaster）                                             */
/* ------------------------------------------------------------------ */

let toastMounted = false;

function ToasterHost() {
  return (
    <GlassToaster
      side="top"
      align="end"
      maxVisible={3}
      offset={16}
      title="通知"
      labels={{ less: "收起", clear: "全部清除" }}
      aria-label="通知"
    />
  );
}

/** 在根挂载一次 GlassToaster（此后 toast() 才可用）。 */
export function mountToaster(el: HTMLElement) {
  if (toastMounted) return;
  toastMounted = true;
  createRoot(el).render(<ToasterHost />);
}

type ToastKind = "info" | "success" | "error" | "warning";

export function toast(message: string, kind: ToastKind = "info") {
  const opts = { duration: kind === "error" ? 5200 : 3400 };
  switch (kind) {
    case "success":
      return kitToast.success(message, opts);
    case "error":
      return kitToast.error(message, opts);
    case "warning":
      return kitToast.warning(message, opts);
    default:
      return kitToast.info(message, opts);
  }
}

/* ------------------------------------------------------------------ */
/* 2. 确认框（GlassDialog · alert + createAlertDialogController）        */
/* ------------------------------------------------------------------ */

export type ConfirmOptions = {
  title: string;
  message?: string;
  okText?: string;
  cancelText?: string;
  danger?: boolean;
};

type ConfirmCtrl = {
  open: (opts?: { payload?: ConfirmOptions }) => Promise<{ returnValue?: string }>;
};

let confirmStore: ConfirmOptions = { title: "" };
let confirmCtrl: ConfirmCtrl | null = null;
const confirmListeners = new Set<() => void>();
function setConfirmStore(next: ConfirmOptions) {
  confirmStore = next;
  confirmListeners.forEach((fn) => fn());
}
function subscribeConfirm(fn: () => void) {
  confirmListeners.add(fn);
  return () => {
    confirmListeners.delete(fn);
  };
}

function ConfirmHost() {
  const opts = useSyncExternalStore(subscribeConfirm, () => confirmStore);
  const [ctrl] = useState(() => createAlertDialogController<ConfirmOptions, string>() as unknown as ConfirmCtrl);
  confirmCtrl = ctrl;
  return (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    <GlassDialog alert controller={ctrl as any}>
      <GlassDialogContent>
        <GlassDialogTitle>{opts.title}</GlassDialogTitle>
        {opts.message ? (
          <GlassDialogDescription>{opts.message}</GlassDialogDescription>
        ) : null}
        <GlassDialogFooter>
          <GlassDialogClose value="cancel">
            {opts.cancelText || "取消"}
          </GlassDialogClose>
          <GlassDialogClose variant="solid" value="ok">
            {opts.okText || "确定"}
          </GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  );
}

let confirmMounted = false;

/** 在根挂载一次确认框宿主（内嵌 alert dialog 控制器）。 */
export function mountConfirm(el: HTMLElement) {
  if (confirmMounted) return;
  confirmMounted = true;
  createRoot(el).render(<ConfirmHost />);
}

/** 以液态玻璃 alert 的形式提问；返回 true 表示点了主操作。 */
export async function confirm(opts: ConfirmOptions): Promise<boolean> {
  if (!confirmCtrl) return false;
  setConfirmStore({
    title: opts.title || "确认操作",
    message: opts.message,
    okText: opts.okText,
    cancelText: opts.cancelText,
    danger: opts.danger,
  });
  const res = await confirmCtrl.open({ payload: opts });
  return res?.returnValue === "ok";
}

/* ------------------------------------------------------------------ */
/* 3. 分段切换（GlassTabs）                                            */
/* ------------------------------------------------------------------ */

export type TabsOptionInput = {
  value: string;
  label: string;
  icon?: string;
  ariaLabel?: string;
};

export type MountTabsOptions = {
  options: TabsOptionInput[];
  value?: string | null;
  size?: "sm" | "md" | "lg";
  ariaLabel: string;
  onChange?: (value: string) => void;
  className?: string;
};

function TabsHost({
  options,
  value,
  size,
  ariaLabel,
  onChange,
  className,
}: MountTabsOptions & { value: string | null }) {
  const [inner, setInner] = useState<string | null>(value);
  useEffect(() => {
    setInner(value);
  }, [value]);
  const opts = useMemo(
    () =>
      options.map((o) => ({
        value: o.value,
        label: o.label as ReactNode,
        icon: rawIcon(o.icon),
        "aria-label": o.ariaLabel,
      })),
    [options],
  );
  return (
    <GlassTabs
      aria-label={ariaLabel}
      size={size || "md"}
      value={inner}
      options={opts}
      className={className || ""}
      onValueChange={(next: string) => {
        setInner(next);
        onChange?.(next);
      }}
    />
  );
}

export type TabsHandle = {
  setValue: (value: string | null) => void;
  destroy: () => void;
};

export function mountTabs(el: HTMLElement, opts: MountTabsOptions): TabsHandle {
  const root = createRoot(el);
  let current: string | null = opts.value ?? opts.options[0]?.value ?? null;
  const draw = () =>
    root.render(
      <TabsHost
        {...opts}
        value={current}
        onChange={(v) => {
          current = v;
          opts.onChange?.(v);
        }}
      />,
    );
  draw();
  return {
    setValue(v) {
      current = v ?? null;
      draw();
    },
    destroy() {
      safeUnmount(root);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 4. 按钮（GlassButton）                                              */
/* ------------------------------------------------------------------ */

export type MountButtonOptions = {
  label?: string;
  icon?: string;
  iconPosition?: "start" | "end";
  material?: "clear" | "tinted";
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  title?: string;
  onClick?: (ev: unknown) => void;
};

type ButtonState = MountButtonOptions;

function ButtonHost(state: ButtonState) {
  return (
    <GlassButton
      material={state.material || "clear"}
      size={state.size || "md"}
      icon={rawIcon(state.icon)}
      iconPosition={state.iconPosition}
      className={state.className || ""}
      aria-label={state.ariaLabel}
      disabled={state.disabled}
      type={state.type || "button"}
      title={state.title}
      onClick={state.onClick}
    >
      {state.label ?? null}
    </GlassButton>
  );
}

export type ButtonHandle = {
  update: (patch: Partial<MountButtonOptions>) => void;
  destroy: () => void;
};

export function mountButton(
  el: HTMLElement,
  opts: MountButtonOptions,
): ButtonHandle {
  const root = createRoot(el);
  let state: ButtonState = { ...opts };
  const draw = () => root.render(<ButtonHost {...state} />);
  draw();
  return {
    update(patch) {
      state = { ...state, ...patch };
      draw();
    },
    destroy() {
      safeUnmount(root);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 5. 组合工具栏（GlassButtonGroup）                                    */
/* ------------------------------------------------------------------ */

export type GroupItemInput = {
  key: string;
  label?: string;
  icon?: string;
  reveal?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  onClick?: () => void;
};

export type MountGroupOptions = {
  ariaLabel: string;
  size?: "sm" | "md" | "lg";
  material?: "clear" | "tinted";
  className?: string;
  items: GroupItemInput[];
};

function GroupHost({ ariaLabel, size, material, className, items }: MountGroupOptions) {
  return (
    <GlassButtonGroup
      aria-label={ariaLabel}
      size={size || "md"}
      material={material || "tinted"}
      className={className || ""}
    >
      {items.map((it) => (
        <GlassButtonGroupItem
          key={it.key}
          reveal={it.reveal}
          aria-label={it.ariaLabel || it.label}
          disabled={it.disabled}
          className={it.className}
          onClick={it.onClick}
        >
          {rawIcon(it.icon)}
          {it.label ? <span>{it.label}</span> : null}
        </GlassButtonGroupItem>
      ))}
    </GlassButtonGroup>
  );
}

export function mountGroup(el: HTMLElement, opts: MountGroupOptions) {
  const root = createRoot(el);
  root.render(<GroupHost {...opts} />);
  return {
    destroy() {
      safeUnmount(root);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 6. 开关（Switch）                                                   */
/* ------------------------------------------------------------------ */

export type MountSwitchOptions = {
  checked?: boolean;
  label: string;
  description?: string;
  labelSide?: "left" | "right";
  size?: "sm" | "md" | "lg";
  color?: string;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
};

function SwitchHost(
  opts: MountSwitchOptions & { checked: boolean },
) {
  return (
    <Switch
      checked={opts.checked}
      onChange={(next: boolean) => opts.onChange?.(next)}
      label={opts.label}
      description={opts.description}
      labelSide={opts.labelSide || "left"}
      size={opts.size || "md"}
      color={opts.color}
      disabled={opts.disabled}
    />
  );
}

export function mountSwitch(
  el: HTMLElement,
  opts: MountSwitchOptions,
): ButtonHandle {
  const root = createRoot(el);
  let state = { ...opts };
  let checked = !!opts.checked;
  const draw = () =>
    root.render(
      <SwitchHost
        {...state}
        checked={checked}
        onChange={(next) => {
          checked = next;
          state.onChange?.(next);
        }}
      />,
    );
  draw();
  return {
    update(patch) {
      state = { ...state, ...patch };
      if (patch.checked !== undefined) checked = !!patch.checked;
      draw();
    },
    destroy() {
      safeUnmount(root);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 6b. 勾选框（Checkbox）                                              */
/* ------------------------------------------------------------------ */

export type MountCheckboxOptions = {
  checked?: boolean;
  label?: string;
  description?: string;
  size?: "sm" | "md" | "lg";
  color?: string;
  shape?: "rounded" | "circle";
  disabled?: boolean;
  name?: string;
  onChange?: (checked: boolean) => void;
};

function CheckboxHost(opts: MountCheckboxOptions & { checked: boolean }) {
  return (
    <Checkbox
      checked={opts.checked}
      onChange={(next: boolean) => opts.onChange?.(next)}
      label={opts.label ?? ""}
      description={opts.description}
      size={opts.size || "md"}
      color={opts.color}
      shape={opts.shape}
      disabled={opts.disabled}
      name={opts.name}
    />
  );
}

export function mountCheckbox(
  el: HTMLElement,
  opts: MountCheckboxOptions,
): ButtonHandle {
  const root = createRoot(el);
  let state = { ...opts };
  let checked = !!opts.checked;
  const draw = () =>
    root.render(
      <CheckboxHost
        {...state}
        checked={checked}
        onChange={(next) => {
          checked = next;
          state.onChange?.(next);
        }}
      />,
    );
  draw();
  return {
    update(patch) {
      state = { ...state, ...patch };
      if (patch.checked !== undefined) checked = !!patch.checked;
      draw();
    },
    destroy() {
      safeUnmount(root);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 7. 异步动作按钮（GlassActionButton）                                 */
/* ------------------------------------------------------------------ */

export type MountActionButtonOptions = {
  label: string;
  pendingLabel?: string;
  successLabel?: string;
  errorLabel?: string;
  icon?: string;
  material?: "clear" | "tinted";
  size?: "sm" | "md" | "lg";
  className?: string;
  resetKey?: unknown;
  /** true：成功后色带扫过整页；对象：可带 change（扫过时切换页面） */
  sweep?: boolean | GlassActionSweepInput;
  onAction: () => unknown;
  onActionError?: (err: unknown) => void;
};

export type GlassActionSweepInput = {
  change?: () => unknown;
  from?: "top" | "bottom" | "left" | "right" | "center";
  colors?: readonly string[] | null;
};

function ActionHost(opts: MountActionButtonOptions) {
  const sweep =
    opts.sweep === true || !opts.sweep
      ? Boolean(opts.sweep)
      : {
          change: opts.sweep.change,
          from: opts.sweep.from,
          colors: opts.sweep.colors,
        };
  return (
    <GlassActionButton
      onAction={opts.onAction}
      onActionError={opts.onActionError}
      pendingLabel={opts.pendingLabel}
      successLabel={opts.successLabel}
      errorLabel={opts.errorLabel}
      icon={rawIcon(opts.icon)}
      material={opts.material || "tinted"}
      size={opts.size || "md"}
      className={opts.className || ""}
      resetKey={opts.resetKey}
      sweep={sweep}
    >
      {opts.label}
    </GlassActionButton>
  );
}

export function mountActionButton(el: HTMLElement, opts: MountActionButtonOptions) {
  const root = createRoot(el);
  let state = { ...opts };
  let tick = 0;
  const draw = () => root.render(<ActionHost {...state} />);
  draw();
  return {
    update(patch: Partial<MountActionButtonOptions>) {
      state = { ...state, ...patch };
      draw();
    },
    reset() {
      tick += 1;
      state = { ...state, resetKey: tick };
      draw();
    },
    destroy() {
      safeUnmount(root);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 8. 玻璃卡片（GlassCard）                                            */
/* ------------------------------------------------------------------ */

export type MountCardOptions = {
  html: string;
  material?: "clear" | "tinted";
  tint?: number;
  blur?: number;
  live?: boolean;
  className?: string;
  style?: CSSProperties;
};

function CardHost({ html, material, tint, blur, live, className, style }: MountCardOptions) {
  return (
    <GlassCard
      material={material || "clear"}
      tint={tint}
      blur={blur}
      live={live}
      className={className}
      style={style}
    >
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </GlassCard>
  );
}

export function mountCard(el: HTMLElement, opts: MountCardOptions) {
  const root = createRoot(el);
  let state = { ...opts };
  const draw = () => root.render(<CardHost {...state} />);
  draw();
  return {
    setHtml(html: string) {
      state = { ...state, html };
      draw();
    },
    destroy() {
      safeUnmount(root);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 9. 全局搜索 / 命令面板（GlassSearch）                                */
/* ------------------------------------------------------------------ */

export type SearchItemInput = {
  value: string;
  label: string;
  description?: string;
  icon?: string;
  keywords?: string[];
  disabled?: boolean;
};

export type SearchLayerInput = {
  value: string;
  label: string;
  icon?: string;
  items?: SearchItemInput[];
  search?: (query: string, signal: AbortSignal) => Promise<SearchItemInput[]>;
};

export type MountSearchOptions = {
  label: string;
  placeholder?: string;
  className?: string;
  limit?: number;
  arrive?: boolean;
  layersAfter?: number;
  empty?: string;
  layers: SearchLayerInput[];
  onAction?: (item: SearchItemInput, layerValue: string) => unknown;
  onLayerChange?: (layer: string | null) => void;
};

function toItem(it: SearchItemInput) {
  return {
    value: it.value,
    label: it.label,
    description: it.description,
    keywords: it.keywords,
    disabled: it.disabled,
    icon: rawIcon(it.icon),
  };
}

function SearchHost(opts: MountSearchOptions) {
  const layers = useMemo(
    () =>
      opts.layers.map((l) => ({
        value: l.value,
        label: l.label,
        icon: rawIcon(l.icon) ?? null,
        items: l.items?.map(toItem),
        search: l.search
          ? async (q: string, signal: AbortSignal) => (await l.search!(q, signal)).map(toItem)
          : undefined,
      })),
    [opts.layers],
  );
  return (
    <GlassSearch
      label={opts.label || "搜索"}
      placeholder={opts.placeholder}
      className={opts.className || "w-full"}
      limit={opts.limit ?? 12}
      arrive={!!opts.arrive}
      empty={opts.empty}
      layersAfter={opts.layersAfter ?? 1400}
      layers={layers}
      onLayerChange={opts.onLayerChange}
      onAction={(item, layer) =>
        opts.onAction?.(
          {
            value: item.value,
            label: item.label,
            description: item.description,
          },
          layer.value,
        )
      }
    />
  );
}

export type SearchHandle = {
  focus: () => void;
  blur: () => void;
  update: (patch: Partial<MountSearchOptions>) => void;
  destroy: () => void;
};

export function mountSearch(el: HTMLElement, opts: MountSearchOptions): SearchHandle {
  const root = createRoot(el);
  let state: MountSearchOptions = { ...opts };
  const draw = () => root.render(<SearchHost {...state} />);
  draw();
  return {
    focus() {
      const input = el.querySelector("input");
      input?.focus();
    },
    blur() {
      const input = el.querySelector("input");
      input?.blur();
    },
    update(patch) {
      state = { ...state, ...patch };
      draw();
    },
    destroy() {
      safeUnmount(root);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 10. 导航透镜（GlassLens 挂到站点自己的导航标记上）                    */
/* ------------------------------------------------------------------ */

export type MountLensOptions = {
  value: string | number | null;
  orientation?: "horizontal" | "vertical";
};

export type LensHandle = {
  setValue: (value: string | number | null) => void;
  destroy: () => void;
};

function LensPortal({
  container,
  value,
  orientation,
}: MountLensOptions & { container: HTMLElement }) {
  return createPortal(
    <GlassLens value={value} orientation={orientation} />,
    container,
  );
}

/**
 * 把 kit 的 GlassLens 挂进一个已有的导航容器（容器里需有 [role=radio] 项，
 * 选中项内含 [data-glass-highlight] 静止高亮）。画布必须是容器的直接子元素，
 * 所以这里用 portal 渲染，不改动容器里站点自己的按钮与事件。
 */
export function mountLens(container: HTMLElement, opts: MountLensOptions): LensHandle {
  const root = createRoot(document.createElement("div"));
  let dead = false;
  const draw = (v: string | number | null) => {
    if (dead) return;
    root.render(
      <LensPortal container={container} value={v ?? null} orientation={opts.orientation} />,
    );
  };
  draw(opts.value ?? null);
  container.classList.add("lens-on");
  return {
    setValue(v) {
      draw(v ?? null);
    },
    destroy() {
      dead = true;
      container.classList.remove("lens-on");
      safeUnmount(root);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 11. 账号菜单（GlassMenu）                                            */
/* ------------------------------------------------------------------ */

export type AccountMenuItem = {
  key: string;
  label: string;
  icon?: string;
  destructive?: boolean;
};

export type MountAccountMenuOptions = {
  ariaLabel?: string;
  avatar: string;
  label: string;
  items: AccountMenuItem[];
  onSelect: (key: string) => void;
};

function AccountMenuHost({ ariaLabel, avatar, label, items, onSelect }: MountAccountMenuOptions) {
  return (
    <GlassMenu>
      <GlassMenuTrigger aria-label={ariaLabel || "账号菜单"} className="w-12 !px-0">
        {rawIcon(avatar)}
      </GlassMenuTrigger>
      <GlassMenuContent align="end">
        <GlassMenuGroup>
          <GlassMenuLabel>{label}</GlassMenuLabel>
          {items
            .filter((it) => !it.destructive)
            .map((it) => (
              <GlassMenuItem key={it.key} onSelect={() => onSelect(it.key)}>
                {rawIcon(it.icon)}
                {it.label}
              </GlassMenuItem>
            ))}
        </GlassMenuGroup>
        {items.some((it) => it.destructive) ? (
          <>
            <GlassMenuSeparator />
            {items
              .filter((it) => it.destructive)
              .map((it) => (
                <GlassMenuItem key={it.key} destructive onSelect={() => onSelect(it.key)}>
                  {rawIcon(it.icon)}
                  {it.label}
                </GlassMenuItem>
              ))}
          </>
        ) : null}
      </GlassMenuContent>
    </GlassMenu>
  );
}

export function mountAccountMenu(el: HTMLElement, opts: MountAccountMenuOptions) {
  const root = createRoot(el);
  root.render(<AccountMenuHost {...opts} />);
  return {
    destroy() {
      safeUnmount(root);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 12. 目标滑块（RangeSlider）                                          */
/* ------------------------------------------------------------------ */

export type MountRangeSliderOptions = {
  label: string;
  value?: number;
  min?: number;
  max?: number;
  step?: number;
  color?: string;
  size?: "sm" | "md" | "lg" | "xl";
  onChange?: (value: number) => void;
};

function SliderHost(opts: MountRangeSliderOptions) {
  return (
    <RangeSlider
      label={opts.label}
      value={opts.value ?? 0}
      min={opts.min ?? 0}
      max={opts.max ?? 100}
      step={opts.step ?? 1}
      color={opts.color}
      size={opts.size || "md"}
      showValue={false}
      onChange={opts.onChange}
    />
  );
}

export function mountRangeSlider(el: HTMLElement, opts: MountRangeSliderOptions) {
  const root = createRoot(el);
  let state: MountRangeSliderOptions = { ...opts };
  const draw = () => root.render(<SliderHost {...state} />);
  draw();
  return {
    update(patch: Partial<MountRangeSliderOptions>) {
      state = { ...state, ...patch };
      draw();
    },
    destroy() {
      safeUnmount(root);
    },
  };
}

/* ------------------------------------------------------------------ */
/* 13. 下拉选择（GlassSelect）                                          */
/* ------------------------------------------------------------------ */

export type SelectOptionInput = { value: string; label: string; disabled?: boolean };

export type MountSelectOptions = {
  /** 无障碍名称（工具栏里视觉隐藏，表单里作为字段标题显示） */
  label: string;
  options: SelectOptionInput[];
  value?: string | null;
  placeholder?: string;
  disabled?: boolean;
  /** xs/sm/md 为紧凑宽度，full 撑满所在列（表单） */
  width?: "xs" | "sm" | "md" | "full";
  onChange?: (value: string | null) => void;
};

const SELECT_WIDTH: Record<NonNullable<MountSelectOptions["width"]>, string> = {
  xs: "!w-[130px]",
  sm: "!w-[146px]",
  md: "!w-[168px]",
  full: "!w-full",
};

function SelectHost({
  label,
  options,
  value,
  placeholder,
  disabled,
  width,
  onChange,
}: MountSelectOptions & { value: string | null }) {
  const [inner, setInner] = useState<string | null>(value);
  useEffect(() => {
    setInner(value);
  }, [value]);
  return (
    <GlassSelect
      label={label}
      options={options}
      value={inner}
      placeholder={placeholder}
      disabled={disabled}
      className={SELECT_WIDTH[width || "sm"]}
      onValueChange={(next) => {
        setInner(next);
        onChange?.(next);
      }}
    />
  );
}

export type SelectHandle = {
  setValue: (value: string | null) => void;
  update: (patch: Partial<MountSelectOptions>) => void;
  destroy: () => void;
};

export function mountSelect(el: HTMLElement, opts: MountSelectOptions): SelectHandle {
  const root = createRoot(el);
  let state: MountSelectOptions = { ...opts };
  let current: string | null = opts.value ?? null;
  const draw = () =>
    root.render(
      <SelectHost
        {...state}
        value={current}
        onChange={(v) => {
          current = v;
          state.onChange?.(v);
        }}
      />,
    );
  draw();
  return {
    setValue(v) {
      current = v ?? null;
      draw();
    },
    update(patch) {
      state = { ...state, ...patch };
      if ("value" in patch) current = patch.value ?? null;
      draw();
    },
    destroy() {
      safeUnmount(root);
    },
  };
}

/* 作为应用入口构建时出口导出会被摇掉：把接口挂到 window 上，vanilla 侧（glass.js）从这里取 */
const api = {
  mountToaster,
  toast,
  mountConfirm,
  confirm,
  mountTabs,
  mountButton,
  mountGroup,
  mountSwitch,
  mountCheckbox,
  mountActionButton,
  mountCard,
  mountSearch,
  mountLens,
  mountAccountMenu,
  mountRangeSlider,
  mountSelect,
};
(window as unknown as { __ccGlass?: typeof api }).__ccGlass = api;
