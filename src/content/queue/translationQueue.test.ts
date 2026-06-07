import { describe, expect, it, vi } from "vitest";
import type { TranslationBatchItem, TranslationBatchResult } from "../../shared/types";
import { TranslationQueue } from "./translationQueue";

function successResults(items: TranslationBatchItem[]): TranslationBatchResult[] {
  return items.map((item) => ({
    id: item.id,
    sourceText: item.sourceText,
    translatedText: `zh:${item.sourceText}`,
    fromCache: false
  }));
}

describe("TranslationQueue", () => {
  it("processes items in batches and reports results", async () => {
    const onResult = vi.fn();
    const onStatus = vi.fn();
    const translate = vi.fn(async (items: TranslationBatchItem[]) => successResults(items));
    const queue = new TranslationQueue({
      batchSize: 2,
      concurrency: 1,
      translate,
      onResult,
      onStatus
    });

    queue.enqueue({ id: "a", sourceText: "Hello A" });
    queue.enqueue({ id: "b", sourceText: "Hello B" });
    queue.enqueue({ id: "c", sourceText: "Hello C" });
    await queue.flushForTests();

    expect(translate).toHaveBeenCalledTimes(2);
    expect(translate.mock.calls[0]?.[0].map((item) => item.id)).toEqual(["a", "b"]);
    expect(translate.mock.calls[1]?.[0].map((item) => item.id)).toEqual(["c"]);
    expect(onResult).toHaveBeenCalledTimes(3);
    expect(onStatus).toHaveBeenLastCalledWith({
      status: "complete",
      total: 3,
      translated: 3,
      failed: 0,
      hidden: false
    });
  });

  it("honors the concurrency limit", async () => {
    let active = 0;
    let maxActive = 0;
    const queue = new TranslationQueue({
      batchSize: 1,
      concurrency: 2,
      translate: async (items) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await Promise.resolve();
        active -= 1;
        return successResults(items);
      },
      onResult: vi.fn(),
      onStatus: vi.fn()
    });

    queue.enqueue({ id: "a", sourceText: "Hello A" });
    queue.enqueue({ id: "b", sourceText: "Hello B" });
    queue.enqueue({ id: "c", sourceText: "Hello C" });
    await queue.flushForTests();

    expect(maxActive).toBe(2);
  });

  it("does not process while paused and resumes pending work", async () => {
    const translate = vi.fn(async (items: TranslationBatchItem[]) => successResults(items));
    const onStatus = vi.fn();
    const queue = new TranslationQueue({
      batchSize: 2,
      concurrency: 1,
      translate,
      onResult: vi.fn(),
      onStatus
    });

    queue.pause();
    queue.enqueue({ id: "a", sourceText: "Hello A" });
    await queue.flushForTests();

    expect(translate).not.toHaveBeenCalled();
    expect(onStatus).toHaveBeenLastCalledWith({
      status: "paused",
      total: 1,
      translated: 0,
      failed: 0,
      hidden: false
    });

    queue.resume();
    await queue.flushForTests();

    expect(translate).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenLastCalledWith({
      status: "complete",
      total: 1,
      translated: 1,
      failed: 0,
      hidden: false
    });
  });

  it("tracks failures and retries failed items without increasing totals", async () => {
    const onResult = vi.fn();
    const translate = vi
      .fn<(items: TranslationBatchItem[]) => Promise<TranslationBatchResult[]>>()
      .mockResolvedValueOnce([
        {
          id: "a",
          sourceText: "Hello A",
          error: "Provider failed",
          fromCache: false
        },
        {
          id: "b",
          sourceText: "Hello B",
          translatedText: "zh:Hello B",
          fromCache: false
        }
      ])
      .mockImplementationOnce(async (items) => successResults(items));
    const queue = new TranslationQueue({
      batchSize: 2,
      concurrency: 1,
      translate,
      onResult,
      onStatus: vi.fn()
    });

    queue.enqueue({ id: "a", sourceText: "Hello A" });
    queue.enqueue({ id: "b", sourceText: "Hello B" });
    await queue.flushForTests();

    expect(queue.snapshot()).toEqual({
      status: "partial-failure",
      total: 2,
      translated: 1,
      failed: 1,
      hidden: false
    });

    queue.retryFailed();
    await queue.flushForTests();

    expect(translate).toHaveBeenCalledTimes(2);
    expect(translate.mock.calls[1]?.[0].map((item) => item.id)).toEqual(["a"]);
    expect(onResult).toHaveBeenCalledWith({
      id: "a",
      sourceText: "Hello A",
      translatedText: "zh:Hello A",
      fromCache: false
    });
    expect(queue.snapshot()).toEqual({
      status: "complete",
      total: 2,
      translated: 2,
      failed: 0,
      hidden: false
    });
  });
});
