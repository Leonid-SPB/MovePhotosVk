import { APP_CONFIG } from '../../config/constants';
import type { VkApiEndpoints } from '../../api/endpoints';
import type { TaskCheckpoint } from '../../domain/types';
import type { TaskEngine, TaskSnapshot } from '../taskEngine';
import { createReorderUndoRecord } from '../undoService';

export interface ReorderCheckpointPayload {
  albumId: number;
  albumTitle: string;
  afterId: number;
  remainingPhotoIds: number[];
  orderedPhotoIds?: number[];
  previousPhotoIds: number[];
  reorderedCount: number;
}

export interface ReorderTaskOptions {
  taskId?: string;
  ownerId: number;
  albumId: number;
  albumTitle: string;
  /** Desired full order of photo IDs in the album */
  orderedPhotoIds: number[];
  /** Original full order of photo IDs before reordering (for Undo) */
  previousPhotoIds: number[];
  initialAfterId?: number;
  initialRemainingIds?: number[];
  initialReorderedCount?: number;
  endpoints: VkApiEndpoints;
  taskEngine: TaskEngine;
  label: string;
}

export interface ReorderTaskOutcome {
  snapshot: TaskSnapshot;
  reorderedCount: number;
}

export async function runReorderTask(options: ReorderTaskOptions): Promise<ReorderTaskOutcome> {
  const firstId = options.initialAfterId ?? options.orderedPhotoIds[0];
  const remaining = options.initialRemainingIds
    ? [...options.initialRemainingIds]
    : options.orderedPhotoIds.slice(1);
  const total = options.orderedPhotoIds.length;

  if (firstId === undefined || total < 2) {
    return { snapshot: options.taskEngine.getSnapshot(), reorderedCount: total };
  }

  let afterId = firstId;
  let reorderedCount = options.initialReorderedCount ?? 1;

  const buildUndo = () =>
    createReorderUndoRecord({
      ownerId: options.ownerId,
      albumId: options.albumId,
      albumTitle: options.albumTitle,
      previousPhotoIds: options.previousPhotoIds,
    });

  const snapshot = await options.taskEngine.runTask({
    id: options.taskId,
    type: 'reorder',
    ownerId: options.ownerId,
    label: options.label,
    total,
    buildPartialUndo: () => (reorderedCount > 1 ? buildUndo() : null),
    run: async (ctx) => {
      ctx.reportProgress({ processed: reorderedCount, total });

      while (remaining.length > 0) {
        await ctx.waitIfPaused();

        const batch = remaining.slice(0, APP_CONFIG.EXECUTE_REORDER_BATCH_SIZE);
        const res = await options.endpoints.reorderPhotoList(options.ownerId, afterId, batch, {
          signal: ctx.signal,
        });

        const advanced = Math.min(batch.length, res.count);
        remaining.splice(0, advanced);
        reorderedCount += advanced;
        if (advanced > 0) {
          afterId = res.lastId || batch[advanced - 1] || afterId;
        }

        const payload: ReorderCheckpointPayload = {
          albumId: options.albumId,
          albumTitle: options.albumTitle,
          afterId,
          remainingPhotoIds: [...remaining],
          orderedPhotoIds: options.orderedPhotoIds,
          previousPhotoIds: options.previousPhotoIds,
          reorderedCount,
        };

        await ctx.saveCheckpoint({
          totalItems: total,
          processedItems: reorderedCount,
          failedItemIds: [],
          payload: payload as unknown as Record<string, unknown>,
        });

        if (res.errorCode) {
          throw new Error(`Reorder stopped with VK error ${res.errorCode}`);
        }

        ctx.reportProgress({ processed: reorderedCount, total });
      }

      return { undoRecord: buildUndo() };
    },
  });

  return { snapshot, reorderedCount };
}

export async function resumeReorderCheckpoint(
  checkpoint: TaskCheckpoint,
  endpoints: VkApiEndpoints,
  taskEngine: TaskEngine,
  label: string,
): Promise<ReorderTaskOutcome> {
  const payload = checkpoint.payload as unknown as ReorderCheckpointPayload;
  return runReorderTask({
    taskId: checkpoint.id,
    ownerId: checkpoint.ownerId,
    albumId: payload.albumId,
    albumTitle: payload.albumTitle,
    orderedPhotoIds: payload.orderedPhotoIds ?? payload.previousPhotoIds,
    previousPhotoIds: payload.previousPhotoIds,
    initialAfterId: payload.afterId,
    initialRemainingIds: payload.remainingPhotoIds,
    initialReorderedCount: payload.reorderedCount ?? checkpoint.processedItems,
    endpoints,
    taskEngine,
    label,
  });
}
