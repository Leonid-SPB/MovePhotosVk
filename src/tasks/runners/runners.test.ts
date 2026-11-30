import { describe, expect, it } from 'vitest';
import { VkApiEndpoints } from '../../api/endpoints';
import { RateLimiter } from '../../api/rateLimiter';
import { ReliableVkApiClient } from '../../api/vkClient';
import { createMockVkBridge } from '../../platform/mockBridge';
import { createMemoryTaskDb } from '../../storage/taskDb';
import { TaskEngine } from '../taskEngine';
import { executeUndoRecord } from '../undoService';
import { runMoveAllTask } from './moveAllRunner';
import { runMoveSelectedTask } from './moveSelectedRunner';
import { runReorderTask } from './reorderRunner';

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
  });
});
