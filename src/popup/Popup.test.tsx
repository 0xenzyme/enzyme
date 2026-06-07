import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RuntimeStatus } from "../shared/types";
import { Popup } from "./Popup";

interface PromiseMock {
  mockResolvedValue(value: unknown): PromiseMock;
  mockResolvedValueOnce(value: unknown): PromiseMock;
  mockRejectedValue(error: unknown): PromiseMock;
}

function asPromiseMock(spy: unknown): PromiseMock {
  return spy as PromiseMock;
}

function runningStatus(): RuntimeStatus {
  return {
    status: "running",
    total: 4,
    translated: 2,
    failed: 0,
    hidden: false
  };
}

describe("Popup", () => {
  beforeEach(() => {
    asPromiseMock(vi.spyOn(chrome.tabs, "query")).mockResolvedValue([
      { id: 42 } as chrome.tabs.Tab
    ]);
    asPromiseMock(vi.spyOn(chrome.tabs, "sendMessage")).mockRejectedValue(
      new Error("not injected")
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("starts translation from the popup", async () => {
    const sendMessage = vi.spyOn(chrome.runtime, "sendMessage");
    asPromiseMock(sendMessage).mockResolvedValue({ ok: true });
    asPromiseMock(chrome.tabs.sendMessage).mockResolvedValue({ ok: true, status: runningStatus() });

    render(<Popup />);

    await userEvent.click(screen.getByRole("button", { name: "翻译当前页" }));

    expect(sendMessage).toHaveBeenCalledWith({ type: "ENZYME_START_ACTIVE_TAB" });
    await waitFor(() => {
      expect(screen.getByText("翻译中 2/4")).toBeInTheDocument();
    });
  });

  it("shows compact controls for the current content script", async () => {
    asPromiseMock(chrome.tabs.sendMessage)
      .mockResolvedValueOnce({ ok: true, status: runningStatus() })
      .mockResolvedValueOnce({
        ok: true,
        status: { ...runningStatus(), status: "paused" }
      });

    render(<Popup />);

    await screen.findByText("翻译中 2/4");
    await userEvent.click(screen.getByRole("button", { name: "暂停" }));

    expect(chrome.tabs.sendMessage).toHaveBeenLastCalledWith(42, {
      type: "ENZYME_PAUSE_TRANSLATION"
    });
    await waitFor(() => {
      expect(screen.getByText("已暂停 2/4")).toBeInTheDocument();
    });
  });

  it("tolerates pages without an injected content script", async () => {
    render(<Popup />);

    expect(await screen.findByText("当前页未连接")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "暂停" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "清除译文" })).toBeDisabled();
  });

  it("opens the options page", async () => {
    const openOptionsPage = vi.spyOn(chrome.runtime, "openOptionsPage");
    render(<Popup />);

    await userEvent.click(screen.getByRole("button", { name: "打开设置" }));

    expect(openOptionsPage).toHaveBeenCalledTimes(1);
  });
});
