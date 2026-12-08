import { APP_CONFIG, SERVICE_ALBUM_IDS } from '../config/constants';
import type { VkApiEndpoints } from '../api/endpoints';
import type { MovedPhotoRecord, TaskCheckpoint, UndoRecord } from '../domain/types';
import type { TaskDb } from '../storage/taskDb';
import type { TaskEngine, TaskSnapshot } from './taskEngine';

const NON_REVERSIBLE_SOURCE_ALBUMS = new Set<number>([
  SERVICE_ALBUM_IDS.SAVED,
  SERVICE_ALBUM_IDS.PROFILE,
  SERVICE_ALBUM_IDS.TAGGED,
]);

/**
 * VK API `photos.move` cannot move photos back into Saved (-15), Profile (-6), or Tagged (-9000).
 * Regular albums (> 0) and User Wall (-7) are valid move targets and therefore reversible.
 */
export function isAlbumMoveReversible(fromAlbumId: number): boolean {
  return !NON_REVERSIBLE_SOURCE_ALBUMS.has(fromAlbumId);
}

/**
 * Creates a single UndoRecord representing an entire batch move operation
 * (e.g., 35 selected photos or all 800+ photos from an album).
 */
export function createMoveUndoRecord(params: {
  ownerId: number;
  movedItems: MovedPhotoRecord[];
  srcAlbumTitle: string;
  dstAlbumTitle: string;
}): UndoRecord | null {
  if (params.movedItems.length === 0) {
    return null;
  }

  const reversibleItems = params.movedItems.filter((item) =>
    isAlbumMoveReversible(item.fromAlbumId),
  );
  const nonReversibleCount = params.movedItems.length - reversibleItems.length;
  const reversible = reversibleItems.length > 0;
  const partialReversible = reversible && nonReversibleCount > 0;

  return {
    id: `undo_move_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    ownerId: params.ownerId,
    type: 'move',
    reversible,
    partialReversible: partialReversible || undefined,
    nonReversibleCount: nonReversibleCount > 0 ? nonReversibleCount : undefined,
    nonReversibleReason: nonReversibleCount > 0 ? 'service_album_source' : undefined,
    summary: {
      totalMovedOrReordered: params.movedItems.length,
      srcAlbumTitle: params.srcAlbumTitle,
      dstAlbumTitle: params.dstAlbumTitle,
    },
    movedItems: reversibleItems,
  };
}

/**
 * Creates a single UndoRecord representing a full album reorder operation.
 */
export function createReorderUndoRecord(params: {
  ownerId: number;
  albumId: number;
  albumTitle: string;
  previousPhotoIds: number[];
}): UndoRecord | null {
  if (params.previousPhotoIds.length < 2) {
    return null;
  }

  return {
    id: `undo_reorder_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    ownerId: params.ownerId,
    type: 'reorder',
    reversible: true,
    summary: {
      totalMovedOrReordered: params.previousPhotoIds.length,
      srcAlbumTitle: params.albumTitle,
    },
    previousOrder: {
      albumId: params.albumId,
      photoIds: [...params.previousPhotoIds],
    },
  };
}

export interface UndoExecutionResult {
  snapshot: TaskSnapshot;
  restoredCount: number;
  failedCount: number;
}

interface UndoMoveCheckpointPayload {
  undoRecordId: string;
  remainingItems: MovedPhotoRecord[];
  restoredCount: number;
}

interface UndoReorderCheckpointPayload {
  undoRecordId: string;
  albumId: number;
  afterId: number;
  remainingPhotoIds: number[];
  restoredCount: number;
}

