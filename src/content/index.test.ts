import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContentRequest, RuntimeStatus } from "../shared/types";
import type { ContentRuntime } from "./runtime";

type ContentMessageHandler = (
  message: ContentRequest,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void
) => boolean | undefined;

function clearWindowRuntime(): void {
  delete window.__enzymeImmersiveTranslatorRuntime;
  delete window.__enzymeImmersiveTranslatorListenerInstalled;
}

function idleStatus(): RuntimeStatus {
  return {
    status: "idle",
    total: 0,
    translated: 0,
    failed: 0,
    hidden: false
  };
}

describe("content script entrypoint", () => {
  let listener: ContentMessageHandler | undefined;

  beforeEach(() => {
    vi.resetModules();
    clearWindowRuntime();
    listener = undefined;
    vi.spyOn(chrome.runtime.onMessage, "addListener").mockImplementation((callback) => {
      listener = callback as ContentMessageHandler;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearWindowRuntime();
    document.body.innerHTML = "";
  });

  it("creates one runtime and one listener across duplicate injection", async () => {
    const addListener = vi.mocked(chrome.runtime.onMessage.addListener);

    await import("./index");
    const firstRuntime = window.__enzymeImmersiveTranslatorRuntime;

    vi.resetModules();
    await import("./index");

    expect(firstRuntime).toBeDefined();
    expect(window.__enzymeImmersiveTranslatorRuntime).toBe(firstRuntime);
    expect(addListener).toHaveBeenCalledTimes(1);
  });

  it("routes content control messages", async () => {
    await import("./index");

    const runtime = {
      start: vi.fn().mockResolvedValue(undefined),
      pause: vi.fn(),
      resume: vi.fn(),
      clear: vi.fn(),
      retryFailed: vi.fn().mockResolvedValue(undefined),
      toggleHidden: vi.fn(),
      dispose: vi.fn(),
      status: vi.fn(idleStatus)
    } satisfies ContentRuntime;
    window.__enzymeImmersiveTranslatorRuntime = runtime;

    const sender = {} as chrome.runtime.MessageSender;
    const sendResponse = vi.fn();

    expect(listener?.({ type: "ENZYME_PAUSE_TRANSLATION" }, sender, sendResponse)).toBe(false);
    expect(runtime.pause).toHaveBeenCalledTimes(1);
    expect(sendResponse).toHaveBeenLastCalledWith({ ok: true, status: runtime.status() });

    expect(listener?.({ type: "ENZYME_RESUME_TRANSLATION" }, sender, sendResponse)).toBe(false);
    expect(runtime.resume).toHaveBeenCalledTimes(1);

    expect(listener?.({ type: "ENZYME_CLEAR_TRANSLATIONS" }, sender, sendResponse)).toBe(false);
    expect(runtime.clear).toHaveBeenCalledTimes(1);

    expect(listener?.({ type: "ENZYME_GET_STATUS" }, sender, sendResponse)).toBe(false);
    expect(sendResponse).toHaveBeenLastCalledWith({ ok: true, status: runtime.status() });

    expect(listener?.({ type: "ENZYME_START_TRANSLATION" }, sender, sendResponse)).toBe(true);
    await Promise.resolve();
    expect(runtime.start).toHaveBeenCalledTimes(1);

    expect(listener?.({ type: "ENZYME_RETRY_FAILED" }, sender, sendResponse)).toBe(true);
    await Promise.resolve();
    expect(runtime.retryFailed).toHaveBeenCalledTimes(1);
  });
});
