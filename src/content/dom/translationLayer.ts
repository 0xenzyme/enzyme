const TRANSLATION_SELECTOR = "[data-enzyme-translation='true']";
const SOURCE_SELECTOR = "[data-enzyme-translated='true']";
const TRANSLATION_ALIGNMENT_MESSAGE = "翻译没对齐，点重试。";
const TECHNICAL_ALIGNMENT_ERRORS = new Set([
  "Provider response translation count did not match request count",
  "DeepL response translation count did not match request count"
]);

function userFacingErrorMessage(message: string): string {
  if (TECHNICAL_ALIGNMENT_ERRORS.has(message)) return TRANSLATION_ALIGNMENT_MESSAGE;
  return `翻译失败：${message}`;
}

function baseTranslationNode(): HTMLDivElement {
  const node = document.createElement("div");
  node.dataset.enzymeTranslation = "true";
  node.setAttribute("lang", "zh-CN");
  node.style.cssText = [
    "margin: 0.35em 0 0.9em",
    "padding-left: 0.75em",
    "border-left: 3px solid #93c5fd",
    "color: #1d4ed8",
    "font-size: 0.95em",
    "line-height: 1.65",
    "font-style: normal",
    "font-weight: 400",
    "white-space: normal"
  ].join(";");
  return node;
}

function translationNode(text: string): HTMLDivElement {
  const node = baseTranslationNode();
  node.textContent = text;
  return node;
}

function existingTranslation(source: HTMLElement): HTMLElement | undefined {
  const sibling = source.nextElementSibling;
  if (sibling instanceof HTMLElement && sibling.dataset.enzymeTranslation === "true") {
    return sibling;
  }

  return undefined;
}

export function injectTranslation(source: HTMLElement, translatedText: string): void {
  source.dataset.enzymeTranslated = "true";

  const existing = existingTranslation(source);
  if (existing) {
    existing.textContent = translatedText;
    delete existing.dataset.enzymeTranslationError;
    existing.removeAttribute("hidden");
    existing.style.color = "#1d4ed8";
    existing.style.borderLeftColor = "#93c5fd";
    return;
  }

  source.insertAdjacentElement("afterend", translationNode(translatedText));
}

export function markTranslationError(source: HTMLElement, message: string): void {
  source.dataset.enzymeTranslated = "true";

  const existing = existingTranslation(source);
  const node = existing ?? translationNode("");
  node.textContent = userFacingErrorMessage(message);
  node.dataset.enzymeTranslationError = "true";
  node.removeAttribute("hidden");
  node.style.color = "#b91c1c";
  node.style.borderLeftColor = "#fca5a5";

  if (!existing) source.insertAdjacentElement("afterend", node);
}

export function setTranslationsHidden(hidden: boolean): void {
  for (const node of document.querySelectorAll<HTMLElement>(TRANSLATION_SELECTOR)) {
    if (hidden) node.setAttribute("hidden", "");
    else node.removeAttribute("hidden");
  }
}

export function clearTranslations(): void {
  for (const node of document.querySelectorAll(TRANSLATION_SELECTOR)) {
    node.remove();
  }

  for (const source of document.querySelectorAll<HTMLElement>(SOURCE_SELECTOR)) {
    delete source.dataset.enzymeTranslated;
  }
}
