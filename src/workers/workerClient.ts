import type { TimerAdapter } from '../api/rateLimiter';
import {
  clusterDuplicates,
  computeDifferenceHashFromRgba,
  HASH_DIFF_GRID_SIZE,
  type DuplicateCandidate,
  type DuplicateCluster,
} from './perceptualHash';
import type {
  HashImageInput,
  HashImageOutput,
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from './protocol';

export interface HashImagesOptions {
  concurrency?: number;
  maxRetries?: number;
  signal?: AbortSignal;
  onProgress?: (progress: {
    id: number;
    hashHex: string | null;
    failed: boolean;
    processed: number;
    total: number;
  }) => void;
}

export interface HashImagesResult {
  results: HashImageOutput[];
  failedIds: number[];
  aborted: boolean;
}

async function hashImageOnMainThread(url: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = HASH_DIFF_GRID_SIZE;
        canvas.height = HASH_DIFF_GRID_SIZE;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          reject(new Error('Failed to acquire 2d canvas context'));
          return;
        }
        ctx.drawImage(img, 0, 0, HASH_DIFF_GRID_SIZE, HASH_DIFF_GRID_SIZE);
        const data = ctx.getImageData(0, 0, HASH_DIFF_GRID_SIZE, HASH_DIFF_GRID_SIZE).data;
        resolve(computeDifferenceHashFromRgba(data, HASH_DIFF_GRID_SIZE).hex);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    };
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

async function hashImagesFallback(
  items: HashImageInput[],
  options: HashImagesOptions,
): Promise<HashImagesResult> {
  const concurrency = Math.max(1, options.concurrency ?? 8);
  const maxRetries = options.maxRetries ?? 2;
  const total = items.length;
  const results: HashImageOutput[] = [];
  const failedIds: number[] = [];
  let cursor = 0;
  let processed = 0;

  async function loop(): Promise<void> {
    while (cursor < total && !options.signal?.aborted) {
      const idx = cursor++;
      const item = items[idx];
      if (!item) continue;

      let hashHex: string | null = null;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (options.signal?.aborted) break;
        try {
          hashHex = await hashImageOnMainThread(item.url);
          break;
        } catch {
          if (attempt < maxRetries) {
            await new Promise((r) => setTimeout(r, 100 * (attempt + 1)));
          }
        }
      }

      if (options.signal?.aborted) break;

      processed++;
      const failed = hashHex === null;
      if (failed) failedIds.push(item.id);
      results.push({ id: item.id, hashHex });
      options.onProgress?.({ id: item.id, hashHex, failed, processed, total });
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(1, total)) }, () => loop()),
  );

  return {
    results,
    failedIds,
    aborted: Boolean(options.signal?.aborted),
  };
}

/**
 * Main-thread bridge to `background.worker.ts`:
 * - Supplies an unthrottled `TimerAdapter` for `RateLimiter` and `ReliableVkApiClient`
 *   so long tasks run at full speed in hidden desktop browser tabs without HackTimer.
 * - Offloads perceptual hashing and duplicate clustering to the Web Worker, with
 *   transparent main-thread fallback if Worker or OffscreenCanvas is unavailable.
 */
export class BackgroundWorkerClient {
  private worker: Worker | null = null;
  private nextTimerId = 1;
  private nextJobId = 1;

  private readonly timerCallbacks = new Map<number, () => void>();
  private readonly hashJobs = new Map<
    string,
    {
      resolve: (res: HashImagesResult) => void;
      reject: (err: Error) => void;
      onProgress?: HashImagesOptions['onProgress'];
    }
  >();
  private readonly clusterJobs = new Map<
    string,
    {
      resolve: (groups: DuplicateCluster[]) => void;
      reject: (err: Error) => void;
    }
  >();

  constructor(workerFactory?: () => Worker) {
    if (workerFactory) {
      this.attachWorker(workerFactory());
    } else if (typeof Worker !== 'undefined') {
      try {
        const w = new Worker(new URL('./background.worker.ts', import.meta.url), {
          type: 'module',
        });
        this.attachWorker(w);
      } catch {
        this.worker = null;
      }
    }
  }

  get hasWorker(): boolean {
    return this.worker !== null;
  }

