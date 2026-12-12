import { describe, expect, it, vi } from 'vitest';
import { VkApiEndpoints } from '../api/endpoints';
import { RateLimiter } from '../api/rateLimiter';
import { ReliableVkApiClient } from '../api/vkClient';
import { SERVICE_ALBUM_IDS } from '../config/constants';
import { createMockVkBridge } from '../platform/mockBridge';
import type { VkBridgeAdapter } from '../platform/vkBridge';
import { createMemoryTaskDb } from '../storage/taskDb';
import { TaskEngine } from './taskEngine';
import {
  createMoveUndoRecord,
  createReorderUndoRecord,
  executeUndoRecord,
  isAlbumMoveReversible,
  resumeUndoCheckpoint,
} from './undoService';

function createHarness(bridgeOverride?: VkBridgeAdapter) {
  const bridge = bridgeOverride ?? createMockVkBridge(100001);
  const client = new ReliableVkApiClient({
    bridge,
    accessToken: 'mock_token',
    maxRetries: 0,
    rateLimiter: new RateLimiter({ maxCallsPerWindow: 100, windowMs: 1000, minSpacingMs: 0 }),
  });
  const endpoints = new VkApiEndpoints(client);
  const taskDb = createMemoryTaskDb(10);
  const taskEngine = new TaskEngine({ taskDb });
  return { bridge, endpoints, taskDb, taskEngine };
}

