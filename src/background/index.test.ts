import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BackgroundRequest } from "../shared/types";

type MessageListener = (
  message: BackgroundRequest,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void
) => boolean | undefined;

const originalChrome = globalThis.chrome;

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
});
