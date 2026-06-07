import { hashText } from "../shared/hash";
import { cacheStorageKey } from "../shared/storage";
import type { TARGET_LANGUAGE, TranslationCacheEntry } from "../shared/types";

export function translationCacheKey(input: {
  pageUrl: string;
  sourceText: string;
  targetLang: typeof TARGET_LANGUAGE;
  model: string;
}): string {
  return `${encodeURIComponent(input.pageUrl)}:${hashText(input.sourceText)}:${input.targetLang}:${input.model}`;
}

export async function getCachedTranslation(
  key: string
): Promise<TranslationCacheEntry | undefined> {
  const storageKey = cacheStorageKey(key);
  const result = await chrome.storage.local.get(storageKey);
  return result[storageKey] as TranslationCacheEntry | undefined;
}

export async function putCachedTranslation(entry: TranslationCacheEntry): Promise<void> {
  await chrome.storage.local.set({ [cacheStorageKey(entry.key)]: entry });
}
