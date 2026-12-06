import { describe, expect, it } from 'vitest';
import { VkApiEndpoints } from '../../api/endpoints';
import { RateLimiter } from '../../api/rateLimiter';
import { ReliableVkApiClient } from '../../api/vkClient';
import { createMockVkBridge } from '../../platform/mockBridge';
import type { VkBridgeAdapter } from '../../platform/vkBridge';
import { createMemoryTaskDb } from '../../storage/taskDb';
import { TaskEngine } from '../taskEngine';
import { executeUndoRecord } from '../undoService';
import { runMoveAllTask } from './moveAllRunner';
import { runMoveSelectedTask } from './moveSelectedRunner';
import { resumeReorderCheckpoint, runReorderTask } from './reorderRunner';

function makeHarness() {
  const bridge = createMockVkBridge(100001);
  const client = new ReliableVkApiClient({
    bridge,
    accessToken: 'mock_token',
    rateLimiter: new RateLimiter({ maxCallsPerWindow: 100, windowMs: 1000, minSpacingMs: 0 }),
  });
  const endpoints = new VkApiEndpoints(client);
  const taskDb = createMemoryTaskDb(10);
  const taskEngine = new TaskEngine({ taskDb });
  return { endpoints, taskDb, taskEngine };
}

describe('Phase 5 task runners', () => {
  it('runMoveSelectedTask moves selected photos, notifies per batch, and creates 1 Undo record', async () => {
    const { endpoints, taskDb, taskEngine } = makeHarness();
    const liveMoved: number[] = [];

    const outcome = await runMoveSelectedTask({
      ownerId: 100001,
      targetAlbumId: 102,
      srcAlbumTitle: 'Travel 2025',
      dstAlbumTitle: 'Archive',
      items: [
        { photoId: 1200, fromAlbumId: 101 },
        { photoId: 1201, fromAlbumId: 101 },
        { photoId: 1202, fromAlbumId: 101 },
      ],
      endpoints,
      taskEngine,
      label: 'Move selected',
      onBatchMoved: (ids) => liveMoved.push(...ids),
    });

    expect(outcome.snapshot.status).toBe('completed');
    expect(outcome.movedCount).toBe(3);
    expect(liveMoved).toEqual([1200, 1201, 1202]);
    expect(await endpoints.getAlbumPhotoCount(100001, 101)).toBe(15);
    expect(await endpoints.getAlbumPhotoCount(100001, 102)).toBe(8);

    const undos = await taskDb.listUndoRecords(100001);
    expect(undos.length).toBe(1);
    expect(undos[0]?.movedItems?.length).toBe(3);
  });

  it('runMoveAllTask moves entire album and records a single Undoable record for all photos', async () => {
    const { endpoints, taskDb, taskEngine } = makeHarness();

    const outcome = await runMoveAllTask({
      ownerId: 100001,
      srcAlbumId: 101,
      targetAlbumId: 102,
      srcAlbumTitle: 'Travel 2025',
      dstAlbumTitle: 'Archive',
      totalPhotos: 18,
      endpoints,
      taskEngine,
      label: 'Move all',
    });

    expect(outcome.snapshot.status).toBe('completed');
    expect(outcome.movedCount).toBe(18);
    expect(await endpoints.getAlbumPhotoCount(100001, 101)).toBe(0);
    expect(await endpoints.getAlbumPhotoCount(100001, 102)).toBe(23);

    const undos = await taskDb.listUndoRecords(100001);
    expect(undos.length).toBe(1);
    expect(undos[0]?.reversible).toBe(true);
    expect(undos[0]?.movedItems?.length).toBe(18);

    // Undo the entire 18-photo Move All in one action
    const undoRes = await executeUndoRecord(undos[0]!, endpoints, taskEngine, taskDb);
    expect(undoRes.snapshot.status).toBe('completed');
    expect(await endpoints.getAlbumPhotoCount(100001, 101)).toBe(18);
    expect(await endpoints.getAlbumPhotoCount(100001, 102)).toBe(5);
  });

  it('runReorderTask persists new album order and records Undoable previous order', async () => {
    const { endpoints, taskDb, taskEngine } = makeHarness();

    const before = (await endpoints.getAlbumPhotosRange(100001, 102, 0, 50, false)).items.map(
      (p) => p.id,
    );
    const reversed = [...before].reverse();

    const outcome = await runReorderTask({
      ownerId: 100001,
      albumId: 102,
      albumTitle: 'Archive',
      orderedPhotoIds: reversed,
      previousPhotoIds: before,
      endpoints,
      taskEngine,
      label: 'Reorder',
    });

    expect(outcome.snapshot.status).toBe('completed');
    const afterReorder = (await endpoints.getAlbumPhotosRange(100001, 102, 0, 50, false)).items.map(
      (p) => p.id,
    );
    expect(afterReorder).toEqual(reversed);

    const undos = await taskDb.listUndoRecords(100001);
    expect(undos.length).toBe(1);
    expect(undos[0]?.type).toBe('reorder');

    // Undo the reorder and verify exact original order is restored
    const undoRes = await executeUndoRecord(undos[0]!, endpoints, taskEngine, taskDb);
    expect(undoRes.snapshot.status).toBe('completed');
    const restored = (await endpoints.getAlbumPhotosRange(100001, 102, 0, 50, false)).items.map(
      (p) => p.id,
    );
    expect(restored).toEqual(before);
    expect(await taskDb.listUndoRecords(100001)).toEqual([]);
  });

  it('resumes an interrupted multi-batch reorder checkpoint with exact orderedPhotoIds and creates Undo record', async () => {
    const base = createMockVkBridge(100001);
    let executeCalls = 0;
    const appliedBatches: Array<{ after: number; ids: number[] }> = [];

    const flakyBridge: VkBridgeAdapter = {
      ...base,
      callApiMethod: (method, params) => {
        if (method === 'execute') {
          executeCalls++;
          const code = String(params.code ?? '');
          const afterMatch = /pida=(\d+)/.exec(code);
          const listMatch = /phl=\[([\d,]+)\]/.exec(code);
          const after = Number(afterMatch?.[1] ?? 0);
          const ids = (listMatch?.[1] ?? '').split(',').map((s) => Number(s));

          if (executeCalls === 2) {
            return Promise.reject({
              error_data: { error_code: 100, error_msg: 'Simulated reorder interruption' },
            });
          }

          appliedBatches.push({ after, ids });
          return Promise.resolve({ count: ids.length, last_id: ids[ids.length - 1] ?? after });
        }
        return base.callApiMethod(method, params);
      },
    };

    const client = new ReliableVkApiClient({
      bridge: flakyBridge,
      accessToken: 'mock_token',
      maxRetries: 0,
      rateLimiter: new RateLimiter({ maxCallsPerWindow: 100, windowMs: 1000, minSpacingMs: 0 }),
    });
    const endpoints = new VkApiEndpoints(client);
    const taskDb = createMemoryTaskDb(10);
    const taskEngine = new TaskEngine({ taskDb });

    // 60 photos -> 1 anchor + 59 moves across 3 batches (25 + 25 + 9)
    const previous = Array.from({ length: 60 }, (_, i) => 2000 + i);
    const desired = [...previous].reverse();

    const firstAttempt = await runReorderTask({
      ownerId: 100001,
      albumId: 102,
      albumTitle: 'Archive',
      orderedPhotoIds: desired,
      previousPhotoIds: previous,
      endpoints,
      taskEngine,
      label: 'Reorder',
    });

    expect(firstAttempt.snapshot.status).toBe('failed');
    expect(firstAttempt.reorderedCount).toBe(26); // anchor + first 25

    const checkpoints = await taskDb.listCheckpoints(100001);
    expect(checkpoints.length).toBe(1);
    expect(checkpoints[0]?.type).toBe('reorder');

    const resumed = await resumeReorderCheckpoint(checkpoints[0]!, endpoints, taskEngine, 'Reorder');
    expect(resumed.snapshot.status).toBe('completed');
    expect(resumed.reorderedCount).toBe(60);
    expect(appliedBatches.length).toBe(3);
    expect(appliedBatches[0]).toEqual({ after: desired[0], ids: desired.slice(1, 26) });
    expect(appliedBatches[1]).toEqual({ after: desired[25], ids: desired.slice(26, 51) });
    expect(appliedBatches[2]).toEqual({ after: desired[50], ids: desired.slice(51, 60) });
    expect(await taskDb.listCheckpoints(100001)).toEqual([]);

    const undos = await taskDb.listUndoRecords(100001);
    expect(undos.length).toBe(1);
    expect(undos[0]?.previousOrder?.photoIds).toEqual(previous);
  });
});
