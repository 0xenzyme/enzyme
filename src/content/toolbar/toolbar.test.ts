import { afterEach, describe, expect, it, vi } from "vitest";
import { createToolbar } from "./toolbar";

function clickText(text: string): void {
  const element = Array.from(document.querySelectorAll("button, [role='button']")).find(
    (node) => node.textContent === text
  );

  if (!(element instanceof HTMLElement)) {
    throw new Error(`Could not find clickable text: ${text}`);
  }

  element.click();
}

describe("createToolbar", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

	  it("renders status capsule and expands actions", () => {
	    const actions = {
	      onStart: vi.fn(),
	      onPause: vi.fn(),
	      onResume: vi.fn(),
	      onClear: vi.fn(),
      onRetry: vi.fn(),
      onToggleHidden: vi.fn()
    };
    const toolbar = createToolbar(actions);

    toolbar.update({
      status: "running",
      total: 10,
      translated: 3,
      failed: 0,
      hidden: false
    });

    const root = document.querySelector("[data-enzyme-toolbar='true']");
    expect(root).toBeInstanceOf(HTMLElement);
    expect(root).toHaveTextContent("翻译中");
    expect(root).toHaveTextContent("3/10");
    expect(root).toHaveAttribute("aria-expanded", "false");

    (root as HTMLElement).click();

    expect(root).toHaveAttribute("aria-expanded", "true");
    expect(root).toHaveTextContent("暂停");
    expect(root).toHaveTextContent("隐藏译文");
    expect(root).toHaveTextContent("清除");

    clickText("暂停");

	    expect(actions.onPause).toHaveBeenCalledTimes(1);
	  });

	  it("renders a start action while idle", () => {
	    const actions = {
	      onStart: vi.fn(),
	      onPause: vi.fn(),
	      onResume: vi.fn(),
	      onClear: vi.fn(),
	      onRetry: vi.fn(),
	      onToggleHidden: vi.fn()
	    };
	    const toolbar = createToolbar(actions);

	    toolbar.update({
	      status: "idle",
	      total: 0,
	      translated: 0,
	      failed: 0,
	      hidden: false
	    });

	    const root = document.querySelector("[data-enzyme-toolbar='true']") as HTMLElement;
	    root.click();

	    expect(root).toHaveTextContent("待翻译");
	    expect(root).toHaveTextContent("翻译当前页");

	    clickText("翻译当前页");

	    expect(actions.onStart).toHaveBeenCalledTimes(1);
	  });

	  it("renders resume, retry, and hidden actions from current status", () => {
	    const actions = {
	      onStart: vi.fn(),
	      onPause: vi.fn(),
	      onResume: vi.fn(),
	      onClear: vi.fn(),
      onRetry: vi.fn(),
      onToggleHidden: vi.fn()
    };
    const toolbar = createToolbar(actions);

    toolbar.update({
      status: "paused",
      total: 5,
      translated: 2,
      failed: 1,
      hidden: true
    });

    const root = document.querySelector("[data-enzyme-toolbar='true']") as HTMLElement;
    root.click();

    expect(root).toHaveTextContent("已暂停");
    expect(root).toHaveTextContent("译文隐藏");
    expect(root).toHaveTextContent("继续");
    expect(root).toHaveTextContent("显示译文");
    expect(root).toHaveTextContent("重试");

    clickText("继续");
    clickText("显示译文");
    clickText("重试");

    expect(actions.onResume).toHaveBeenCalledTimes(1);
    expect(actions.onToggleHidden).toHaveBeenCalledTimes(1);
    expect(actions.onRetry).toHaveBeenCalledTimes(1);
  });

	  it("removes the toolbar", () => {
	    const toolbar = createToolbar({
	      onStart: vi.fn(),
	      onPause: vi.fn(),
	      onResume: vi.fn(),
      onClear: vi.fn(),
      onRetry: vi.fn(),
      onToggleHidden: vi.fn()
    });

    toolbar.remove();

    expect(document.querySelector("[data-enzyme-toolbar='true']")).toBeNull();
  });
});
