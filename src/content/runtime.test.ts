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

async function waitForBodyText(text: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (document.body.textContent?.includes(text)) return;
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  }

  throw new Error(`Timed out waiting for body text: ${text}`);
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
    vi.useRealTimers();
    document.body.innerHTML = "";
    window.history.replaceState({}, "", "/");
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

  it("starts translation from the idle toolbar action", async () => {
    document.body.innerHTML = `<article><p>${paragraph()}</p></article>`;
    mockSendMessage(translatedResponse("从悬浮窗启动。"));

    const runtime = createContentRuntime({ observeViewport: false });

    (document.querySelector("[data-enzyme-toolbar='true']") as HTMLElement).click();
    clickText("翻译当前页");
    await waitForBodyText("从悬浮窗启动。");

    expect(document.body).toHaveTextContent("从悬浮窗启动。");
    expect(runtime.status()).toMatchObject({
      status: "complete",
      total: 1,
      translated: 1
    });
  });

  it("resets counters when starting after a same-tab URL change", async () => {
    document.body.innerHTML = `<article><p>${paragraph()}</p></article>`;
    const sendMessage = mockSendMessage(translatedResponse("第一页译文。"));
    sendMessage.mockImplementationOnce(((message: unknown) =>
      translatedResponse("第一页译文。")(message as TranslateMessage)) as Parameters<
      typeof sendMessage.mockImplementationOnce
    >[0]);
    sendMessage.mockImplementationOnce(((message: unknown) =>
      translatedResponse("第二页译文。")(message as TranslateMessage)) as Parameters<
      typeof sendMessage.mockImplementationOnce
    >[0]);

    const runtime = createContentRuntime({ observeViewport: false });
    await runtime.start();
    expect(runtime.status()).toMatchObject({ total: 1, translated: 1 });

    window.history.pushState({}, "", "/second-page");
    document.body.innerHTML = `<article><p>${paragraph()} This sentence changes the second page enough.</p></article>`;

    await runtime.start();

    expect(runtime.status()).toMatchObject({
      status: "complete",
      total: 1,
      translated: 1,
      failed: 0
    });
    expect(sendMessage).toHaveBeenLastCalledWith({
      type: "ENZYME_TRANSLATE_BATCH",
      payload: {
        pageUrl: window.location.href,
        items: [
          {
            id: expect.any(String),
            sourceText: `${paragraph()} This sentence changes the second page enough.`
          }
        ]
      }
    });
  });

  it("resets toolbar counters automatically after a same-tab URL change", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = `<article><p>${paragraph()}</p></article>`;
    mockSendMessage(translatedResponse("第一页译文。"));

    const runtime = createContentRuntime({
      observeViewport: false,
      observeLocation: true,
      locationCheckIntervalMs: 25
    });
    await runtime.start();

    const root = document.querySelector("[data-enzyme-toolbar='true']") as HTMLElement;
    expect(root).toHaveTextContent("1/1");

    window.history.pushState({}, "", "/third-page");
    vi.advanceTimersByTime(25);
    await Promise.resolve();

    expect(runtime.status()).toMatchObject({
      status: "idle",
      total: 0,
      translated: 0,
      failed: 0
    });
    expect(root).toHaveTextContent("0/0");

    runtime.dispose();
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
