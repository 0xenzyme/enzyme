import type {
  RuntimeStatus,
  TranslationBatchItem,
  TranslationBatchResult
} from "../shared/types";
import {
  clearTranslations,
  injectTranslation,
  markTranslationError,
  setTranslationsHidden
} from "./dom/translationLayer";
import { collectTextBlocks, type TextBlock } from "./dom/textBlocks";
import { TranslationQueue } from "./queue/translationQueue";
import { createToolbar } from "./toolbar/toolbar";

interface RuntimeOptions {
  observeViewport?: boolean;
  observeLocation?: boolean;
  locationCheckIntervalMs?: number;
}

interface TranslateBatchResponse {
  ok?: boolean;
  results?: TranslationBatchResult[];
  error?: string;
}

export interface ContentRuntime {
  start(): Promise<void>;
  pause(): void;
  resume(): void;
  clear(): void;
  retryFailed(): Promise<void>;
  toggleHidden(): void;
  dispose(): void;
  status(): RuntimeStatus;
}

const INITIAL_STATUS: RuntimeStatus = {
  status: "idle",
  total: 0,
  translated: 0,
  failed: 0,
  hidden: false
};

function responseError(items: TranslationBatchItem[], message: string): TranslationBatchResult[] {
  return items.map((item) => ({
    id: item.id,
    sourceText: item.sourceText,
    error: message,
    fromCache: false
  }));
}

export function createContentRuntime(options: RuntimeOptions = {}): ContentRuntime {
  const shouldObserveViewport = options.observeViewport ?? true;
  const shouldObserveLocation = options.observeLocation ?? shouldObserveViewport;
  const blocks = new Map<string, TextBlock>();
  const blocksByElement = new WeakMap<Element, TextBlock>();
  let hidden = false;
  let generation = 0;
  let status: RuntimeStatus = INITIAL_STATUS;
  let pageUrl = window.location.href;
  let observer: IntersectionObserver | undefined;
  let locationTimer: number | undefined;
  let queue: TranslationQueue;

  const toolbar = createToolbar({
    onStart: () => {
      void start();
    },
    onPause: () => queue.pause(),
    onResume: () => queue.resume(),
    onClear: () => clear(),
    onRetry: () => {
      void retryFailed();
    },
    onToggleHidden: () => toggleHidden()
  });

  function withHidden(nextStatus: RuntimeStatus): RuntimeStatus {
    return { ...nextStatus, hidden };
  }

  function setStatus(nextStatus: RuntimeStatus): void {
    status = withHidden(nextStatus);
    toolbar.update(status);
  }

  async function translate(items: TranslationBatchItem[]): Promise<TranslationBatchResult[]> {
    const response = (await chrome.runtime.sendMessage({
      type: "ENZYME_TRANSLATE_BATCH",
      payload: {
        pageUrl: window.location.href,
        items
      }
    })) as TranslateBatchResponse | undefined;

    if (response?.ok === false) {
      return responseError(items, response.error ?? "translation-request-failed");
    }

    if (!Array.isArray(response?.results)) {
      return responseError(items, "missing-translation-response");
    }

    return response.results;
  }

  function createQueue(queueGeneration: number): TranslationQueue {
    return new TranslationQueue({
      batchSize: 6,
      concurrency: 1,
      translate,
      onResult(result) {
        if (queueGeneration !== generation) return;

        const block = blocks.get(result.id);
        if (!block) return;

        if (result.error) markTranslationError(block.element, result.error);
        else if (result.translatedText) injectTranslation(block.element, result.translatedText);

        if (hidden) setTranslationsHidden(true);
      },
      onStatus(nextStatus) {
        if (queueGeneration !== generation) return;
        setStatus(nextStatus);
      }
    });
  }

  function createObserver(): IntersectionObserver | undefined {
    if (!shouldObserveViewport || typeof IntersectionObserver === "undefined") return undefined;

    return new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;

          const block = blocksByElement.get(entry.target);
          if (block) enqueueBlock(block);
          observer?.unobserve(entry.target);
        }
      },
      { rootMargin: "600px 0px" }
    );
  }

  function resetQueue(): void {
    generation += 1;
    queue = createQueue(generation);
  }

  function resetObserver(): void {
    observer?.disconnect();
    observer = createObserver();
  }

  function enqueueBlock(block: TextBlock): void {
    blocks.set(block.id, block);
    blocksByElement.set(block.element, block);
    queue.enqueue({ id: block.id, sourceText: block.text });
  }

  async function flushIfEagerForTests(): Promise<void> {
    if (options.observeViewport === false) await queue.flushForTests();
  }

  function resetForPageChange(): void {
    const nextPageUrl = window.location.href;
    if (nextPageUrl === pageUrl) return;

    pageUrl = nextPageUrl;
    clear();
  }

  function startLocationObserver(): void {
    if (!shouldObserveLocation || typeof window.setInterval !== "function") return;

    locationTimer = window.setInterval(
      resetForPageChange,
      options.locationCheckIntervalMs ?? 800
    );
  }

  function stopLocationObserver(): void {
    if (typeof locationTimer !== "number") return;

    window.clearInterval(locationTimer);
    locationTimer = undefined;
  }

  async function start(): Promise<void> {
    resetForPageChange();

    const found = collectTextBlocks(document.body);
    const eagerItems: TextBlock[] = [];

    for (const block of found) {
      blocks.set(block.id, block);
      blocksByElement.set(block.element, block);

      if (observer) {
        observer.observe(block.element);
      } else {
        eagerItems.push(block);
      }
    }

    queue.enqueueMany(eagerItems.map((block) => ({ id: block.id, sourceText: block.text })));
    await flushIfEagerForTests();
  }

  function pause(): void {
    queue.pause();
  }

  function resume(): void {
    queue.resume();
  }

  function clear(): void {
    resetObserver();
    blocks.clear();
    hidden = false;
    clearTranslations();
    setTranslationsHidden(false);
    resetQueue();
    setStatus(INITIAL_STATUS);
  }

  async function retryFailed(): Promise<void> {
    queue.retryFailed();
    await flushIfEagerForTests();
  }

  function toggleHidden(): void {
    hidden = !hidden;
    setTranslationsHidden(hidden);
    setStatus(queue.snapshot());
  }

  function dispose(): void {
    stopLocationObserver();
    observer?.disconnect();
    toolbar.remove();
  }

  queue = createQueue(generation);
  observer = createObserver();
  startLocationObserver();
  toolbar.update(status);

  return {
    start,
    pause,
    resume,
    clear,
    retryFailed,
    toggleHidden,
    dispose,
    status: () => status
  };
}
