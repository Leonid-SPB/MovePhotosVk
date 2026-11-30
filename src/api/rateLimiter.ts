import { APP_CONFIG } from '../config/constants';

export type RequestPriority = 'high' | 'normal';

export interface TimerAdapter {
  setTimeout(callback: () => void, delayMs: number): number;
  clearTimeout(id: number): void;
  now(): number;
}

export const defaultTimerAdapter: TimerAdapter = {
  setTimeout: (cb, ms) => globalThis.setTimeout(cb, ms) as unknown as number,
  clearTimeout: (id) => globalThis.clearTimeout(id),
  now: () => Date.now(),
};

export interface RateLimiterOptions {
  maxCallsPerWindow?: number;
  windowMs?: number;
  minSpacingMs?: number;
  timer?: TimerAdapter;
}

export interface ScheduleOptions {
  priority?: RequestPriority;
  signal?: AbortSignal;
}

interface QueueEntry {
  priority: RequestPriority;
  run: () => void;
  abort: () => void;
  cleanupSignal: () => void;
}

function createAbortError(): Error {
  const err = new Error('Request aborted');
  err.name = 'AbortError';
  return err;
}

/**
 * Sliding-window + minimum-spacing rate limiter enforcing VK API call budgets
 * (default <= 3 calls/sec) with priority lanes, global pause/backoff,
 * AbortSignal cancellation, and a pluggable timer adapter (for Web Worker ticks).
 */
export class RateLimiter {
  private readonly maxCallsPerWindow: number;
  private readonly windowMs: number;
  private readonly minSpacingMs: number;
  private timer: TimerAdapter;

  private readonly highQueue: QueueEntry[] = [];
  private readonly normalQueue: QueueEntry[] = [];
  private readonly timestamps: number[] = [];

  private paused = false;
  private backoffUntil = 0;
  private scheduledTimerId: number | null = null;

  constructor(options: RateLimiterOptions = {}) {
    this.maxCallsPerWindow = options.maxCallsPerWindow ?? APP_CONFIG.API_MAX_CALLS_PER_SEC;
    this.windowMs = options.windowMs ?? 1000;
    this.minSpacingMs =
      options.minSpacingMs ?? Math.ceil(this.windowMs / this.maxCallsPerWindow);
    this.timer = options.timer ?? defaultTimerAdapter;
  }

  setTimerAdapter(timer: TimerAdapter): void {
    if (this.scheduledTimerId !== null) {
      this.timer.clearTimeout(this.scheduledTimerId);
      this.scheduledTimerId = null;
    }
    this.timer = timer;
    this.drain();
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get pendingCount(): number {
    return this.highQueue.length + this.normalQueue.length;
  }

  pause(): void {
    this.paused = true;
    if (this.scheduledTimerId !== null) {
      this.timer.clearTimeout(this.scheduledTimerId);
      this.scheduledTimerId = null;
    }
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.drain();
  }

  backoff(delayMs: number): void {
    const target = this.timer.now() + Math.max(0, delayMs);
    if (target > this.backoffUntil) {
      this.backoffUntil = target;
    }
    if (this.scheduledTimerId !== null) {
      this.timer.clearTimeout(this.scheduledTimerId);
      this.scheduledTimerId = null;
    }
    this.drain();
  }

  schedule<T>(fn: () => Promise<T> | T, options: ScheduleOptions = {}): Promise<T> {
    const priority = options.priority ?? 'normal';
    const signal = options.signal;

    if (signal?.aborted) {
      return Promise.reject(createAbortError());
    }

    return new Promise<T>((resolve, reject) => {
      let settled = false;

      const onAbort = () => {
        if (settled) return;
        settled = true;
        this.removeEntry(entry);
        reject(createAbortError());
      };

      const entry: QueueEntry = {
        priority,
        run: () => {
          if (settled) return;
          settled = true;
          entry.cleanupSignal();
          Promise.resolve()
            .then(fn)
            .then(resolve, reject);
        },
        abort: onAbort,
        cleanupSignal: () => {
          signal?.removeEventListener('abort', onAbort);
        },
      };

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      if (priority === 'high') {
        this.highQueue.push(entry);
      } else {
        this.normalQueue.push(entry);
      }

      this.drain();
    });
  }

  clearPending(): void {
    const all = [...this.highQueue.splice(0), ...this.normalQueue.splice(0)];
    for (const entry of all) {
      entry.cleanupSignal();
      entry.abort();
    }
    if (this.scheduledTimerId !== null) {
      this.timer.clearTimeout(this.scheduledTimerId);
      this.scheduledTimerId = null;
    }
  }

  private removeEntry(target: QueueEntry): void {
    const queue = target.priority === 'high' ? this.highQueue : this.normalQueue;
    const idx = queue.indexOf(target);
    if (idx !== -1) {
      queue.splice(idx, 1);
    }
  }

  private dequeueNext(): QueueEntry | undefined {
    return this.highQueue.shift() ?? this.normalQueue.shift();
  }

  private pruneTimestamps(now: number): void {
    while (this.timestamps.length > 0 && now - (this.timestamps[0] ?? 0) >= this.windowMs) {
      this.timestamps.shift();
    }
  }

  private computeWaitMs(now: number): number {
    this.pruneTimestamps(now);

    let waitMs = 0;

    if (this.backoffUntil > now) {
      waitMs = Math.max(waitMs, this.backoffUntil - now);
    }

    if (this.timestamps.length >= this.maxCallsPerWindow) {
      const oldest = this.timestamps[0] ?? now;
      waitMs = Math.max(waitMs, this.windowMs - (now - oldest));
    }

    if (this.timestamps.length > 0 && this.minSpacingMs > 0) {
      const latest = this.timestamps[this.timestamps.length - 1] ?? now;
      waitMs = Math.max(waitMs, this.minSpacingMs - (now - latest));
    }

    return waitMs;
  }

  private drain(): void {
    if (this.paused || this.pendingCount === 0) {
      return;
    }

    const now = this.timer.now();
    const waitMs = this.computeWaitMs(now);

    if (waitMs <= 0) {
      const next = this.dequeueNext();
      if (!next) return;
      this.timestamps.push(now);
      next.run();

      if (this.pendingCount > 0) {
        this.drain();
      }
      return;
    }

    if (this.scheduledTimerId === null) {
      this.scheduledTimerId = this.timer.setTimeout(() => {
        this.scheduledTimerId = null;
        this.drain();
      }, waitMs);
    }
  }
}