async function runUndoMoveBatches(params: {
  taskId?: string;
  undoRecordId: string;
  originalRecord?: UndoRecord;
  ownerId: number;
  initialRemainingItems: MovedPhotoRecord[];
  totalItems: number;
  initialRestoredCount: number;
  initialFailedIds: number[];
  endpoints: VkApiEndpoints;
  taskEngine: TaskEngine;
  taskDb: TaskDb;
  label: string;
}): Promise<UndoExecutionResult> {
  const remainingQueue: MovedPhotoRecord[] = params.initialRemainingItems.filter((item) =>
    isAlbumMoveReversible(item.fromAlbumId),
  );
  let restoredCount = params.initialRestoredCount;
  const failedIds = [...params.initialFailedIds];
  const total = params.totalItems;

  const persistRemainingUndo = async () => {
    if (!params.originalRecord) return;
    if (remainingQueue.length === 0) {
      await params.taskDb.deleteUndoRecord(params.undoRecordId);
    } else {
      await params.taskDb.pushUndoRecord({
        ...params.originalRecord,
        movedItems: [...remainingQueue],
      });
    }
  };

  const snapshot = await params.taskEngine.runTask({
    id: params.taskId,
    type: 'undo_move',
    ownerId: params.ownerId,
    label: params.label,
    total,
    run: async (ctx) => {
      ctx.reportProgress({
        processed: restoredCount + failedIds.length,
        total,
        failedCount: failedIds.length,
      });

      while (remainingQueue.length > 0) {
        await ctx.waitIfPaused();

        // Pick next contiguous/grouped target album batch (up to 25 photos)
        const targetAlbumId = remainingQueue[0]?.fromAlbumId;
        if (targetAlbumId === undefined) break;

        const batchItems: MovedPhotoRecord[] = [];
        for (let i = 0; i < remainingQueue.length && batchItems.length < APP_CONFIG.EXECUTE_MOVE_BATCH_SIZE; i++) {
          const candidate = remainingQueue[i];
          if (candidate && candidate.fromAlbumId === targetAlbumId) {
            batchItems.push(candidate);
          }
        }

        const batchPhotoIds = batchItems.map((b) => b.photoId);
        const results = await params.endpoints.movePhotoList(
          params.ownerId,
          targetAlbumId,
          batchPhotoIds,
          { signal: ctx.signal },
        );

        const handledIds = new Set<number>();
        for (const r of results) {
          handledIds.add(r.id);
          if (r.ok) {
            restoredCount++;
          } else {
            failedIds.push(r.id);
          }
        }

        // Remove processed batch items from remainingQueue
        for (let i = remainingQueue.length - 1; i >= 0; i--) {
          const entry = remainingQueue[i];
          if (entry && handledIds.has(entry.photoId)) {
            remainingQueue.splice(i, 1);
          }
        }

        ctx.reportProgress({
          processed: restoredCount + failedIds.length,
          total,
          failedCount: failedIds.length,
        });

        // Persist resumable checkpoint in IndexedDB after every batch
        const payload: UndoMoveCheckpointPayload = {
          undoRecordId: params.undoRecordId,
          remainingItems: [...remainingQueue],
          restoredCount,
        };
        await ctx.saveCheckpoint({
          totalItems: total,
          processedItems: restoredCount + failedIds.length,
          failedItemIds: [...failedIds],
          payload: payload as unknown as Record<string, unknown>,
        });
      }

      return { undoRecord: null };
    },
  });

  if (snapshot.status === 'completed') {
    await params.taskDb.deleteUndoRecord(params.undoRecordId);
  } else {
    // Shrink persisted UndoRecord to remaining items so re-running never repeats completed work
    await persistRemainingUndo();
  }

  return {
    snapshot,
    restoredCount,
    failedCount: failedIds.length,
  };
}

async function runUndoReorderBatches(params: {
  taskId?: string;
  undoRecordId: string;
  ownerId: number;
  albumId: number;
  initialAfterId: number;
  initialRemainingIds: number[];
  totalItems: number;
  initialRestoredCount: number;
  initialFailedIds: number[];
  endpoints: VkApiEndpoints;
  taskEngine: TaskEngine;
  taskDb: TaskDb;
  label: string;
}): Promise<UndoExecutionResult> {
  let afterId = params.initialAfterId;
  const remainingIds = [...params.initialRemainingIds];
  let restoredCount = params.initialRestoredCount;
  const failedIds = [...params.initialFailedIds];
  const total = params.totalItems;

  const snapshot = await params.taskEngine.runTask({
    id: params.taskId,
    type: 'undo_reorder',
    ownerId: params.ownerId,
    label: params.label,
    total,
    run: async (ctx) => {
      ctx.reportProgress({
        processed: restoredCount,
        total,
        failedCount: failedIds.length,
      });

      while (remainingIds.length > 0) {
        await ctx.waitIfPaused();

        const batch = remainingIds.slice(0, APP_CONFIG.EXECUTE_REORDER_BATCH_SIZE);
        const res = await params.endpoints.reorderPhotoList(params.ownerId, afterId, batch, {
          signal: ctx.signal,
        });

        const advanced = Math.min(batch.length, res.count);
        remainingIds.splice(0, advanced);
        restoredCount += advanced;
        afterId = res.lastId || batch[advanced - 1] || afterId;

        const payload: UndoReorderCheckpointPayload = {
          undoRecordId: params.undoRecordId,
          albumId: params.albumId,
          afterId,
          remainingPhotoIds: [...remainingIds],
          restoredCount,
        };

        if (res.errorCode) {
          const failedSlice = batch.slice(advanced);
          failedIds.push(...failedSlice);
          await ctx.saveCheckpoint({
            totalItems: total,
            processedItems: restoredCount,
            failedItemIds: [...failedIds],
            payload: payload as unknown as Record<string, unknown>,
          });
          throw new Error(`Reorder undo interrupted with VK error ${res.errorCode}`);
        }

        ctx.reportProgress({
          processed: restoredCount,
          total,
          failedCount: failedIds.length,
        });

        await ctx.saveCheckpoint({
          totalItems: total,
          processedItems: restoredCount,
          failedItemIds: [...failedIds],
          payload: payload as unknown as Record<string, unknown>,
        });
      }

      return { undoRecord: null };
    },
  });

  if (snapshot.status === 'completed') {
    await params.taskDb.deleteUndoRecord(params.undoRecordId);
  }

  return {
    snapshot,
    restoredCount,
    failedCount: failedIds.length,
  };
}

