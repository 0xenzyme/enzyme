import { afterEach, describe, expect, it, vi } from "vitest";
import type { TranslationBatchItem } from "../shared/types";
import { createContentRuntime } from "./runtime";

function paragraph(): string {
  return "This is a long readable paragraph with enough words to translate from English into Chinese for this browser extension.";
}

function clickText(text: string): void {
  const element = Array.from(document.querySelectorAll("button, [role='button']")).find(
    (node) => node.textContent === text
  );

  if (!(element instanceof HTMLElement)) {
    throw new Error(`Could not find clickable text: ${text}`);
  }

  element.click();
}

interface TranslateMessage {
  payload: {
    items: TranslationBatchItem[];
  };
}

function translatedResponse(translatedText: string) {
  return async (message: TranslateMessage) => ({
    ok: true,
    results: message.payload.items.map((item) => ({
      id: item.id,
      sourceText: item.sourceText,
      translatedText,
      fromCache: false
    }))
  });
}

function errorResponse(error: string) {
  return async (message: TranslateMessage) => ({
    ok: true,
    results: message.payload.items.map((item) => ({
      id: item.id,
      sourceText: item.sourceText,
      error,
      fromCache: false
    }))
  });
}

function mockSendMessage(handler: (message: TranslateMessage) => Promise<unknown>) {
  const mock = vi.spyOn(chrome.runtime, "sendMessage");
  mock.mockImplementation(((message: unknown) =>
    handler(message as TranslateMessage)) as Parameters<typeof mock.mockImplementation>[0]);
  return mock;
}

describe("createContentRuntime", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("starts, scans blocks, and renders translated text", async () => {
    document.body.innerHTML = `<article><p>${paragraph()}</p></article>`;
    const sendMessage = mockSendMessage(translatedResponse("这是一段中文译文。"));

    const runtime = createContentRuntime({ observeViewport: false });
    await runtime.start();

    expect(sendMessage).toHaveBeenCalledWith({
      type: "ENZYME_TRANSLATE_BATCH",
      payload: {
        pageUrl: window.location.href,
        items: [{ id: expect.any(String), sourceText: paragraph() }]
      }
    });
    expect(document.body).toHaveTextContent("这是一段中文译文。");
    expect(runtime.status()).toMatchObject({
      status: "complete",
      total: 1,
      translated: 1,
      failed: 0
    });
  });

  it("clears translations and can translate the same block again", async () => {
    document.body.innerHTML = `<article><p>${paragraph()}</p></article>`;
    const sendMessage = mockSendMessage(translatedResponse("第一次译文。"));
    sendMessage.mockImplementationOnce(((message: unknown) =>
      translatedResponse("第一次译文。")(message as TranslateMessage)) as Parameters<
      typeof sendMessage.mockImplementationOnce
    >[0]);
    sendMessage.mockImplementationOnce(((message: unknown) =>
      translatedResponse("第二次译文。")(message as TranslateMessage)) as Parameters<
      typeof sendMessage.mockImplementationOnce
    >[0]);

    const runtime = createContentRuntime({ observeViewport: false });
    await runtime.start();
    expect(document.body).toHaveTextContent("第一次译文。");

    runtime.clear();
    expect(document.body).not.toHaveTextContent("第一次译文。");

    await runtime.start();
    expect(document.body).toHaveTextContent("第二次译文。");
  });

  it("wires toolbar hidden toggle to translation visibility", async () => {
    document.body.innerHTML = `<article><p>${paragraph()}</p></article>`;
    mockSendMessage(translatedResponse("可隐藏译文。"));

    const runtime = createContentRuntime({ observeViewport: false });
    await runtime.start();

    const translation = document.querySelector("[data-enzyme-translation='true']");
    expect(translation).toBeInstanceOf(HTMLElement);
    expect(translation).not.toHaveAttribute("hidden");

    (document.querySelector("[data-enzyme-toolbar='true']") as HTMLElement).click();
    clickText("隐藏译文");

    expect(translation).toHaveAttribute("hidden");
    expect(runtime.status().hidden).toBe(true);

    clickText("显示译文");

    expect(translation).not.toHaveAttribute("hidden");
    expect(runtime.status().hidden).toBe(false);
  });

  it("retries failed items", async () => {
    document.body.innerHTML = `<article><p>${paragraph()}</p></article>`;
    const sendMessage = mockSendMessage(errorResponse("Provider failed"));
    sendMessage.mockImplementationOnce(((message: unknown) =>
      errorResponse("Provider failed")(message as TranslateMessage)) as Parameters<
      typeof sendMessage.mockImplementationOnce
    >[0]);
    sendMessage.mockImplementationOnce(((message: unknown) =>
      translatedResponse("重试后的译文。")(message as TranslateMessage)) as Parameters<
      typeof sendMessage.mockImplementationOnce
    >[0]);

    const runtime = createContentRuntime({ observeViewport: false });
    await runtime.start();

    expect(document.body).toHaveTextContent("翻译失败：Provider failed");
    expect(runtime.status().status).toBe("partial-failure");

    await runtime.retryFailed();

    expect(document.body).toHaveTextContent("重试后的译文。");
    expect(runtime.status()).toMatchObject({
      status: "complete",
      translated: 1,
      failed: 0
    });
  });
});
