import { useEffect, useState } from "react";
import type { BackgroundRequest, ContentRequest, RuntimeStatus } from "../shared/types";
import "./Popup.css";

interface ContentResponse {
  ok?: boolean;
  status?: RuntimeStatus;
  error?: string;
}

interface BackgroundResponse {
  ok?: boolean;
  error?: string;
}

type Tone = "neutral" | "success" | "warning" | "error";

interface Notice {
  tone: Tone;
  text: string;
}

const STATUS_TEXT: Record<RuntimeStatus["status"], string> = {
  idle: "待翻译",
  "missing-config": "未配置",
  running: "翻译中",
  paused: "已暂停",
  complete: "已完成",
  "partial-failure": "部分失败"
};

function describeStatus(status: RuntimeStatus | null): string {
  if (!status) return "当前页未连接";

  const count = status.total > 0 ? ` ${status.translated}/${status.total}` : "";
  const failed = status.failed > 0 ? `，失败 ${status.failed}` : "";
  const hidden = status.hidden ? "，译文隐藏" : "";

  return `${STATUS_TEXT[status.status]}${count}${failed}${hidden}`;
}

function isPauseAvailable(status: RuntimeStatus | null): boolean {
  return status?.status === "running";
}

function isResumeAvailable(status: RuntimeStatus | null): boolean {
  return status?.status === "paused";
}

async function activeTabId(): Promise<number> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (typeof tab?.id !== "number") throw new Error("no-active-tab");
  return tab.id;
}

async function sendContentMessage(message: ContentRequest): Promise<ContentResponse> {
  const tabId = await activeTabId();
  return (await chrome.tabs.sendMessage(tabId, message)) as ContentResponse;
}

export function Popup() {
  const [status, setStatus] = useState<RuntimeStatus | null>(null);
  const [notice, setNotice] = useState<Notice>({
    tone: "neutral",
    text: "点击翻译当前页开始。"
  });
  const [busyAction, setBusyAction] = useState<string | null>(null);

  async function refreshStatus(quiet = false): Promise<RuntimeStatus | null> {
    try {
      const response = await sendContentMessage({ type: "ENZYME_GET_STATUS" });
      if (response.ok === false) throw new Error(response.error ?? "status-error");
      const nextStatus = response.status ?? null;
      setStatus(nextStatus);
      if (!quiet) setNotice({ tone: "neutral", text: "状态已更新。" });
      return nextStatus;
    } catch {
      setStatus(null);
      if (!quiet) {
        setNotice({ tone: "warning", text: "当前页还没有启动翻译。" });
      }
      return null;
    }
  }

  useEffect(() => {
    void refreshStatus(true);
  }, []);

  async function runAction(actionId: string, action: () => Promise<void>): Promise<void> {
    setBusyAction(actionId);
    try {
      await action();
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error ? error.message : "操作失败。"
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function startTranslation(): Promise<void> {
    await runAction("start", async () => {
      const request = { type: "ENZYME_START_ACTIVE_TAB" } satisfies BackgroundRequest;
      const response = (await chrome.runtime.sendMessage(request)) as BackgroundResponse | undefined;
      if (response?.ok === false) throw new Error(response.error ?? "无法启动翻译。");

      const nextStatus = await refreshStatus(true);
      setNotice({
        tone: "success",
        text: nextStatus ? "已开始翻译当前页。" : "已发送启动请求。"
      });
    });
  }

  async function controlPage(message: ContentRequest, successText: string): Promise<void> {
    const response = await sendContentMessage(message);
    if (response.ok === false) throw new Error(response.error ?? "页面操作失败。");
    if (response.status) setStatus(response.status);
    setNotice({ tone: "success", text: successText });
  }

  async function pauseOrResume(): Promise<void> {
    const paused = status?.status === "paused";
    await runAction("pause-resume", async () => {
      await controlPage(
        { type: paused ? "ENZYME_RESUME_TRANSLATION" : "ENZYME_PAUSE_TRANSLATION" },
        paused ? "已继续翻译。" : "已暂停翻译。"
      );
    });
  }

  async function clearTranslations(): Promise<void> {
    await runAction("clear", async () => {
      await controlPage({ type: "ENZYME_CLEAR_TRANSLATIONS" }, "当前页译文已清除。");
    });
  }

  async function retryFailed(): Promise<void> {
    await runAction("retry", async () => {
      await controlPage({ type: "ENZYME_RETRY_FAILED" }, "已重试失败段落。");
    });
  }

  function openOptions(): void {
    chrome.runtime.openOptionsPage();
  }

  const hasConnectedPage = status !== null;
  const isBusy = busyAction !== null;
  const canPauseOrResume = isPauseAvailable(status) || isResumeAvailable(status);

  return (
    <main className="popup" aria-busy={isBusy}>
      <header className="popup__header">
        <div>
          <h1>沉浸式翻译</h1>
          <p>外文网页译成中文，译文显示在原文下方。</p>
        </div>
        <span className={`popup__status popup__status--${status?.status ?? "offline"}`}>
          {describeStatus(status)}
        </span>
      </header>

      <section className="popup__actions" aria-label="当前页操作">
        <button
          className="popup__button popup__button--primary"
          disabled={isBusy}
          type="button"
          onClick={() => void startTranslation()}
        >
          {busyAction === "start" ? "启动中..." : "翻译当前页"}
        </button>
        <button
          className="popup__button"
          disabled={isBusy || !hasConnectedPage || !canPauseOrResume}
          type="button"
          onClick={() => void pauseOrResume()}
        >
          {status?.status === "paused" ? "继续" : "暂停"}
        </button>
        <button
          className="popup__button"
          disabled={isBusy || !hasConnectedPage}
          type="button"
          onClick={() => void clearTranslations()}
        >
          清除译文
        </button>
        <button
          className="popup__button"
          disabled={isBusy || !hasConnectedPage || (status?.failed ?? 0) === 0}
          type="button"
          onClick={() => void retryFailed()}
        >
          重试失败
        </button>
      </section>

      <footer className="popup__footer">
        <p className={`popup__notice popup__notice--${notice.tone}`} role="status">
          {notice.text}
        </p>
        <button className="popup__link" type="button" onClick={openOptions}>
          打开设置
        </button>
      </footer>
    </main>
  );
}
