import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RuntimeStatus, TranslatorProfile, TranslatorSettings } from "../shared/types";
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

function profile(overrides: Partial<TranslatorProfile> = {}): TranslatorProfile {
  return {
    id: "profile-openai",
    name: "OpenAI",
    providerType: "openai-compatible",
    presetId: "openai",
    baseURL: "https://api.openai.com/v1",
    model: "gpt-4.1-mini",
    apiKey: "sk-test",
    note: "",
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  };
}

async function saveSettings(settings: TranslatorSettings): Promise<void> {
  await chrome.storage.local.set({ settings });
}

describe("Popup", () => {
  beforeEach(async () => {
    await chrome.storage.local.clear();
    await saveSettings({
      profiles: [profile()],
      activeProfileId: "profile-openai"
    });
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

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "翻译当前页" })).toBeEnabled();
    });
    await userEvent.click(screen.getByRole("button", { name: "翻译当前页" }));

    expect(sendMessage).toHaveBeenCalledWith({ type: "ENZYME_START_ACTIVE_TAB" });
    await waitFor(() => {
      expect(screen.getByText("翻译中 2/4")).toBeInTheDocument();
    });
  });

  it("switches the active profile from the popup", async () => {
    await saveSettings({
      profiles: [
        profile(),
        profile({
          id: "profile-deepl",
          name: "DeepL",
          providerType: "deepl",
          presetId: "deepl-pro",
          baseURL: "https://api.deepl.com/v2/translate",
          model: "",
          apiKey: "deepl-key"
        }),
        profile({
          id: "profile-deeplx",
          name: "Local DeepLX",
          providerType: "deeplx",
          presetId: "deeplx",
          baseURL: "http://127.0.0.1:1188/translate",
          model: "",
          apiKey: ""
        })
      ],
      activeProfileId: "profile-openai"
    });

    render(<Popup />);

    const select = await screen.findByLabelText("当前配置");
    await waitFor(() => {
      expect(select).toHaveValue("profile-openai");
    });
    expect(screen.getByRole("option", { name: "Local DeepLX · DeepLX" })).toBeInTheDocument();
    await userEvent.selectOptions(select, "profile-deepl");

    await waitFor(async () => {
      const stored = (await chrome.storage.local.get("settings")).settings as TranslatorSettings;
      expect(stored.activeProfileId).toBe("profile-deepl");
    });
    expect(screen.getByRole("status")).toHaveTextContent("已切换到 DeepL。");
  });

  it("disables translation when no provider profile exists", async () => {
    await chrome.storage.local.clear();

    render(<Popup />);

    expect(await screen.findByText("未配置")).toBeInTheDocument();
    expect(screen.getByLabelText("当前配置")).toBeDisabled();
    expect(screen.getByRole("button", { name: "翻译当前页" })).toBeDisabled();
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

  it("shows the extension version", async () => {
    render(<Popup />);

    expect(await screen.findByText("v0.1.7")).toBeInTheDocument();
  });
});
