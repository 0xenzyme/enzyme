import { beforeEach, describe, expect, it } from "vitest";
import { getCachedTranslation, putCachedTranslation, translationCacheKey } from "./cache";

describe("translation cache", () => {
  beforeEach(async () => {
    await chrome.storage.local.clear();
  });

  it("builds a stable key from page, text, target language, and model", () => {
    expect(
      translationCacheKey({
        pageUrl: "https://example.com/a",
        sourceText: "Hello world",
        targetLang: "zh-CN",
        model: "gpt-test"
      })
    ).toContain("https%3A%2F%2Fexample.com%2Fa:");
  });

  it("normalizes text when building the text hash part of a key", () => {
    const compact = translationCacheKey({
      pageUrl: "https://example.com/a",
      sourceText: "Hello world",
      targetLang: "zh-CN",
      model: "gpt-test"
    });
    const spaced = translationCacheKey({
      pageUrl: "https://example.com/a",
      sourceText: " Hello   world ",
      targetLang: "zh-CN",
      model: "gpt-test"
    });

    expect(spaced).toBe(compact);
  });

  it("stores and retrieves cached translations", async () => {
    const key = translationCacheKey({
      pageUrl: "https://example.com/a",
      sourceText: "Hello world",
      targetLang: "zh-CN",
      model: "gpt-test"
    });

    await putCachedTranslation({
      key,
      pageUrl: "https://example.com/a",
      sourceHash: "hash",
      sourceText: "Hello world",
      translatedText: "你好，世界",
      targetLang: "zh-CN",
      model: "gpt-test",
      providerKey: "openai-compatible:profile-openai:gpt-test",
      createdAt: 1
    });

    await expect(getCachedTranslation(key)).resolves.toMatchObject({
      translatedText: "你好，世界"
    });
  });
});
