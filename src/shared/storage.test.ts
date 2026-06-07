import { beforeEach, describe, expect, it } from "vitest";
import type { TranslatorProfile, TranslatorSettings } from "./types";
import {
  activeTranslatorProfile,
  clearTranslationCache,
  deleteTranslatorProfile,
  getTranslatorSettings,
  saveTranslatorSettings,
  setActiveTranslatorProfile,
  upsertTranslatorProfile
} from "./storage";

function profile(overrides: Partial<TranslatorProfile> = {}): TranslatorProfile {
  return {
    id: "profile-openai",
    name: "OpenAI",
    providerType: "openai-compatible",
    presetId: "openai",
    baseURL: "https://api.openai.com/v1",
    model: "gpt-4.1-mini",
    apiKey: "sk-test",
    note: "",
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  };
}

describe("translator settings storage", () => {
  beforeEach(async () => {
    await chrome.storage.local.clear();
  });

  it("returns empty defaults before setup", async () => {
    await expect(getTranslatorSettings()).resolves.toEqual({
      profiles: [],
      activeProfileId: null
    });
  });

  it("saves and loads profile settings", async () => {
    const settings: TranslatorSettings = {
      profiles: [profile()],
      activeProfileId: "profile-openai"
    };

    await saveTranslatorSettings(settings);

    await expect(getTranslatorSettings()).resolves.toEqual(settings);
  });

  it("normalizes invalid active profile ids to the first saved profile", async () => {
    await chrome.storage.local.set({
      settings: {
        profiles: [profile()],
        activeProfileId: "missing-profile"
      } satisfies TranslatorSettings
    });

    await expect(getTranslatorSettings()).resolves.toMatchObject({
      activeProfileId: "profile-openai"
    });
  });

  it("migrates saved Kimi profiles from the deprecated Moonshot endpoint", async () => {
    await chrome.storage.local.set({
      settings: {
        profiles: [
          profile({
            id: "profile-kimi",
            name: "Kimi",
            providerType: "openai-compatible",
            presetId: "kimi-global",
            baseURL: "https://api.moonshot.ai/v1",
            model: "kimi-k2.6",
            note: "Kimi international endpoint"
          })
        ],
        activeProfileId: "profile-kimi"
      } satisfies TranslatorSettings
    });

    const settings = await getTranslatorSettings();

    expect(settings.profiles[0]).toMatchObject({
      id: "profile-kimi",
      baseURL: "https://api.kimi.com/v1",
      model: "kimi-k2.6",
      note: "Kimi API endpoint"
    });
    await expect(chrome.storage.local.get("settings")).resolves.toMatchObject({
      settings: {
        profiles: [expect.objectContaining({ baseURL: "https://api.kimi.com/v1" })]
      }
    });
  });

  it("migrates legacy single-provider settings", async () => {
    await chrome.storage.local.set({
      settings: { baseURL: "https://api.example.com/v1", model: "gpt-test", apiKey: "sk-old" }
    });

    const migrated = await getTranslatorSettings();

    expect(migrated).toMatchObject({
      activeProfileId: "profile-legacy",
      profiles: [
        {
          id: "profile-legacy",
          name: "默认配置",
          providerType: "openai-compatible",
          presetId: "custom",
          baseURL: "https://api.example.com/v1",
          model: "gpt-test",
          apiKey: "sk-old",
          note: "由旧版单配置自动迁移"
        }
      ]
    });
    await expect(chrome.storage.local.get("settings")).resolves.toMatchObject({
      settings: {
        activeProfileId: "profile-legacy",
        profiles: [expect.objectContaining({ id: "profile-legacy" })]
      }
    });
  });

  it("upserts, switches, and deletes profiles", async () => {
    const openaiProfile = profile();
    const deeplProfile = profile({
      id: "profile-deepl",
      name: "DeepL",
      providerType: "deepl",
      presetId: "deepl-free",
      baseURL: "https://api-free.deepl.com/v2/translate",
      model: "",
      apiKey: "deepl-key"
    });

    await upsertTranslatorProfile(openaiProfile);
    await upsertTranslatorProfile(deeplProfile);
    await setActiveTranslatorProfile("profile-deepl");

    let settings = await getTranslatorSettings();
    expect(activeTranslatorProfile(settings)).toMatchObject({ id: "profile-deepl" });

    await deleteTranslatorProfile("profile-deepl");
    settings = await getTranslatorSettings();

    expect(settings.profiles).toHaveLength(1);
    expect(settings.activeProfileId).toBe("profile-openai");
  });

  it("removes cache namespace", async () => {
    const settings: TranslatorSettings = {
      profiles: [profile()],
      activeProfileId: "profile-openai"
    };
    await chrome.storage.local.set({
      "cache:a": "one",
      "cache:b": "two",
      settings
    });

    await clearTranslationCache();

    await expect(chrome.storage.local.get(null)).resolves.toEqual({
      settings
    });
  });
});
