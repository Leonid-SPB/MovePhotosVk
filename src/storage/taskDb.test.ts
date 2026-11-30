import { describe, expect, it } from 'vitest';
import type { TaskCheckpoint, UndoRecord } from '../domain/types';
import { createMemoryTaskDb } from './taskDb';

function makeUndo(idx: number, ownerId: number = 100001): UndoRecord {
  return {
    id: `undo_${idx}`,
    createdAt: 1000 + idx,
    ownerId,
    type: 'move',
    reversible: true,
    summary: { totalMovedOrReordered: idx, srcAlbumTitle: 'A', dstAlbumTitle: 'B' },
    movedItems: [{ photoId: idx, fromAlbumId: 101, toAlbumId: 102 }],
  };
}

describe('TaskDb', () => {
  it('saves, lists, filters by owner, and deletes task checkpoints', async () => {
    const db = createMemoryTaskDb(10);
    const cp1: TaskCheckpoint = {
      id: 'cp_1',
      type: 'move_selected',
      status: 'paused',
      ownerId: 100001,
      createdAt: 100,
      updatedAt: 200,
      totalItems: 50,
      processedItems: 25,
      failedItemIds: [],
      payload: { targetAlbumId: 102 },
    };
    const cp2: TaskCheckpoint = {
      ...cp1,
      id: 'cp_2',
      ownerId: -45558877,
      updatedAt: 300,
    };

    await db.saveCheckpoint(cp1);
    await db.saveCheckpoint(cp2);

    expect(await db.getCheckpoint('cp_1')).toEqual(cp1);
    expect((await db.listCheckpoints()).map((c) => c.id)).toEqual(['cp_2', 'cp_1']);
    expect((await db.listCheckpoints(100001)).map((c) => c.id)).toEqual(['cp_1']);

    await db.deleteCheckpoint('cp_1');
    expect(await db.getCheckpoint('cp_1')).toBeNull();
  });

  it('enforces a strict FIFO cap of 10 newest Undo records', async () => {
    const db = createMemoryTaskDb(10);

    for (let i = 1; i <= 12; i++) {
      await db.pushUndoRecord(makeUndo(i));
    }

    const records = await db.listUndoRecords();
    expect(records.length).toBe(10);
    expect(records[0]?.id).toBe('undo_12');
    expect(records[9]?.id).toBe('undo_3');
  });
});
