import type { ProviderPresetId, ProviderType, TranslatorProfile } from "./types";

export const KIMI_BASE_URL = "https://api.moonshot.ai/v1";
export const KIMI_BROKEN_BASE_URLS = ["https://api.kimi.com/v1"] as const;

export interface ProviderPreset {
  id: ProviderPresetId;
  name: string;
  providerType: ProviderType;
  baseURL: string;
  model: string;
  note: string;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "kimi-global",
    name: "Kimi",
    providerType: "openai-compatible",
    baseURL: KIMI_BASE_URL,
    model: "kimi-k2.6",
    note: "Kimi API endpoint"
  },
  {
    id: "kimi-code",
    name: "Kimi Code",
    providerType: "openai-compatible",
    baseURL: "https://api.kimi.com/coding/v1",
    model: "kimi-for-coding",
    note: "Kimi Code OpenAI-compatible endpoint"
  },
  {
    id: "kimi-cn",
    name: "Kimi CN",
    providerType: "openai-compatible",
    baseURL: "https://api.moonshot.cn/v1",
    model: "kimi-k2.6",
    note: "Kimi China endpoint"
  },
  {
    id: "glm",
    name: "GLM",
    providerType: "openai-compatible",
    baseURL: "https://api.z.ai/api/paas/v4/",
    model: "glm-4.6",
    note: "Z.AI OpenAI-compatible endpoint"
  },
  {
    id: "openai",
    name: "OpenAI",
    providerType: "openai-compatible",
    baseURL: "https://api.openai.com/v1",
    model: "gpt-4.1-mini",
    note: "OpenAI Chat Completions"
  },
  {
    id: "deepl-pro",
    name: "DeepL Pro",
    providerType: "deepl",
    baseURL: "https://api.deepl.com/v2/translate",
    model: "",
    note: "DeepL API Pro endpoint"
  },
  {
    id: "deepl-free",
    name: "DeepL Free",
    providerType: "deepl",
    baseURL: "https://api-free.deepl.com/v2/translate",
    model: "",
    note: "DeepL API Free endpoint"
  },
  {
    id: "deeplx",
    name: "DeepLX",
    providerType: "deeplx",
    baseURL: "http://127.0.0.1:1188/translate",
    model: "",
    note: "DeepLX /translate endpoint"
  },
  {
    id: "custom",
    name: "Custom",
    providerType: "openai-compatible",
    baseURL: "",
    model: "",
    note: "Custom OpenAI-compatible endpoint"
  }
];

export function providerPresetById(id: ProviderPresetId): ProviderPreset {
  return PROVIDER_PRESETS.find((preset) => preset.id === id) ?? PROVIDER_PRESETS[0];
}

export function profileFromPreset(
  presetId: ProviderPresetId,
  timestamp = Date.now()
): TranslatorProfile {
  const preset = providerPresetById(presetId);

  return {
    id: `profile-${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
    name: preset.name,
    providerType: preset.providerType,
    presetId: preset.id,
    baseURL: preset.baseURL,
    model: preset.model,
    apiKey: "",
    note: preset.note,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}
