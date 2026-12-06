import type { TaskCheckpoint, TaskStatus, TaskType, UndoRecord } from '../domain/types';
import type { TaskDb } from '../storage/taskDb';

export type PauseReason = 'manual' | 'offline' | 'background' | 'auth' | 'captcha' | null;

export interface TaskSnapshot {
  id: string | null;
  type: TaskType | null;
  status: TaskStatus;
  label: string;
  processed: number;
  total: number;
  percent: number;
  failedCount: number;
  errorMessage: string | null;
  pauseReason: PauseReason;
  etaSeconds: number | null;
}

export interface TaskProgressUpdate {
  processed: number;
  total: number;
  failedCount?: number;
  label?: string;
}

export interface TaskCheckpointInput {
  totalItems: number;
  processedItems: number;
  failedItemIds: number[];
  payload: Record<string, unknown>;
  accumulatedUndoItems?: TaskCheckpoint['accumulatedUndoItems'];
}

export interface TaskExecutionContext {
  readonly taskId: string;
  readonly signal: AbortSignal;
  isPaused(): boolean;
  waitIfPaused(): Promise<void>;
  reportProgress(update: TaskProgressUpdate): void;
  saveCheckpoint(input: TaskCheckpointInput): Promise<void>;
}

export interface TaskRunResult {
  undoRecord?: UndoRecord | null;
}

export interface TaskDefinition {
  id?: string;
  type: TaskType;
  ownerId: number;
  label: string;
  total: number;
  run: (ctx: TaskExecutionContext) => Promise<TaskRunResult | void>;
  buildPartialUndo?: () => UndoRecord | null;
}

export interface TaskEngineOptions {
  taskDb: TaskDb;
  isMobileWebView?: boolean;
  baseDocumentTitle?: string;
}

type SnapshotListener = (snapshot: TaskSnapshot) => void;

const IDLE_SNAPSHOT: TaskSnapshot = {
  id: null,
  type: null,
  status: 'idle',
  label: '',
  processed: 0,
  total: 0,
  percent: 0,
  failedCount: 0,
  errorMessage: null,
  pauseReason: null,
  etaSeconds: null,
};

function createAbortError(): Error {
  const err = new Error('Task aborted');
  err.name = 'AbortError';
  return err;
}

export class TaskEngine {
  private readonly taskDb: TaskDb;
  private readonly isMobileWebView: boolean;
  private readonly baseTitle: string;

  private snapshot: TaskSnapshot = { ...IDLE_SNAPSHOT };
  private readonly listeners = new Set<SnapshotListener>();

  private activeController: AbortController | null = null;
  private resumeWaiters: Array<() => void> = [];
  private latestCheckpoint: TaskCheckpoint | null = null;
  private releaseWebLock: (() => void) | null = null;
  private lifecycleAttached = false;
  private activeElapsedMs = 0;
  private runSegmentStartMs: number | null = null;

  constructor(options: TaskEngineOptions) {
    this.taskDb = options.taskDb;
    this.isMobileWebView = options.isMobileWebView ?? false;
    this.baseTitle =
      options.baseDocumentTitle ??
      (typeof document !== 'undefined' && document.title ? document.title : 'Перенос Фото 4.0');
  }

  getSnapshot(): TaskSnapshot {
    return { ...this.snapshot };
  }

