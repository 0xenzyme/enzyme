export interface TextBlock {
  id: string;
  element: HTMLElement;
  text: string;
}

const BLOCK_SELECTOR = "p, li, blockquote, h1, h2, h3, h4, h5, h6, dd, dt";
const SKIP_SELECTOR = [
  "input",
  "textarea",
  "select",
  "button",
  "pre",
  "code",
  "script",
  "style",
  "[contenteditable]:not([contenteditable='false'])",
  "[data-enzyme-translation='true']"
].join(", ");
const MIN_TEXT_LENGTH = 40;
const PURE_SYMBOLS_PATTERN = /^[\d\s.,:;!?()[\]'"`~@#$%^&*+=_|\\/<>-]+$/;

const blockIds = new WeakMap<HTMLElement, string>();
let nextBlockId = 1;

function isVisible(element: HTMLElement): boolean {
  for (let current: HTMLElement | null = element; current; current = current.parentElement) {
    if (current.hidden) return false;

    const style = window.getComputedStyle(current);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse" ||
      style.opacity === "0"
    ) {
      return false;
    }
  }

  return true;
}

function readableText(element: HTMLElement): string {
  return (element.innerText || element.textContent || "").replace(/\s+/g, " ").trim();
}

function textBlockId(element: HTMLElement): string {
  const existing = blockIds.get(element);
  if (existing) return existing;

  const id = `block-${nextBlockId}`;
  nextBlockId += 1;
  blockIds.set(element, id);
  return id;
}

function shouldTranslate(element: HTMLElement, text: string): boolean {
  if (element.closest(SKIP_SELECTOR)) return false;
  if (!isVisible(element)) return false;
  if (text.length < MIN_TEXT_LENGTH) return false;
  if (PURE_SYMBOLS_PATTERN.test(text)) return false;
  if (element.dataset.enzymeTranslated === "true") return false;
  return true;
}

export function collectTextBlocks(root: ParentNode): TextBlock[] {
  return Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)).flatMap((element) => {
    const text = readableText(element);
    if (!shouldTranslate(element, text)) return [];

    return [{ id: textBlockId(element), element, text }];
  });
}
