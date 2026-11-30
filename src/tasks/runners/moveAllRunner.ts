import type { VkApiEndpoints } from '../../api/endpoints';
import type { MovedPhotoRecord, TaskCheckpoint } from '../../domain/types';
import type { TaskEngine } from '../taskEngine';
import { createMoveUndoRecord } from '../undoService';
import type { MoveTaskOutcome } from './moveSelectedRunner';

export interface MoveAllCheckpointPayload {
  srcAlbumId: number;
  targetAlbumId: number;
  srcAlbumTitle: string;
  dstAlbumTitle: string;
  skipCnt: number;
}

export interface MoveAllTaskOptions {
  taskId?: string;
  ownerId: number;
  srcAlbumId: number;
  targetAlbumId: number;
  srcAlbumTitle: string;
  dstAlbumTitle: string;
  totalPhotos: number;
  initialSkipCnt?: number;
  initialMoved?: MovedPhotoRecord[];
  endpoints: VkApiEndpoints;
  taskEngine: TaskEngine;
  label: string;
  onBatchMoved?: (movedPhotoIds: number[]) => void;
}

export async function runMoveAllTask(options: MoveAllTaskOptions): Promise<MoveTaskOutcome> {
  let skipCnt = options.initialSkipCnt ?? 0;
  const movedRecords: MovedPhotoRecord[] = [...(options.initialMoved ?? [])];
  const total = Math.max(options.totalPhotos, movedRecords.length);

  const buildUndo = () =>
    createMoveUndoRecord({
      ownerId: options.ownerId,
      movedItems: movedRecords,
      srcAlbumTitle: options.srcAlbumTitle,
      dstAlbumTitle: options.dstAlbumTitle,
    });

  const snapshot = await options.taskEngine.runTask({
    id: options.taskId,
    type: 'move_all',
    ownerId: options.ownerId,
    label: options.label,
    total,
    buildPartialUndo: buildUndo,
    run: async (ctx) => {
      ctx.reportProgress({
        processed: movedRecords.length + skipCnt,
        total,
        failedCount: skipCnt,
      });

      while (true) {
        await ctx.waitIfPaused();

        const res = await options.endpoints.moveAllPhotosBatch(
          options.ownerId,
          options.srcAlbumId,
          options.targetAlbumId,
          skipCnt,
          { signal: ctx.signal },
        );

        if (res.phCnt === 0) {
          break;
        }

        for (const id of res.movedIds) {
          movedRecords.push({
            photoId: id,
            fromAlbumId: options.srcAlbumId,
            toAlbumId: options.targetAlbumId,
          });
        }

        skipCnt += res.errCnt;

        if (res.movedIds.length > 0) {
          options.onBatchMoved?.(res.movedIds);
        }

        const processed = movedRecords.length + skipCnt;
        ctx.reportProgress({
          processed,
          total: Math.max(total, processed),
          failedCount: skipCnt,
        });

        const payload: MoveAllCheckpointPayload = {
          srcAlbumId: options.srcAlbumId,
          targetAlbumId: options.targetAlbumId,
          srcAlbumTitle: options.srcAlbumTitle,
          dstAlbumTitle: options.dstAlbumTitle,
          skipCnt,
        };

        await ctx.saveCheckpoint({
          totalItems: Math.max(total, processed),
          processedItems: processed,
          failedItemIds: [],
          payload: payload as unknown as Record<string, unknown>,
          accumulatedUndoItems: [...movedRecords],
        });
      }

      return { undoRecord: buildUndo() };
    },
  });

  return {
    snapshot,
    movedCount: movedRecords.length,
    failedCount: skipCnt,
  };
}

export async function resumeMoveAllCheckpoint(
  checkpoint: TaskCheckpoint,
  endpoints: VkApiEndpoints,
  taskEngine: TaskEngine,
  label: string,
  onBatchMoved?: (movedPhotoIds: number[]) => void,
): Promise<MoveTaskOutcome> {
  const payload = checkpoint.payload as unknown as MoveAllCheckpointPayload;
  return runMoveAllTask({
    taskId: checkpoint.id,
    ownerId: checkpoint.ownerId,
    srcAlbumId: payload.srcAlbumId,
    targetAlbumId: payload.targetAlbumId,
    srcAlbumTitle: payload.srcAlbumTitle,
    dstAlbumTitle: payload.dstAlbumTitle,
    totalPhotos: checkpoint.totalItems,
    initialSkipCnt: payload.skipCnt ?? 0,
    initialMoved: checkpoint.accumulatedUndoItems ?? [],
    endpoints,
    taskEngine,
    label,
    onBatchMoved,
  });
}
