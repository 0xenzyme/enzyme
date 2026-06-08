import { describe, expect, it } from "vitest";
import {
  clearTranslations,
  injectTranslation,
  markTranslationError,
  setTranslationsHidden
} from "./translationLayer";

describe("translationLayer", () => {
  it("inserts translation below source element", () => {
    document.body.innerHTML = `<p id="source">This is a long readable paragraph with enough words to translate.</p>`;
    const source = document.querySelector("#source") as HTMLElement;

    injectTranslation(source, "你好，世界");

    expect(source).toHaveAttribute("data-enzyme-translated", "true");
    expect(source.nextElementSibling).toHaveTextContent("你好，世界");
    expect(source.nextElementSibling).toHaveAttribute("data-enzyme-translation", "true");
    expect(source.nextElementSibling).toHaveAttribute("lang", "zh-CN");
  });

  it("updates an existing translation instead of inserting duplicates", () => {
    document.body.innerHTML = `<p id="source">This is a long readable paragraph with enough words to translate.</p>`;
    const source = document.querySelector("#source") as HTMLElement;

    injectTranslation(source, "第一版译文");
    injectTranslation(source, "第二版译文");

    expect(document.querySelectorAll("[data-enzyme-translation='true']")).toHaveLength(1);
    expect(source.nextElementSibling).toHaveTextContent("第二版译文");
  });

  it("hides and clears translations", () => {
    document.body.innerHTML = `<p id="source">This is a long readable paragraph with enough words to translate.</p>`;
    const source = document.querySelector("#source") as HTMLElement;
    injectTranslation(source, "你好，世界");

    setTranslationsHidden(true);
    expect(source.nextElementSibling).toHaveAttribute("hidden");

    setTranslationsHidden(false);
    expect(source.nextElementSibling).not.toHaveAttribute("hidden");

    clearTranslations();
    expect(document.querySelector("[data-enzyme-translation]")).toBeNull();
    expect(source).not.toHaveAttribute("data-enzyme-translated");
  });

  it("shows paragraph-level error", () => {
    document.body.innerHTML = `<p id="source">This is a long readable paragraph with enough words to translate.</p>`;
    const source = document.querySelector("#source") as HTMLElement;

    markTranslationError(source, "Provider failed");

    expect(source).toHaveAttribute("data-enzyme-translated", "true");
    expect(source.nextElementSibling).toHaveTextContent("翻译失败：Provider failed");
    expect(source.nextElementSibling).toHaveAttribute("data-enzyme-translation-error", "true");
  });

  it("shows a short friendly message for translation count mismatches", () => {
    document.body.innerHTML = `<p id="source">This is a long readable paragraph with enough words to translate.</p>`;
    const source = document.querySelector("#source") as HTMLElement;

    markTranslationError(
      source,
      "Provider response translation count did not match request count"
    );

    expect(source.nextElementSibling).toHaveTextContent("翻译没对齐，点重试。");
    expect(source.nextElementSibling).not.toHaveTextContent("Provider response translation count");
  });

  it("replaces an error node with successful translated text", () => {
    document.body.innerHTML = `<p id="source">This is a long readable paragraph with enough words to translate.</p>`;
    const source = document.querySelector("#source") as HTMLElement;

    markTranslationError(source, "Provider failed");
    injectTranslation(source, "恢复后的译文");

    expect(document.querySelectorAll("[data-enzyme-translation='true']")).toHaveLength(1);
    expect(source.nextElementSibling).toHaveTextContent("恢复后的译文");
    expect(source.nextElementSibling).not.toHaveAttribute("data-enzyme-translation-error");
  });
});
