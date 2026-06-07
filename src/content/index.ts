import type { ContentRequest } from "../shared/types";
import { createContentRuntime, type ContentRuntime } from "./runtime";

declare global {
  interface Window {
    __enzymeImmersiveTranslatorRuntime?: ContentRuntime;
    __enzymeImmersiveTranslatorListenerInstalled?: boolean;
  }
}

function sendError(sendResponse: (response?: unknown) => void, error: unknown): void {
  sendResponse({
    ok: false,
    error: error instanceof Error ? error.message : "unknown-content-error"
  });
}

if (!window.__enzymeImmersiveTranslatorRuntime) {
  window.__enzymeImmersiveTranslatorRuntime = createContentRuntime();
}

if (!window.__enzymeImmersiveTranslatorListenerInstalled) {
  window.__enzymeImmersiveTranslatorListenerInstalled = true;

  chrome.runtime.onMessage.addListener((message: ContentRequest, _sender, sendResponse) => {
    const runtime = window.__enzymeImmersiveTranslatorRuntime;
    if (!runtime) {
      sendResponse({ ok: false, error: "runtime-not-ready" });
      return false;
    }

    switch (message.type) {
      case "ENZYME_START_TRANSLATION":
        void runtime
          .start()
          .then(() => sendResponse({ ok: true, status: runtime.status() }))
          .catch((error: unknown) => sendError(sendResponse, error));
        return true;

      case "ENZYME_PAUSE_TRANSLATION":
        runtime.pause();
        sendResponse({ ok: true, status: runtime.status() });
        return false;

      case "ENZYME_RESUME_TRANSLATION":
        runtime.resume();
        sendResponse({ ok: true, status: runtime.status() });
        return false;

      case "ENZYME_CLEAR_TRANSLATIONS":
        runtime.clear();
        sendResponse({ ok: true, status: runtime.status() });
        return false;

      case "ENZYME_RETRY_FAILED":
        void runtime
          .retryFailed()
          .then(() => sendResponse({ ok: true, status: runtime.status() }))
          .catch((error: unknown) => sendError(sendResponse, error));
        return true;

      case "ENZYME_GET_STATUS":
        sendResponse({ ok: true, status: runtime.status() });
        return false;
    }
  });
}
