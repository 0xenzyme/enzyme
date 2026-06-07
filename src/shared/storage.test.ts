import { beforeEach, describe, expect, it } from "vitest";
import { clearTranslationCache, getTranslatorSettings, saveTranslatorSettings } from "./storage";

describe("translator settings storage", () => {
  beforeEach(async () => {
    await chrome.storage.local.clear();
  });

  it("returns empty defaults before setup", async () => {
    await expect(getTranslatorSettings()).resolves.toEqual({
      baseURL: "",
      model: "",
      apiKey: ""
    });
  });

  it("saves and loads settings", async () => {
    await saveTranslatorSettings({
      baseURL: "https://api.openai.com/v1",
      model: "gpt-4.1-mini",
      apiKey: "sk-test"
    });

    await expect(getTranslatorSettings()).resolves.toEqual({
      baseURL: "https://api.openai.com/v1",
      model: "gpt-4.1-mini",
      apiKey: "sk-test"
    });
  });

  it("removes cache namespace", async () => {
    await chrome.storage.local.set({
      "cache:a": "one",
      "cache:b": "two",
      settings: { baseURL: "x", model: "y", apiKey: "z" }
    });

    await clearTranslationCache();

    await expect(chrome.storage.local.get(null)).resolves.toEqual({
      settings: { baseURL: "x", model: "y", apiKey: "z" }
    });
  });
});
