import { getCachedTranslation, putCachedTranslation, translationCacheKey } from "./cache";
import { translateWithOpenAICompatible } from "./provider";
import { hashText } from "../shared/hash";
import { clearTranslationCache, getTranslatorSettings } from "../shared/storage";
import {
  TARGET_LANGUAGE,
  type BackgroundRequest,
  type TranslationBatchResult
} from "../shared/types";

type TranslationBatchPayload = Extract<
  BackgroundRequest,
  { type: "ENZYME_TRANSLATE_BATCH" }
>["payload"];
type ActiveTab = chrome.tabs.Tab & { id: number };

async function activeTab(): Promise<ActiveTab> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (typeof tab?.id !== "number") throw new Error("No active tab is available");
  return tab as ActiveTab;
}

async function startActiveTab(): Promise<void> {
  const tab = await activeTab();
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: ["assets/content.js"]
  });
  await chrome.tabs.sendMessage(tab.id, { type: "ENZYME_START_TRANSLATION" });
}

async function cachedResult(
  payload: TranslationBatchPayload,
  item: TranslationBatchPayload["items"][number],
  model: string
): Promise<TranslationBatchResult | undefined> {
  const key = translationCacheKey({
    pageUrl: payload.pageUrl,
    sourceText: item.sourceText,
    targetLang: TARGET_LANGUAGE,
    model
  });
  const cached = await getCachedTranslation(key);

  if (!cached) return undefined;

  return {
    id: item.id,
    sourceText: item.sourceText,
    translatedText: cached.translatedText,
    fromCache: true
  };
}

async function translateBatch(payload: TranslationBatchPayload): Promise<TranslationBatchResult[]> {
  const settings = await getTranslatorSettings();
  if (!settings.baseURL || !settings.model || !settings.apiKey) {
    return payload.items.map((item) => ({
      id: item.id,
      sourceText: item.sourceText,
      error: "missing-config",
      fromCache: false
    }));
  }

  const results = new Map<string, TranslationBatchResult>();
  const misses: TranslationBatchPayload["items"] = [];

  for (const item of payload.items) {
    const cached = await cachedResult(payload, item, settings.model);
    if (cached) {
      results.set(item.id, cached);
    } else {
      misses.push(item);
    }
  }

  if (misses.length > 0) {
    try {
      const translated = await translateWithOpenAICompatible(
        settings,
        misses.map((item) => item.sourceText)
      );

      await Promise.all(
        misses.map(async (item, index) => {
          const translatedText = translated[index];
          const key = translationCacheKey({
            pageUrl: payload.pageUrl,
            sourceText: item.sourceText,
            targetLang: TARGET_LANGUAGE,
            model: settings.model
          });

          await putCachedTranslation({
            key,
            pageUrl: payload.pageUrl,
            sourceHash: hashText(item.sourceText),
            sourceText: item.sourceText,
            translatedText,
            targetLang: TARGET_LANGUAGE,
            model: settings.model,
            createdAt: Date.now()
          });

          results.set(item.id, {
            id: item.id,
            sourceText: item.sourceText,
            translatedText,
            fromCache: false
          });
        })
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown-provider-error";
      for (const item of misses) {
        results.set(item.id, {
          id: item.id,
          sourceText: item.sourceText,
          error: message,
          fromCache: false
        });
      }
    }
  }

  return payload.items.map(
    (item) =>
      results.get(item.id) ?? {
        id: item.id,
        sourceText: item.sourceText,
        error: "missing-translation-result",
        fromCache: false
      }
  );
}

chrome.runtime.onMessage.addListener((message: BackgroundRequest, _sender, sendResponse) => {
  void (async () => {
    if (message.type === "ENZYME_START_ACTIVE_TAB") {
      await startActiveTab();
      sendResponse({ ok: true });
      return;
    }

    if (message.type === "ENZYME_TRANSLATE_BATCH") {
      sendResponse({ ok: true, results: await translateBatch(message.payload) });
      return;
    }

    if (message.type === "ENZYME_CLEAR_CACHE") {
      await clearTranslationCache();
      sendResponse({ ok: true });
    }
  })().catch((error) => {
    sendResponse({ ok: false, error: error instanceof Error ? error.message : "unknown-error" });
  });

  return true;
});
