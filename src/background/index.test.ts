import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BackgroundRequest, TranslatorProfile, TranslatorSettings } from "../shared/types";

type MessageListener = (
  message: BackgroundRequest,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void
) => boolean | undefined;

const originalChrome = globalThis.chrome;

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

describe("background message routing", () => {
  let listener: MessageListener | undefined;
  let executeScript: ReturnType<typeof vi.fn>;
  let sendMessage: ReturnType<typeof vi.fn>;
  let query: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.resetModules();
    await chrome.storage.local.clear();
    listener = undefined;
    executeScript = vi.fn(async () => []);
    sendMessage = vi.fn(async () => undefined);
    query = vi.fn(async () => [{ id: 123 }]);

    Object.defineProperty(globalThis, "chrome", {
      configurable: true,
      value: {
        storage: chrome.storage,
        runtime: {
          onMessage: {
            addListener: vi.fn((registered: MessageListener) => {
              listener = registered;
            })
          }
        },
        tabs: { query, sendMessage },
        scripting: { executeScript }
      }
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "chrome", {
      configurable: true,
      value: originalChrome
    });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function importBackground(): Promise<MessageListener> {
    await import("./index");
    if (!listener) throw new Error("background listener was not registered");
    return listener;
  }

  async function dispatch(message: BackgroundRequest): Promise<unknown> {
    const registered = await importBackground();
    return new Promise((resolve) => {
      const keepsChannelOpen = registered(message, {}, resolve);
      expect(keepsChannelOpen).toBe(true);
    });
  }

  it("injects the content script and starts translation for the active tab", async () => {
    await expect(dispatch({ type: "ENZYME_START_ACTIVE_TAB" })).resolves.toEqual({ ok: true });

    expect(executeScript).toHaveBeenCalledWith({
      target: { tabId: 123 },
      files: ["assets/content.js"]
    });
    expect(sendMessage).toHaveBeenCalledWith(123, { type: "ENZYME_START_TRANSLATION" });
  });

  it("returns missing-config errors without calling the provider", async () => {
    await expect(
      dispatch({
        type: "ENZYME_TRANSLATE_BATCH",
        payload: {
          pageUrl: "https://example.com/a",
          items: [{ id: "block-1", sourceText: "Hello" }]
        }
      })
    ).resolves.toEqual({
      ok: true,
      results: [
        {
          id: "block-1",
          sourceText: "Hello",
          error: "missing-config",
          fromCache: false
        }
      ]
    });
  });

  it("translates with the active profile and writes provider-specific cache entries", async () => {
    await saveSettings({
      profiles: [profile()],
      activeProfileId: "profile-openai"
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        text: async () =>
          JSON.stringify({
            choices: [{ message: { content: "{\"translations\":[\"你好\"]}" } }]
          })
      }))
    );

    await expect(
      dispatch({
        type: "ENZYME_TRANSLATE_BATCH",
        payload: {
          pageUrl: "https://example.com/a",
          items: [{ id: "block-1", sourceText: "Hello" }]
        }
      })
    ).resolves.toEqual({
      ok: true,
      results: [
        {
          id: "block-1",
          sourceText: "Hello",
          translatedText: "你好",
          fromCache: false
        }
      ]
    });

    expect(fetch).toHaveBeenCalledWith(
      "https://api.openai.com/v1/chat/completions",
      expect.any(Object)
    );

    const stored = await chrome.storage.local.get(null);
    const cacheEntries = Object.entries(stored).filter(([key]) => key.startsWith("cache:"));
    expect(cacheEntries).toHaveLength(1);
    expect(cacheEntries[0]?.[1]).toMatchObject({
      translatedText: "你好",
      providerKey: "openai-compatible:profile-openai:gpt-4.1-mini"
    });
  });

  it("translates with a DeepLX profile that does not require an apiKey", async () => {
    await saveSettings({
      profiles: [
        profile({
          id: "profile-deeplx",
          name: "DeepLX",
          providerType: "deeplx",
          presetId: "deeplx",
          baseURL: "http://127.0.0.1:1188/translate",
          model: "",
          apiKey: ""
        })
      ],
      activeProfileId: "profile-deeplx"
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            code: 200,
            data: "你好"
          })
      }))
    );

    await expect(
      dispatch({
        type: "ENZYME_TRANSLATE_BATCH",
        payload: {
          pageUrl: "https://example.com/a",
          items: [{ id: "block-1", sourceText: "Hello" }]
        }
      })
    ).resolves.toEqual({
      ok: true,
      results: [
        {
          id: "block-1",
          sourceText: "Hello",
          translatedText: "你好",
          fromCache: false
        }
      ]
    });

    expect(fetch).toHaveBeenCalledWith(
      "http://127.0.0.1:1188/translate",
      expect.objectContaining({
        body: JSON.stringify({
          text: "Hello",
          source_lang: "auto",
          target_lang: "ZH"
        })
      })
    );
  });

  it("tests a provider profile and returns diagnostic request details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 404,
        text: async () => "<html>not found</html>"
      }))
    );

    await expect(
      dispatch({
        type: "ENZYME_TEST_PROVIDER",
        payload: { profile: profile() }
      })
    ).resolves.toEqual({
      ok: true,
      result: {
        ok: false,
        requestURL: "https://api.openai.com/v1/chat/completions",
        status: 404,
        error: "Provider request failed: 404 <html>not found</html>",
        responseBody: "<html>not found</html>"
      }
    });
  });
});
