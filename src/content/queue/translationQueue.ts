import type {
  RuntimeStatus,
  TranslationBatchItem,
  TranslationBatchResult
} from "../../shared/types";

type QueueItemState = "pending" | "active" | "succeeded" | "failed";

interface StoredQueueItem {
  item: TranslationBatchItem;
  state: QueueItemState;
}

interface QueueOptions {
  batchSize: number;
  concurrency: number;
  translate(items: TranslationBatchItem[]): Promise<TranslationBatchResult[]>;
  onResult(result: TranslationBatchResult): void;
  onStatus(status: RuntimeStatus): void;
}

const DEFAULT_STATUS: RuntimeStatus = {
  status: "idle",
  total: 0,
  translated: 0,
  failed: 0,
  hidden: false
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "unknown-translation-error";
}

export class TranslationQueue {
  private readonly batchSize: number;
  private readonly concurrency: number;
  private readonly items = new Map<string, StoredQueueItem>();
  private readonly pendingIds: string[] = [];
  private readonly activePromises = new Set<Promise<void>>();
  private activeCount = 0;
  private scheduleQueued = false;
  private paused = false;
  private status: RuntimeStatus = DEFAULT_STATUS;

  constructor(private readonly options: QueueOptions) {
    this.batchSize = Math.max(1, Math.floor(options.batchSize));
    this.concurrency = Math.max(1, Math.floor(options.concurrency));
  }

  enqueue(item: TranslationBatchItem): void {
    if (this.items.has(item.id)) return;

    this.items.set(item.id, { item, state: "pending" });
    this.pendingIds.push(item.id);
    this.emitStatus();
    this.requestSchedule();
  }

  enqueueMany(items: TranslationBatchItem[]): void {
    for (const item of items) this.enqueue(item);
  }

  pause(): void {
    this.paused = true;
    this.emitStatus();
  }

  resume(): void {
    this.paused = false;
    this.emitStatus();
    this.requestSchedule();
  }

  retryFailed(): void {
    for (const [id, stored] of this.items) {
      if (stored.state !== "failed") continue;

      stored.state = "pending";
      this.pendingIds.push(id);
    }

    this.emitStatus();
    this.requestSchedule();
  }

  snapshot(): RuntimeStatus {
    return this.status;
  }

  async flushForTests(): Promise<void> {
    await Promise.resolve();
    this.schedule();

    while (!this.canFlush()) {
      if (this.activePromises.size === 0) {
        await Promise.resolve();
        this.schedule();
        continue;
      }

      await Promise.race(Array.from(this.activePromises));
      this.schedule();
    }
  }

  private requestSchedule(): void {
    if (this.scheduleQueued) return;

    this.scheduleQueued = true;
    queueMicrotask(() => {
      this.scheduleQueued = false;
      this.schedule();
    });
  }

  private canFlush(): boolean {
    if (this.activeCount > 0) return false;
    if (this.paused) return true;
    return this.pendingIds.length === 0;
  }

  private schedule(): void {
    if (this.paused) return;

    while (this.activeCount < this.concurrency && this.pendingIds.length > 0) {
      const batch = this.nextBatch();
      if (batch.length === 0) return;

      this.startBatch(batch);
    }
  }

  private nextBatch(): TranslationBatchItem[] {
    const batch: TranslationBatchItem[] = [];

    while (batch.length < this.batchSize && this.pendingIds.length > 0) {
      const id = this.pendingIds.shift();
      if (!id) continue;

      const stored = this.items.get(id);
      if (!stored || stored.state !== "pending") continue;

      stored.state = "active";
      batch.push(stored.item);
    }

    return batch;
  }

  private startBatch(batch: TranslationBatchItem[]): void {
    this.activeCount += 1;
    this.emitStatus();

    const promise = this.processBatch(batch).finally(() => {
      this.activeCount -= 1;
      this.activePromises.delete(promise);
      this.emitStatus();
      this.schedule();
    });

    this.activePromises.add(promise);
  }

  private async processBatch(batch: TranslationBatchItem[]): Promise<void> {
    let results: TranslationBatchResult[];

    try {
      results = await this.options.translate(batch);
    } catch (error) {
      const message = errorMessage(error);
      results = batch.map((item) => ({
        id: item.id,
        sourceText: item.sourceText,
        error: message,
        fromCache: false
      }));
    }

    const resultsById = new Map(results.map((result) => [result.id, result]));

    for (const item of batch) {
      const result =
        resultsById.get(item.id) ??
        ({
          id: item.id,
          sourceText: item.sourceText,
          error: "missing-translation-result",
          fromCache: false
        } satisfies TranslationBatchResult);

      this.applyResult(item, result);
    }
  }

  private applyResult(item: TranslationBatchItem, result: TranslationBatchResult): void {
    const stored = this.items.get(item.id);
    if (!stored) return;

    const normalized =
      typeof result.translatedText === "string" || result.error
        ? result
        : ({
            id: item.id,
            sourceText: item.sourceText,
            error: "empty-translation-result",
            fromCache: result.fromCache
          } satisfies TranslationBatchResult);

    stored.state = normalized.error ? "failed" : "succeeded";
    this.options.onResult(normalized);
    this.emitStatus();
  }

  private emitStatus(): void {
    const nextStatus = this.nextStatus();
    this.status = nextStatus;
    this.options.onStatus(nextStatus);
  }

  private nextStatus(): RuntimeStatus {
    let translated = 0;
    let failed = 0;

    for (const stored of this.items.values()) {
      if (stored.state === "succeeded") translated += 1;
      if (stored.state === "failed") failed += 1;
    }

    const total = this.items.size;
    const hasPending = this.pendingIds.length > 0;
    const hasActive = this.activeCount > 0;

    let status: RuntimeStatus["status"] = "idle";
    if (this.paused && (hasPending || hasActive)) status = "paused";
    else if (hasPending || hasActive) status = "running";
    else if (failed > 0) status = "partial-failure";
    else if (total > 0) status = "complete";

    return {
      ...this.status,
      status,
      total,
      translated,
      failed
    };
  }
}