/**
 * Reverses an entire Move or Reorder UndoRecord as a persistent, checkpointed,
 * pausable/abortable batch operation in TaskEngine (matching regular task reliability).
 */
export async function executeUndoRecord(
  record: UndoRecord,
  endpoints: VkApiEndpoints,
  taskEngine: TaskEngine,
  taskDb: TaskDb,
  label: string = 'Undo',
): Promise<UndoExecutionResult> {
  if (!record.reversible) {
    throw new Error('This operation cannot be undone due to VK service album restrictions.');
  }

  if (record.type === 'move') {
    const items = record.movedItems ?? [];
    return runUndoMoveBatches({
      undoRecordId: record.id,
      originalRecord: record,
      ownerId: record.ownerId,
      initialRemainingItems: items,
      totalItems: items.length,
      initialRestoredCount: 0,
      initialFailedIds: [],
      endpoints,
      taskEngine,
      taskDb,
      label,
    });
  }

  const prevOrder = record.previousOrder;
  if (!prevOrder || prevOrder.photoIds.length < 2) {
    throw new Error('Missing previousOrder payload for reorder undo.');
  }

  const [firstId, ...restIds] = prevOrder.photoIds;
  if (firstId === undefined) {
    throw new Error('Invalid empty photoIds in reorder undo.');
  }

  return runUndoReorderBatches({
    undoRecordId: record.id,
    ownerId: record.ownerId,
    albumId: prevOrder.albumId,
    initialAfterId: firstId,
    initialRemainingIds: restIds,
    totalItems: prevOrder.photoIds.length,
    initialRestoredCount: 1,
    initialFailedIds: [],
    endpoints,
    taskEngine,
    taskDb,
    label,
  });
}

/**
 * Resumes an interrupted (paused or failed) `undo_move` or `undo_reorder`
 * checkpoint persisted in IndexedDB without repeating already-restored batches.
 */
export async function resumeUndoCheckpoint(
  checkpoint: TaskCheckpoint,
  endpoints: VkApiEndpoints,
  taskEngine: TaskEngine,
  taskDb: TaskDb,
  label: string = 'Resume Undo',
): Promise<UndoExecutionResult> {
  if (checkpoint.type === 'undo_move') {
    const payload = checkpoint.payload as unknown as UndoMoveCheckpointPayload;
    return runUndoMoveBatches({
      taskId: checkpoint.id,
      undoRecordId: payload.undoRecordId,
      ownerId: checkpoint.ownerId,
      initialRemainingItems: payload.remainingItems ?? [],
      totalItems: checkpoint.totalItems,
      initialRestoredCount: payload.restoredCount ?? checkpoint.processedItems,
      initialFailedIds: checkpoint.failedItemIds,
      endpoints,
      taskEngine,
      taskDb,
      label,
    });
  }

  if (checkpoint.type === 'undo_reorder') {
    const payload = checkpoint.payload as unknown as UndoReorderCheckpointPayload;
    return runUndoReorderBatches({
      taskId: checkpoint.id,
      undoRecordId: payload.undoRecordId,
      ownerId: checkpoint.ownerId,
      albumId: payload.albumId,
      initialAfterId: payload.afterId,
      initialRemainingIds: payload.remainingPhotoIds ?? [],
      totalItems: checkpoint.totalItems,
      initialRestoredCount: payload.restoredCount ?? checkpoint.processedItems,
      initialFailedIds: checkpoint.failedItemIds,
      endpoints,
      taskEngine,
      taskDb,
      label,
    });
  }

  throw new Error(`Checkpoint type "${checkpoint.type}" is not an Undo checkpoint`);
}
