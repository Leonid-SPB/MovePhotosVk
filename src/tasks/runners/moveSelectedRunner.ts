import { APP_CONFIG } from '../../config/constants';
import type { VkApiEndpoints } from '../../api/endpoints';
import type { MovedPhotoRecord, TaskCheckpoint } from '../../domain/types';
import type { TaskEngine, TaskSnapshot } from '../taskEngine';
import { createMoveUndoRecord } from '../undoService';

export interface MoveTargetItem {
  photoId: number;
  fromAlbumId: number;
}

export interface MoveSelectedCheckpointPayload {
  targetAlbumId: number;
  srcAlbumTitle: string;
  dstAlbumTitle: string;
  remainingItems: MoveTargetItem[];
}

export interface MoveSelectedTaskOptions {
  taskId?: string;
  ownerId: number;
  targetAlbumId: number;
  srcAlbumTitle: string;
  dstAlbumTitle: string;
  items: MoveTargetItem[];
  totalItems?: number;
  initialMoved?: MovedPhotoRecord[];
  initialFailedIds?: number[];
  endpoints: VkApiEndpoints;
  taskEngine: TaskEngine;
  label: string;
  onBatchMoved?: (movedPhotoIds: number[]) => void;
}

export interface MoveTaskOutcome {
  snapshot: TaskSnapshot;
  movedCount: number;
  failedCount: number;
}

export async function runMoveSelectedTask(
  options: MoveSelectedTaskOptions,
): Promise<MoveTaskOutcome> {
  const remaining = [...options.items];
  const movedRecords: MovedPhotoRecord[] = [...(options.initialMoved ?? [])];
  const failedIds: number[] = [...(options.initialFailedIds ?? [])];
  const total = options.totalItems ?? remaining.length + movedRecords.length + failedIds.length;

  const buildUndo = () =>
    createMoveUndoRecord({
      ownerId: options.ownerId,
      movedItems: movedRecords,
      srcAlbumTitle: options.srcAlbumTitle,
      dstAlbumTitle: options.dstAlbumTitle,
    });

  const snapshot = await options.taskEngine.runTask({
    id: options.taskId,
    type: 'move_selected',
    ownerId: options.ownerId,
    label: options.label,
    total,
    buildPartialUndo: buildUndo,
    run: async (ctx) => {
      ctx.reportProgress({
        processed: movedRecords.length + failedIds.length,
        total,
        failedCount: failedIds.length,
      });

      while (remaining.length > 0) {
        await ctx.waitIfPaused();

        const batch = remaining.slice(0, APP_CONFIG.EXECUTE_MOVE_BATCH_SIZE);
        const batchIds = batch.map((b) => b.photoId);
        const byId = new Map(batch.map((b) => [b.photoId, b.fromAlbumId]));

        const results = await options.endpoints.movePhotoList(
          options.ownerId,
          options.targetAlbumId,
          batchIds,
          { signal: ctx.signal },
        );

        const batchMovedIds: number[] = [];
        for (const r of results) {
          if (r.ok) {
            batchMovedIds.push(r.id);
            movedRecords.push({
              photoId: r.id,
              fromAlbumId: byId.get(r.id) ?? 0,
              toAlbumId: options.targetAlbumId,
            });
          } else {
            failedIds.push(r.id);
          }
        }

        remaining.splice(0, batch.length);

        if (batchMovedIds.length > 0) {
          options.onBatchMoved?.(batchMovedIds);
        }

        ctx.reportProgress({
          processed: movedRecords.length + failedIds.length,
          total,
          failedCount: failedIds.length,
        });

        const payload: MoveSelectedCheckpointPayload = {
          targetAlbumId: options.targetAlbumId,
          srcAlbumTitle: options.srcAlbumTitle,
          dstAlbumTitle: options.dstAlbumTitle,
          remainingItems: [...remaining],
        };

        await ctx.saveCheckpoint({
          totalItems: total,
          processedItems: movedRecords.length + failedIds.length,
          failedItemIds: [...failedIds],
          payload: payload as unknown as Record<string, unknown>,
          accumulatedUndoItems: [...movedRecords],
        });

        if (batchMovedIds.length === 0 && results.length > 0) {
          throw new Error('Failed to move batch of photos. Check album permissions or limits.');
        }
      }

      return { undoRecord: buildUndo() };
    },
  });

  return {
    snapshot,
    movedCount: movedRecords.length,
    failedCount: failedIds.length,
  };
}

export async function resumeMoveSelectedCheckpoint(
  checkpoint: TaskCheckpoint,
  endpoints: VkApiEndpoints,
  taskEngine: TaskEngine,
  label: string,
  onBatchMoved?: (movedPhotoIds: number[]) => void,
): Promise<MoveTaskOutcome> {
  const payload = checkpoint.payload as unknown as MoveSelectedCheckpointPayload;
  return runMoveSelectedTask({
    taskId: checkpoint.id,
    ownerId: checkpoint.ownerId,
    targetAlbumId: payload.targetAlbumId,
    srcAlbumTitle: payload.srcAlbumTitle,
    dstAlbumTitle: payload.dstAlbumTitle,
    items: payload.remainingItems ?? [],
    totalItems: checkpoint.totalItems,
    initialMoved: checkpoint.accumulatedUndoItems ?? [],
    initialFailedIds: checkpoint.failedItemIds,
    endpoints,
    taskEngine,
    label,
    onBatchMoved,
  });
}
