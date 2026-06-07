import type { TranslatorSettings } from "./types";

const SETTINGS_KEY = "settings";
const CACHE_PREFIX = "cache:";

export function cacheStorageKey(cacheKey: string): string {
  return `${CACHE_PREFIX}${cacheKey}`;
}

export async function getTranslatorSettings(): Promise<TranslatorSettings> {
  const result = await chrome.storage.local.get({
    [SETTINGS_KEY]: { baseURL: "", model: "", apiKey: "" }
  });

  return result[SETTINGS_KEY] as TranslatorSettings;
}

export async function saveTranslatorSettings(settings: TranslatorSettings): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
}

export async function clearTranslationCache(): Promise<void> {
  const allItems = await chrome.storage.local.get(null);
  const cacheKeys = Object.keys(allItems).filter((key) => key.startsWith(CACHE_PREFIX));
  await chrome.storage.local.remove(cacheKeys);
}