  private attachWorker(worker: Worker): void {
    this.worker = worker;
    worker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      this.handleMessage(event.data);
    };
    worker.onerror = () => {
      // Fallback gracefully if worker crashes
      this.worker = null;
    };
  }

  private post(msg: WorkerInboundMessage): void {
    this.worker?.postMessage(msg);
  }

  private handleMessage(msg: WorkerOutboundMessage): void {
    switch (msg.type) {
      case 'TIMER_FIRED': {
        const cb = this.timerCallbacks.get(msg.id);
        if (cb) {
          this.timerCallbacks.delete(msg.id);
          cb();
        }
        break;
      }
      case 'HASH_PROGRESS': {
        this.hashJobs.get(msg.jobId)?.onProgress?.({
          id: msg.id,
          hashHex: msg.hashHex,
          failed: msg.failed,
          processed: msg.processed,
          total: msg.total,
        });
        break;
      }
      case 'HASH_DONE': {
        const job = this.hashJobs.get(msg.jobId);
        if (job) {
          this.hashJobs.delete(msg.jobId);
          job.resolve({
            results: msg.results,
            failedIds: msg.failedIds,
            aborted: msg.aborted,
          });
        }
        break;
      }
      case 'CLUSTER_DONE': {
        const job = this.clusterJobs.get(msg.jobId);
        if (job) {
          this.clusterJobs.delete(msg.jobId);
          job.resolve(msg.groups);
        }
        break;
      }
      case 'WORKER_ERROR': {
        const hashJob = this.hashJobs.get(msg.jobId);
        if (hashJob) {
          this.hashJobs.delete(msg.jobId);
          hashJob.reject(new Error(msg.message));
        }
        const clusterJob = this.clusterJobs.get(msg.jobId);
        if (clusterJob) {
          this.clusterJobs.delete(msg.jobId);
          clusterJob.reject(new Error(msg.message));
        }
        break;
      }
    }
  }

  createTimerAdapter(): TimerAdapter {
    return {
      setTimeout: (cb: () => void, delayMs: number): number => {
        if (!this.worker) {
          return globalThis.setTimeout(cb, delayMs) as unknown as number;
        }
        const id = this.nextTimerId++;
        this.timerCallbacks.set(id, cb);
        this.post({ type: 'SET_TIMER', id, delayMs });
        return id;
      },
      clearTimeout: (id: number): void => {
        if (!this.worker) {
          globalThis.clearTimeout(id);
          return;
        }
        if (this.timerCallbacks.delete(id)) {
          this.post({ type: 'CLEAR_TIMER', id });
        }
      },
      now: () => Date.now(),
    };
  }

  async hashImages(
    items: HashImageInput[],
    options: HashImagesOptions = {},
  ): Promise<HashImagesResult> {
    if (!this.worker || typeof OffscreenCanvas === 'undefined') {
      return hashImagesFallback(items, options);
    }

    const jobId = `hash_${this.nextJobId++}`;
    try {
      return await new Promise<HashImagesResult>((resolve, reject) => {
        const onAbort = () => {
          this.post({ type: 'ABORT_JOB', jobId });
        };

        if (options.signal?.aborted) {
          resolve({ results: [], failedIds: [], aborted: true });
          return;
        }

        options.signal?.addEventListener('abort', onAbort, { once: true });

        this.hashJobs.set(jobId, {
          resolve: (res) => {
            options.signal?.removeEventListener('abort', onAbort);
            resolve(res);
          },
          reject: (err) => {
            options.signal?.removeEventListener('abort', onAbort);
            reject(err);
          },
          onProgress: options.onProgress,
        });

        this.post({
          type: 'HASH_IMAGES',
          jobId,
          items,
          concurrency: options.concurrency ?? 10,
          maxRetries: options.maxRetries ?? 2,
        });
      });
    } catch {
      return hashImagesFallback(items, options);
    }
  }

  async clusterDuplicates(
    items: DuplicateCandidate[],
    threshold: number,
  ): Promise<DuplicateCluster[]> {
    if (!this.worker) {
      return clusterDuplicates(items, threshold);
    }

    const jobId = `cluster_${this.nextJobId++}`;
    return new Promise<DuplicateCluster[]>((resolve, reject) => {
      this.clusterJobs.set(jobId, { resolve, reject });
      this.post({ type: 'CLUSTER_DUPLICATES', jobId, items, threshold });
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.timerCallbacks.clear();
    this.hashJobs.clear();
    this.clusterJobs.clear();
  }
}