  get isBusy(): boolean {
    return this.snapshot.status === 'running' || this.snapshot.status === 'paused';
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private computeEtaSeconds(next: TaskSnapshot): number | null {
    if (
      next.status !== 'running' ||
      next.total <= 0 ||
      next.processed < 3 ||
      next.processed >= next.total
    ) {
      return null;
    }
    const now = Date.now();
    const elapsedMs =
      this.activeElapsedMs + (this.runSegmentStartMs !== null ? now - this.runSegmentStartMs : 0);
    if (elapsedMs < 1500) {
      return null;
    }
    const itemsPerSec = next.processed / (elapsedMs / 1000);
    if (itemsPerSec <= 0) return null;
    return Math.max(1, Math.round((next.total - next.processed) / itemsPerSec));
  }

  private emit(patch: Partial<TaskSnapshot>): void {
    const next: TaskSnapshot = { ...this.snapshot, ...patch };
    next.percent =
      next.total > 0
        ? Math.min(100, Math.round((next.processed / next.total) * 100))
        : 0;
    next.etaSeconds = this.computeEtaSeconds(next);
    this.snapshot = next;

    this.updateDocumentTitle();
    for (const listener of this.listeners) {
      listener(this.getSnapshot());
    }
  }

  private updateDocumentTitle(): void {
    if (typeof document === 'undefined') return;
    if (this.snapshot.status === 'running') {
      document.title = `[${this.snapshot.percent}%] ${this.baseTitle}`;
    } else if (this.snapshot.status === 'paused') {
      document.title = `[⏸ ${this.snapshot.percent}%] ${this.baseTitle}`;
    } else {
      document.title = this.baseTitle;
    }
  }

  private acquireWebLock(): void {
    if (typeof navigator === 'undefined' || !('locks' in navigator)) return;
    if (this.releaseWebLock) return;

    void navigator.locks
      .request('movephotos-active-task', () => {
        return new Promise<void>((resolve) => {
          this.releaseWebLock = resolve;
        });
      })
      .catch(() => undefined);
  }

  private clearWebLock(): void {
    if (this.releaseWebLock) {
      this.releaseWebLock();
      this.releaseWebLock = null;
    }
  }

  private readonly onOffline = () => {
    if (this.snapshot.status === 'running') {
      this.pause('offline');
    }
  };

  private readonly onOnline = () => {
    if (this.snapshot.status === 'paused' && this.snapshot.pauseReason === 'offline') {
      this.resume();
    }
  };

  private readonly onVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden' && this.isBusy) {
      if (this.isMobileWebView && this.snapshot.status === 'running') {
        this.pause('background');
      } else if (this.latestCheckpoint) {
        void this.taskDb.saveCheckpoint({
          ...this.latestCheckpoint,
          updatedAt: Date.now(),
        });
      }
    }
  };

  private readonly onPageHide = () => {
    if (this.isBusy && this.latestCheckpoint) {
      void this.taskDb.saveCheckpoint({
        ...this.latestCheckpoint,
        status: 'paused',
        updatedAt: Date.now(),
      });
    }
  };

  attachLifecycleHooks(): void {
    if (this.lifecycleAttached || typeof window === 'undefined') return;
    this.lifecycleAttached = true;
    window.addEventListener('offline', this.onOffline);
    window.addEventListener('online', this.onOnline);
    window.addEventListener('pagehide', this.onPageHide);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  detachLifecycleHooks(): void {
    if (!this.lifecycleAttached || typeof window === 'undefined') return;
    this.lifecycleAttached = false;
    window.removeEventListener('offline', this.onOffline);
    window.removeEventListener('online', this.onOnline);
    window.removeEventListener('pagehide', this.onPageHide);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  pause(reason: Exclude<PauseReason, null> = 'manual'): void {
    if (this.snapshot.status !== 'running') return;
    if (this.runSegmentStartMs !== null) {
      this.activeElapsedMs += Math.max(0, Date.now() - this.runSegmentStartMs);
      this.runSegmentStartMs = null;
    }
    this.emit({ status: 'paused', pauseReason: reason });

    if (this.latestCheckpoint) {
      const pausedCp: TaskCheckpoint = {
        ...this.latestCheckpoint,
        status: 'paused',
        updatedAt: Date.now(),
      };
      this.latestCheckpoint = pausedCp;
      void this.taskDb.saveCheckpoint(pausedCp);
    }
  }

  resume(): void {
    if (this.snapshot.status !== 'paused') return;
    this.runSegmentStartMs = Date.now();
    this.emit({ status: 'running', pauseReason: null });

    if (this.latestCheckpoint) {
      const runningCp: TaskCheckpoint = {
        ...this.latestCheckpoint,
        status: 'running',
        updatedAt: Date.now(),
      };
      this.latestCheckpoint = runningCp;
      void this.taskDb.saveCheckpoint(runningCp);
    }

    const waiters = this.resumeWaiters.splice(0);
    for (const wake of waiters) {
      wake();
    }
  }

  /**
   * Resolves `true` once the paused task resumes, or `false` if aborted/terminated.
   */
  async waitUntilResumed(): Promise<boolean> {
    while (this.snapshot.status === 'paused') {
      await new Promise<void>((resolve) => {
        this.resumeWaiters.push(resolve);
      });
    }
    return this.snapshot.status === 'running' && !this.activeController?.signal.aborted;
  }

  abort(): void {
    if (!this.isBusy) return;
    this.activeController?.abort();

    // Wake any paused waitIfPaused() promises so they exit with AbortError
    const waiters = this.resumeWaiters.splice(0);
    for (const wake of waiters) {
      wake();
    }
  }

  reset(): void {
    if (this.isBusy) {
      this.abort();
    }
    this.latestCheckpoint = null;
    this.emit({ ...IDLE_SNAPSHOT });
  }

  async runTask(def: TaskDefinition): Promise<TaskSnapshot> {
    if (this.isBusy) {
      throw new Error('Another task is already active');
    }

    const taskId = def.id ?? `task_${def.type}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const createdAt = Date.now();
    const controller = new AbortController();
    this.activeController = controller;
    this.latestCheckpoint = null;
    this.activeElapsedMs = 0;
    this.runSegmentStartMs = Date.now();

    this.acquireWebLock();
    this.emit({
      id: taskId,
      type: def.type,
      status: 'running',
      label: def.label,
      processed: 0,
      total: def.total,
      failedCount: 0,
      errorMessage: null,
      pauseReason: null,
    });

    const ctx: TaskExecutionContext = {
      taskId,
      signal: controller.signal,
      isPaused: () => this.snapshot.status === 'paused',
      waitIfPaused: async () => {
        if (controller.signal.aborted) {
          throw createAbortError();
        }
        while (this.snapshot.status === 'paused') {
          await new Promise<void>((resolve) => {
            this.resumeWaiters.push(resolve);
          });
          if (controller.signal.aborted) {
            throw createAbortError();
          }
        }
      },
      reportProgress: (update: TaskProgressUpdate) => {
        if (this.snapshot.id !== taskId) return;
        this.emit({
          processed: update.processed,
          total: update.total,
          failedCount: update.failedCount ?? this.snapshot.failedCount,
          label: update.label ?? this.snapshot.label,
        });
      },
      saveCheckpoint: async (input: TaskCheckpointInput) => {
        const cp: TaskCheckpoint = {
          id: taskId,
          type: def.type,
          status: this.snapshot.status === 'paused' ? 'paused' : 'running',
          ownerId: def.ownerId,
          createdAt,
          updatedAt: Date.now(),
          totalItems: input.totalItems,
          processedItems: input.processedItems,
          failedItemIds: input.failedItemIds,
          payload: input.payload,
          accumulatedUndoItems: input.accumulatedUndoItems,
        };
        this.latestCheckpoint = cp;
        await this.taskDb.saveCheckpoint(cp);
      },
    };

    try {
      const result = await def.run(ctx);
      if (controller.signal.aborted) {
        const partialUndo = def.buildPartialUndo?.() ?? result?.undoRecord ?? null;
        if (partialUndo) {
          await this.taskDb.pushUndoRecord(partialUndo);
        }
        await this.taskDb.deleteCheckpoint(taskId);
        this.emit({ status: 'aborted', pauseReason: null });
      } else {
        if (result?.undoRecord) {
          await this.taskDb.pushUndoRecord(result.undoRecord);
        }
        await this.taskDb.deleteCheckpoint(taskId);
        this.emit({
          status: 'completed',
          pauseReason: null,
          processed: Math.max(this.snapshot.processed, this.snapshot.total),
        });
      }
    } catch (err) {
      const isAbort =
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError');

      if (isAbort) {
        const partialUndo = def.buildPartialUndo?.() ?? null;
        if (partialUndo) {
          await this.taskDb.pushUndoRecord(partialUndo);
        }
        await this.taskDb.deleteCheckpoint(taskId);
        this.emit({ status: 'aborted', pauseReason: null });
      } else {
        const errorMessage = err instanceof Error ? err.message : String(err);
        const cp = this.latestCheckpoint as TaskCheckpoint | null;
        if (cp) {
          await this.taskDb.saveCheckpoint({
            ...cp,
            status: 'failed',
            updatedAt: Date.now(),
          });
        }
        this.emit({
          status: 'failed',
          pauseReason: null,
          errorMessage,
        });
      }
    } finally {
      this.activeController = null;
      this.runSegmentStartMs = null;
      this.clearWebLock();
    }

    return this.getSnapshot();
  }
}
