import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cacheStorageKey } from "../shared/storage";
import type { TranslatorProfile, TranslatorSettings } from "../shared/types";
import { Options } from "./Options";

interface PromiseMock {
  mockResolvedValue(value: unknown): PromiseMock;
}

function asPromiseMock(spy: unknown): PromiseMock {
  return spy as PromiseMock;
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

async function waitForSettingsForm(): Promise<HTMLInputElement> {
  const baseURLInput = screen.getByLabelText("baseURL") as HTMLInputElement;
  await waitFor(() => {
    expect(baseURLInput).toBeEnabled();
  });
  return baseURLInput;
}

describe("Options", () => {
  beforeEach(async () => {
    await chrome.storage.local.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("applies provider presets and saves the profile as active", async () => {
    const permissionSpy = vi.spyOn(chrome.permissions, "request");
    asPromiseMock(permissionSpy).mockResolvedValue(true);
    render(<Options />);

    await waitForSettingsForm();
    await userEvent.click(screen.getByRole("button", { name: "GLM" }));

    expect(screen.getByLabelText("配置名称")).toHaveValue("GLM");
    expect(screen.getByLabelText("baseURL")).toHaveValue("https://api.z.ai/api/paas/v4/");
    expect(screen.getByLabelText("model")).toHaveValue("glm-4.6");

    await userEvent.type(screen.getByLabelText("apiKey"), "glm-key");
    await userEvent.click(screen.getByRole("button", { name: "保存并设为当前" }));

    await waitFor(() => {
      expect(permissionSpy).toHaveBeenCalledWith({ origins: ["https://api.z.ai/*"] });
    });
    const stored = (await chrome.storage.local.get("settings")).settings as TranslatorSettings;
    expect(stored.activeProfileId).toBe(stored.profiles[0]?.id);
    expect(stored.profiles[0]).toMatchObject({
      name: "GLM",
      providerType: "openai-compatible",
      presetId: "glm",
      baseURL: "https://api.z.ai/api/paas/v4/",
      model: "glm-4.6",
      apiKey: "glm-key"
    });
    expect(screen.getByRole("status")).toHaveTextContent("配置已保存并设为当前。");
  });

  it("supports DeepL presets without a model field", async () => {
    const permissionSpy = vi.spyOn(chrome.permissions, "request");
    asPromiseMock(permissionSpy).mockResolvedValue(true);
    render(<Options />);

    await waitForSettingsForm();
    await userEvent.click(screen.getByRole("button", { name: "DeepL Free" }));

    expect(screen.getByLabelText("配置名称")).toHaveValue("DeepL Free");
    expect(screen.getByLabelText("baseURL")).toHaveValue(
      "https://api-free.deepl.com/v2/translate"
    );
    expect(screen.queryByLabelText("model")).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("apiKey"), "deepl-key");
    await userEvent.click(screen.getByRole("button", { name: "保存配置" }));

    await waitFor(() => {
      expect(permissionSpy).toHaveBeenCalledWith({ origins: ["https://api-free.deepl.com/*"] });
    });
    const stored = (await chrome.storage.local.get("settings")).settings as TranslatorSettings;
    expect(stored.profiles[0]).toMatchObject({
      name: "DeepL Free",
      providerType: "deepl",
      presetId: "deepl-free",
      baseURL: "https://api-free.deepl.com/v2/translate",
      model: "",
      apiKey: "deepl-key"
    });
  });

  it("supports DeepLX presets without model or apiKey fields", async () => {
    const permissionSpy = vi.spyOn(chrome.permissions, "request");
    asPromiseMock(permissionSpy).mockResolvedValue(true);
    render(<Options />);

    await waitForSettingsForm();
    await userEvent.click(screen.getByRole("button", { name: "DeepLX" }));

    expect(screen.getByLabelText("配置名称")).toHaveValue("DeepLX");
    expect(screen.getByLabelText("baseURL")).toHaveValue("http://127.0.0.1:1188/translate");
    expect(screen.queryByLabelText("model")).not.toBeInTheDocument();
    expect(screen.getByLabelText("apiKey")).toHaveAttribute(
      "placeholder",
      "可选：DeepLX access token"
    );

    await userEvent.click(screen.getByRole("button", { name: "保存配置" }));

    await waitFor(() => {
      expect(permissionSpy).toHaveBeenCalledWith({ origins: ["http://127.0.0.1:1188/*"] });
    });
    const stored = (await chrome.storage.local.get("settings")).settings as TranslatorSettings;
    expect(stored.profiles[0]).toMatchObject({
      name: "DeepLX",
      providerType: "deeplx",
      presetId: "deeplx",
      baseURL: "http://127.0.0.1:1188/translate",
      model: "",
      apiKey: ""
    });
  });

  it("switches between saved profiles", async () => {
    await chrome.storage.local.set({
      settings: {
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
          })
        ],
        activeProfileId: "profile-openai"
      } satisfies TranslatorSettings
    });

    render(<Options />);

    await waitForSettingsForm();
    await userEvent.click(screen.getByRole("button", { name: /DeepL DeepL API/ }));
    await userEvent.click(screen.getByRole("button", { name: "设为当前" }));

    await waitFor(async () => {
      const stored = (await chrome.storage.local.get("settings")).settings as TranslatorSettings;
      expect(stored.activeProfileId).toBe("profile-deepl");
    });
    expect(screen.getByRole("status")).toHaveTextContent("当前配置已切换。");
  });

  it("does not save when provider host permission is denied", async () => {
    asPromiseMock(vi.spyOn(chrome.permissions, "request")).mockResolvedValue(false);
    render(<Options />);

    await waitForSettingsForm();
    await userEvent.type(screen.getByLabelText("apiKey"), "sk-test");
    await userEvent.click(screen.getByRole("button", { name: "保存配置" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("未授予 provider 访问权限。");
    });
    expect(await chrome.storage.local.get("settings")).toEqual({ settings: undefined });
  });

  it("tests the current draft provider and shows diagnostic request details", async () => {
    const permissionSpy = vi.spyOn(chrome.permissions, "request");
    const sendMessageSpy = vi.spyOn(chrome.runtime, "sendMessage");
    asPromiseMock(permissionSpy).mockResolvedValue(true);
    asPromiseMock(sendMessageSpy).mockResolvedValue({
      ok: true,
      result: {
        ok: false,
        requestURL: "https://api.moonshot.ai/v1/chat/completions",
        status: 404,
        responseBody: "not found"
      }
    });
    render(<Options />);

    await waitForSettingsForm();
    await userEvent.type(screen.getByLabelText("apiKey"), "kimi-key");
    await userEvent.click(screen.getByRole("button", { name: "测试连接" }));

    await waitFor(() => {
      expect(permissionSpy).toHaveBeenCalledWith({ origins: ["https://api.moonshot.ai/*"] });
    });
    expect(sendMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "ENZYME_TEST_PROVIDER",
        payload: {
          profile: expect.objectContaining({
            baseURL: "https://api.moonshot.ai/v1",
            model: "kimi-k2.6",
            apiKey: "kimi-key"
          })
        }
      })
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "测试失败：https://api.moonshot.ai/v1/chat/completions，HTTP 404，not found"
    );
  });

  it("clears the translation cache", async () => {
    const settings: TranslatorSettings = {
      profiles: [profile()],
      activeProfileId: "profile-openai"
    };
    await chrome.storage.local.set({
      [cacheStorageKey("a")]: "one",
      settings
    });

    render(<Options />);
    await waitForSettingsForm();
    await userEvent.click(screen.getByRole("button", { name: "清除缓存" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("缓存已清除。");
    });
    expect(await chrome.storage.local.get(null)).toEqual({ settings });
  });

  it("shows the extension version", async () => {
    render(<Options />);

    expect(await screen.findByText("v0.1.5")).toBeInTheDocument();
  });
});
