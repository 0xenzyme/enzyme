import type { RuntimeStatus } from "../../shared/types";

interface ToolbarActions {
  onStart(): void;
  onPause(): void;
  onResume(): void;
  onClear(): void;
  onRetry(): void;
  onToggleHidden(): void;
}

interface ToolbarHandle {
  update(status: RuntimeStatus): void;
  remove(): void;
}

const TOOLBAR_SELECTOR = "[data-enzyme-toolbar='true']";

const COLORS: Record<RuntimeStatus["status"], string> = {
  idle: "#64748b",
  "missing-config": "#d97706",
  running: "#2563eb",
  paused: "#d97706",
  complete: "#16a34a",
  "partial-failure": "#dc2626"
};

function label(status: RuntimeStatus): string {
  if (status.status === "running") return "翻译中";
  if (status.status === "paused") return "已暂停";
  if (status.status === "complete") return "已完成";
  if (status.status === "partial-failure") return `失败 ${status.failed}`;
  if (status.status === "missing-config") return "未配置";
  return "待翻译";
}

function applyRootStyles(root: HTMLElement): void {
  root.style.cssText = [
    "all: initial",
    "position: fixed",
    "right: 16px",
    "bottom: 16px",
    "z-index: 2147483647",
    "box-sizing: border-box",
    "display: flex",
    "align-items: center",
    "gap: 8px",
    "max-width: min(420px, calc(100vw - 32px))",
    "padding: 8px 10px",
    "border: 1px solid rgba(148, 163, 184, 0.22)",
    "border-radius: 999px",
    "background: rgba(15, 23, 42, 0.94)",
    "box-shadow: 0 12px 30px rgba(15, 23, 42, 0.24)",
    "color: #f8fafc",
    "font: 13px/1.4 system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    "letter-spacing: 0",
    "cursor: pointer",
    "user-select: none"
  ].join(";");
}

function textNode(className: string, text: string): HTMLSpanElement {
  const node = document.createElement("span");
  node.className = className;
  node.textContent = text;
  node.style.cssText = [
    "box-sizing: border-box",
    "display: inline-flex",
    "align-items: center",
    "min-width: 0",
    "font: inherit",
    "letter-spacing: 0",
    "white-space: nowrap",
    "color: inherit"
  ].join(";");
  return node;
}

function actionButton(labelText: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = labelText;
  button.style.cssText = [
    "all: unset",
    "box-sizing: border-box",
    "display: inline-flex",
    "align-items: center",
    "justify-content: center",
    "min-height: 26px",
    "padding: 0 9px",
    "border-radius: 999px",
    "background: rgba(255, 255, 255, 0.1)",
    "color: #f8fafc",
    "font: inherit",
    "letter-spacing: 0",
    "white-space: nowrap",
    "cursor: pointer"
  ].join(";");
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return button;
}

function statusDot(status: RuntimeStatus): HTMLSpanElement {
  const dot = document.createElement("span");
  dot.setAttribute("aria-hidden", "true");
  dot.style.cssText = [
    "box-sizing: border-box",
    "display: inline-block",
    "width: 8px",
    "height: 8px",
    "flex: 0 0 auto",
    `background: ${COLORS[status.status]}`,
    "border-radius: 999px"
  ].join(";");
  return dot;
}

export function createToolbar(actions: ToolbarActions): ToolbarHandle {
  document.querySelector(TOOLBAR_SELECTOR)?.remove();

  const root = document.createElement("div");
  root.dataset.enzymeToolbar = "true";
  root.setAttribute("role", "button");
  root.setAttribute("aria-expanded", "false");
  root.setAttribute("title", "沉浸式翻译");
  applyRootStyles(root);
  document.body.appendChild(root);

  let expanded = false;
  let currentStatus: RuntimeStatus = {
    status: "idle",
    total: 0,
    translated: 0,
    failed: 0,
    hidden: false
  };

  function render(): void {
    root.replaceChildren();
    root.dataset.status = currentStatus.status;
    root.dataset.expanded = String(expanded);
    root.setAttribute("aria-expanded", String(expanded));

    root.append(statusDot(currentStatus));
    root.append(textNode("enzyme-toolbar-label", label(currentStatus)));

    const count = textNode(
      "enzyme-toolbar-count",
      `${currentStatus.translated}/${currentStatus.total}`
    );
    count.style.opacity = "0.72";
    root.append(count);

    if (currentStatus.hidden) {
      const hidden = textNode("enzyme-toolbar-hidden", "译文隐藏");
      hidden.style.opacity = "0.72";
      root.append(hidden);
    }

    if (!expanded) return;

    if (currentStatus.status === "idle" || currentStatus.status === "missing-config") {
      root.append(actionButton("翻译当前页", actions.onStart));
      return;
    }

    root.append(
      actionButton(currentStatus.status === "paused" ? "继续" : "暂停", () => {
        if (currentStatus.status === "paused") actions.onResume();
        else actions.onPause();
      })
    );
    root.append(actionButton(currentStatus.hidden ? "显示译文" : "隐藏译文", actions.onToggleHidden));

    if (currentStatus.failed > 0) {
      root.append(actionButton("重试", actions.onRetry));
    }

    root.append(actionButton("清除", actions.onClear));
  }

  root.addEventListener("click", () => {
    expanded = !expanded;
    render();
  });

  render();

  return {
    update(status: RuntimeStatus) {
      currentStatus = status;
      render();
    },
    remove() {
      root.remove();
    }
  };
}