describe('undoService', () => {
  it('classifies Saved (-15), Profile (-6), and Community Wall (-7) moves as non-reversible and handles mixed Duplicates moves', () => {
    expect(isAlbumMoveReversible(101, 100001)).toBe(true);
    expect(isAlbumMoveReversible(SERVICE_ALBUM_IDS.WALL, 100001)).toBe(true);
    expect(isAlbumMoveReversible(SERVICE_ALBUM_IDS.WALL, -45558877)).toBe(false);
    expect(isAlbumMoveReversible(SERVICE_ALBUM_IDS.SAVED, 100001)).toBe(false);
    expect(isAlbumMoveReversible(SERVICE_ALBUM_IDS.PROFILE, -45558877)).toBe(false);

    const communityWallOnly = createMoveUndoRecord({
      ownerId: -45558877,
      movedItems: [{ photoId: 2000, fromAlbumId: SERVICE_ALBUM_IDS.WALL, toAlbumId: 201 }],
      srcAlbumTitle: 'Фотографии сообщества',
      dstAlbumTitle: 'Screenshots',
    });
    expect(communityWallOnly?.reversible).toBe(false);
    expect(communityWallOnly?.nonReversibleReason).toBe('service_album_source');

    const savedOnly = createMoveUndoRecord({
      ownerId: 100001,
      movedItems: [{ photoId: 1000, fromAlbumId: SERVICE_ALBUM_IDS.SAVED, toAlbumId: 102 }],
      srcAlbumTitle: 'Saved',
      dstAlbumTitle: 'Archive',
    });
    expect(savedOnly?.reversible).toBe(false);
    expect(savedOnly?.nonReversibleReason).toBe('service_album_source');

    const mixed = createMoveUndoRecord({
      ownerId: 100001,
      movedItems: [
        { photoId: 1000, fromAlbumId: SERVICE_ALBUM_IDS.SAVED, toAlbumId: 102 },
        { photoId: 1200, fromAlbumId: 101, toAlbumId: 102 },
      ],
      srcAlbumTitle: 'Duplicates',
      dstAlbumTitle: 'Archive',
    });
    expect(mixed?.reversible).toBe(true);
    expect(mixed?.partialReversible).toBe(true);
    expect(mixed?.nonReversibleCount).toBe(1);
    expect(mixed?.movedItems).toEqual([{ photoId: 1200, fromAlbumId: 101, toAlbumId: 102 }]);
  });

  it('restores moved photos back to their original albums and removes consumed Undo record', async () => {
    const { endpoints, taskDb, taskEngine } = createHarness();

    await endpoints.movePhotoList(100001, 102, [1200, 1201]);
    expect(await endpoints.getAlbumPhotoCount(100001, 101)).toBe(16);
    expect(await endpoints.getAlbumPhotoCount(100001, 102)).toBe(7);

    const undoRec = createMoveUndoRecord({
      ownerId: 100001,
      movedItems: [
        { photoId: 1200, fromAlbumId: 101, toAlbumId: 102 },
        { photoId: 1201, fromAlbumId: 101, toAlbumId: 102 },
      ],
      srcAlbumTitle: 'Travel 2025',
      dstAlbumTitle: 'Archive',
    })!;
    await taskDb.pushUndoRecord(undoRec);

    const res = await executeUndoRecord(undoRec, endpoints, taskEngine, taskDb);
    expect(res.snapshot.status).toBe('completed');
    expect(res.restoredCount).toBe(2);
    expect(await endpoints.getAlbumPhotoCount(100001, 101)).toBe(18);
    expect(await endpoints.getAlbumPhotoCount(100001, 102)).toBe(5);
    expect(await taskDb.listUndoRecords()).toEqual([]);
  });

  it('treats a 35-photo multi-batch move as a single persistent, resumable Undo operation', async () => {
    const base = createMockVkBridge(100001);
    const movedPhotoIds: number[] = [];
    let executeCalls = 0;

    // Simulate a 35-photo Undo where batch 1 (25 photos) succeeds and batch 2 (10 photos) fails once
    const flakyBridge: VkBridgeAdapter = {
      ...base,
      callApiMethod: vi.fn((method, params) => {
        if (method === 'execute') {
          executeCalls++;
          const code = String(params.code ?? '');
          const match = /phl=\[([\d,]+)\]/.exec(code);
          const ids = (match?.[1] ?? '').split(',').map((s) => Number(s));

          if (executeCalls === 2) {
            return Promise.reject({
              error_data: { error_code: 100, error_msg: 'Simulated fatal interruption' },
            });
          }

          movedPhotoIds.push(...ids);
          return Promise.resolve(ids.map((id) => ({ id, ok: 1, err: 0 })));
        }
        return base.callApiMethod(method, params);
      }),
    };

    const { endpoints, taskDb, taskEngine } = createHarness(flakyBridge);

    // 35 photos moved in one user action -> 1 single UndoRecord
    const moved35 = Array.from({ length: 35 }, (_, i) => ({
      photoId: 5000 + i,
      fromAlbumId: 101,
      toAlbumId: 102,
    }));
    const undoRec = createMoveUndoRecord({
      ownerId: 100001,
      movedItems: moved35,
      srcAlbumTitle: 'Travel 2025',
      dstAlbumTitle: 'Archive',
    })!;
    await taskDb.pushUndoRecord(undoRec);
    expect((await taskDb.listUndoRecords()).length).toBe(1);

    // First attempt: batch 1 (25 photos) succeeds, batch 2 fails
    const firstAttempt = await executeUndoRecord(undoRec, endpoints, taskEngine, taskDb);
    expect(firstAttempt.snapshot.status).toBe('failed');
    expect(firstAttempt.restoredCount).toBe(25);

    // Checkpoint persisted with exact remaining 10 photos
    const checkpoints = await taskDb.listCheckpoints(100001);
    expect(checkpoints.length).toBe(1);
    expect(checkpoints[0]?.type).toBe('undo_move');
    expect(checkpoints[0]?.processedItems).toBe(25);
    expect(checkpoints[0]?.totalItems).toBe(35);

    // Persisted UndoRecord was also trimmed to only the 10 remaining photos
    const remainingUndo = await taskDb.listUndoRecords(100001);
    expect(remainingUndo[0]?.movedItems?.length).toBe(10);

    // Resume from checkpoint: restores ONLY the remaining 10 photos (total 35, zero duplicates!)
    const resumed = await resumeUndoCheckpoint(checkpoints[0]!, endpoints, taskEngine, taskDb);
    expect(resumed.snapshot.status).toBe('completed');
    expect(resumed.restoredCount).toBe(35);
    expect(movedPhotoIds.length).toBe(35);
    expect(new Set(movedPhotoIds).size).toBe(35);
    expect(await taskDb.listCheckpoints(100001)).toEqual([]);
    expect(await taskDb.listUndoRecords(100001)).toEqual([]);
  });

  it('restores previous album photo order on Reorder Undo', async () => {
    const { endpoints, taskDb, taskEngine } = createHarness();

    const before = (await endpoints.getAlbumPhotosRange(100001, 102, 0, 50, false)).items.map(
      (p) => p.id,
    );
    expect(before).toEqual([1300, 1301, 1302, 1303, 1304]);

    await endpoints.reorderPhotoList(100001, 1304, [1303, 1302, 1301, 1300]);
    const reversed = (await endpoints.getAlbumPhotosRange(100001, 102, 0, 50, false)).items.map(
      (p) => p.id,
    );
    expect(reversed).toEqual([1304, 1303, 1302, 1301, 1300]);

    const undoRec = createReorderUndoRecord({
      ownerId: 100001,
      albumId: 102,
      albumTitle: 'Archive',
      previousPhotoIds: before,
    })!;
    await taskDb.pushUndoRecord(undoRec);

    const res = await executeUndoRecord(undoRec, endpoints, taskEngine, taskDb);
    expect(res.snapshot.status).toBe('completed');

    const restored = (await endpoints.getAlbumPhotosRange(100001, 102, 0, 50, false)).items.map(
      (p) => p.id,
    );
    expect(restored).toEqual(before);
    expect(await taskDb.listUndoRecords()).toEqual([]);
  });

  it('resumes an interrupted multi-batch Reorder Undo without repeating completed batches', async () => {
    const base = createMockVkBridge(100001);
    let executeCalls = 0;
    const appliedBatches: Array<{ after: number; ids: number[] }> = [];

    const flakyBridge: VkBridgeAdapter = {
      ...base,
      callApiMethod: vi.fn((method, params) => {
        if (method === 'execute') {
          executeCalls++;
          const code = String(params.code ?? '');
          const afterMatch = /pida=(\d+)/.exec(code);
          const listMatch = /phl=\[([\d,]+)\]/.exec(code);
          const after = Number(afterMatch?.[1] ?? 0);
          const ids = (listMatch?.[1] ?? '').split(',').map((s) => Number(s));

          if (executeCalls === 2) {
            return Promise.reject({
              error_data: { error_code: 100, error_msg: 'Simulated reorder undo interruption' },
            });
          }

          appliedBatches.push({ after, ids });
          return Promise.resolve({ count: ids.length, last_id: ids[ids.length - 1] ?? after });
        }
        return base.callApiMethod(method, params);
      }),
    };

    const { endpoints, taskDb, taskEngine } = createHarness(flakyBridge);

    // 40 photos -> anchor + 25 + 14
    const originalOrder = Array.from({ length: 40 }, (_, i) => 6000 + i);
    const undoRec = createReorderUndoRecord({
      ownerId: 100001,
      albumId: 102,
      albumTitle: 'Archive',
      previousPhotoIds: originalOrder,
    })!;
    await taskDb.pushUndoRecord(undoRec);

    const firstAttempt = await executeUndoRecord(undoRec, endpoints, taskEngine, taskDb);
    expect(firstAttempt.snapshot.status).toBe('failed');
    expect(firstAttempt.restoredCount).toBe(26);

    const checkpoints = await taskDb.listCheckpoints(100001);
    expect(checkpoints.length).toBe(1);
    expect(checkpoints[0]?.type).toBe('undo_reorder');

    const resumed = await resumeUndoCheckpoint(checkpoints[0]!, endpoints, taskEngine, taskDb);
    expect(resumed.snapshot.status).toBe('completed');
    expect(resumed.restoredCount).toBe(40);
    expect(appliedBatches.length).toBe(2);
    expect(appliedBatches[0]).toEqual({ after: 6000, ids: originalOrder.slice(1, 26) });
    expect(appliedBatches[1]).toEqual({ after: 6025, ids: originalOrder.slice(26, 40) });
    expect(await taskDb.listCheckpoints(100001)).toEqual([]);
    expect(await taskDb.listUndoRecords(100001)).toEqual([]);
  });
});
