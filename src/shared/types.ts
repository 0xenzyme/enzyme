export const TARGET_LANGUAGE = "zh-CN";

export type TranslationStatus =
  | "idle"
  | "missing-config"
  | "running"
  | "paused"
  | "complete"
  | "partial-failure";

export type ProviderType = "openai-compatible" | "deepl" | "deeplx";

export type ProviderPresetId =
  | "kimi-global"
  | "kimi-code"
  | "kimi-cn"
  | "glm"
  | "openai"
  | "deepl-pro"
  | "deepl-free"
  | "deeplx"
  | "custom";

export interface TranslatorProfile {
  id: string;
  name: string;
  providerType: ProviderType;
  presetId: ProviderPresetId;
  baseURL: string;
  model: string;
  apiKey: string;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export interface TranslatorSettings {
  profiles: TranslatorProfile[];
  activeProfileId: string | null;
}

export interface TranslationCacheEntry {
  key: string;
  pageUrl: string;
  sourceHash: string;
  sourceText: string;
  translatedText: string;
  targetLang: typeof TARGET_LANGUAGE;
  model: string;
  providerKey: string;
  createdAt: number;
}

export interface RuntimeStatus {
  status: TranslationStatus;
  total: number;
  translated: number;
  failed: number;
  hidden: boolean;
}

export interface TranslationBatchItem {
  id: string;
  sourceText: string;
}

export interface TranslationBatchRequest {
  pageUrl: string;
  items: TranslationBatchItem[];
}

export interface TranslationBatchResult {
  id: string;
  sourceText: string;
  translatedText?: string;
  error?: string;
  fromCache: boolean;
}

export interface ProviderConnectionTestResult {
  ok: boolean;
  requestURL: string;
  status?: number;
  translatedText?: string;
  error?: string;
  responseBody?: string;
}

export type BackgroundRequest =
  | { type: "ENZYME_START_ACTIVE_TAB" }
  | { type: "ENZYME_TRANSLATE_BATCH"; payload: TranslationBatchRequest }
  | { type: "ENZYME_TEST_PROVIDER"; payload: { profile: TranslatorProfile } }
  | { type: "ENZYME_CLEAR_CACHE" };

export type ContentRequest =
  | { type: "ENZYME_START_TRANSLATION" }
  | { type: "ENZYME_PAUSE_TRANSLATION" }
  | { type: "ENZYME_RESUME_TRANSLATION" }
  | { type: "ENZYME_CLEAR_TRANSLATIONS" }
  | { type: "ENZYME_RETRY_FAILED" }
  | { type: "ENZYME_GET_STATUS" };
