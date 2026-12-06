import {
  clusterDuplicates,
  computeDifferenceHashFromRgba,
  HASH_DIFF_GRID_SIZE,
} from './perceptualHash';
import type {
  HashImageInput,
  HashImageOutput,
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from './protocol';

const timers = new Map<number, ReturnType<typeof setTimeout>>();
const abortedJobs = new Set<string>();

function post(msg: WorkerOutboundMessage): void {
  self.postMessage(msg);
}

async function hashSingleImage(
  url: string,
  ctx: OffscreenCanvasRenderingContext2D,
): Promise<string> {
  const response = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const blob = await response.blob();
  const bitmap = await createImageBitmap(blob);
  try {
    ctx.clearRect(0, 0, HASH_DIFF_GRID_SIZE, HASH_DIFF_GRID_SIZE);
    ctx.drawImage(bitmap, 0, 0, HASH_DIFF_GRID_SIZE, HASH_DIFF_GRID_SIZE);
    const imageData = ctx.getImageData(0, 0, HASH_DIFF_GRID_SIZE, HASH_DIFF_GRID_SIZE);
    return computeDifferenceHashFromRgba(imageData.data, HASH_DIFF_GRID_SIZE).hex;
  } finally {
    bitmap.close();
  }
}

async function runHashJob(
  jobId: string,
  items: HashImageInput[],
  concurrency: number,
  maxRetries: number,
): Promise<void> {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
    post({
      type: 'WORKER_ERROR',
      jobId,
      message: 'OffscreenCanvas or createImageBitmap unavailable in worker',
    });
    return;
  }

  const total = items.length;
  const results: HashImageOutput[] = [];
  const failedIds: number[] = [];
  let cursor = 0;
  let processed = 0;

  const workerCount = Math.max(1, Math.min(concurrency, Math.max(1, total)));

  async function workerLoop(): Promise<void> {
    const canvas = new OffscreenCanvas(HASH_DIFF_GRID_SIZE, HASH_DIFF_GRID_SIZE);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Failed to acquire 2d OffscreenCanvas context');
    }

    while (cursor < total && !abortedJobs.has(jobId)) {
      const idx = cursor++;
      const item = items[idx];
      if (!item) continue;

      let hashHex: string | null = null;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (abortedJobs.has(jobId)) break;
        try {
          hashHex = await hashSingleImage(item.url, ctx);
          break;
        } catch {
          if (attempt < maxRetries) {
            await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
          }
        }
      }

      if (abortedJobs.has(jobId)) break;

      processed++;
      const failed = hashHex === null;
      if (failed) {
        failedIds.push(item.id);
      }
      results.push({ id: item.id, hashHex });
      post({
        type: 'HASH_PROGRESS',
        jobId,
        id: item.id,
        hashHex,
        failed,
        processed,
        total,
      });
    }
  }

  try {
    await Promise.all(Array.from({ length: workerCount }, () => workerLoop()));
    const aborted = abortedJobs.has(jobId);
    abortedJobs.delete(jobId);
    post({
      type: 'HASH_DONE',
      jobId,
      results,
      failedIds,
      aborted,
    });
  } catch (err) {
    abortedJobs.delete(jobId);
    post({
      type: 'WORKER_ERROR',
      jobId,
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

self.onmessage = (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;

  switch (msg.type) {
    case 'SET_TIMER': {
      const existing = timers.get(msg.id);
      if (existing !== undefined) {
        clearTimeout(existing);
      }
      const handle = setTimeout(() => {
        timers.delete(msg.id);
        post({ type: 'TIMER_FIRED', id: msg.id });
      }, Math.max(0, msg.delayMs));
      timers.set(msg.id, handle);
      break;
    }
    case 'CLEAR_TIMER': {
      const handle = timers.get(msg.id);
      if (handle !== undefined) {
        clearTimeout(handle);
        timers.delete(msg.id);
      }
      break;
    }
    case 'ABORT_JOB': {
      abortedJobs.add(msg.jobId);
      break;
    }
    case 'HASH_IMAGES': {
      abortedJobs.delete(msg.jobId);
      void runHashJob(msg.jobId, msg.items, msg.concurrency, msg.maxRetries);
      break;
    }
    case 'CLUSTER_DUPLICATES': {
      try {
        const groups = clusterDuplicates(msg.items, msg.threshold);
        post({ type: 'CLUSTER_DONE', jobId: msg.jobId, groups });
      } catch (err) {
        post({
          type: 'WORKER_ERROR',
          jobId: msg.jobId,
          message: err instanceof Error ? err.message : String(err),
        });
      }
      break;
    }
  }
};
