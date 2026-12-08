import { describe, expect, it } from 'vitest';
import { createMemoryTaskDb } from '../storage/taskDb';
import { TaskEngine } from './taskEngine';

describe('TaskEngine', () => {
  it('supports pause, resume, checkpoint persistence, and completion cleanup', async () => {
    const db = createMemoryTaskDb(10);
    const engine = new TaskEngine({ taskDb: db, baseDocumentTitle: 'Move Photos 4.0' });
    const steps: number[] = [];

    let releaseFirstStep!: () => void;
    const firstStepDone = new Promise<void>((r) => {
      releaseFirstStep = r;
    });

    const taskPromise = engine.runTask({
      id: 'task_pause_test',
      type: 'move_selected',
      ownerId: 100001,
      label: 'Moving photos',
      total: 2,
      run: async (ctx) => {
        steps.push(1);
        ctx.reportProgress({ processed: 1, total: 2 });
        await ctx.saveCheckpoint({
          totalItems: 2,
          processedItems: 1,
          failedItemIds: [],
          payload: { remainingIds: [2] },
        });
        releaseFirstStep();

        // Pause happens here
        await new Promise((r) => setTimeout(r, 10));
        await ctx.waitIfPaused();

        steps.push(2);
        ctx.reportProgress({ processed: 2, total: 2 });
      },
    });

    await firstStepDone;
    engine.pause('manual');
    expect(engine.getSnapshot().status).toBe('paused');
    expect(document.title).toContain('⏸');

    // Checkpoint is persisted in paused state
    const pausedCp = await db.getCheckpoint('task_pause_test');
    expect(pausedCp?.status).toBe('paused');
    expect(pausedCp?.processedItems).toBe(1);

    engine.resume();
    const finalSnap = await taskPromise;

    expect(steps).toEqual([1, 2]);
    expect(finalSnap.status).toBe('completed');
    expect(await db.getCheckpoint('task_pause_test')).toBeNull();
    expect(document.title).toBe('Move Photos 4.0');
  });

  it('aborts cleanly while paused and saves partial Undo record', async () => {
    const db = createMemoryTaskDb(10);
    const engine = new TaskEngine({ taskDb: db });

    let reachedPausePoint!: () => void;
    const readyToPause = new Promise<void>((r) => {
      reachedPausePoint = r;
    });

    const taskPromise = engine.runTask({
      type: 'move_selected',
      ownerId: 100001,
      label: 'Moving',
      total: 10,
      run: async (ctx) => {
        ctx.reportProgress({ processed: 3, total: 10 });
        reachedPausePoint();
        await new Promise((r) => setTimeout(r, 15));
        await ctx.waitIfPaused();
      },
      buildPartialUndo: () => ({
        id: 'partial_undo_1',
        createdAt: Date.now(),
        ownerId: 100001,
        type: 'move',
        reversible: true,
        summary: { totalMovedOrReordered: 3, srcAlbumTitle: 'A', dstAlbumTitle: 'B' },
        movedItems: [{ photoId: 1, fromAlbumId: 101, toAlbumId: 102 }],
      }),
    });

    await readyToPause;
    engine.pause('manual');
    engine.abort();

    const snap = await taskPromise;
    expect(snap.status).toBe('aborted');

    const undoList = await db.listUndoRecords();
    expect(undoList.length).toBe(1);
    expect(undoList[0]?.id).toBe('partial_undo_1');
  });

  it('auto-pauses on offline event and auto-resumes on online event', async () => {
    const db = createMemoryTaskDb(10);
    const engine = new TaskEngine({ taskDb: db });
    engine.attachLifecycleHooks();

    let signalReady!: () => void;
    const ready = new Promise<void>((r) => {
      signalReady = r;
    });

    const taskPromise = engine.runTask({
      type: 'move_selected',
      ownerId: 100001,
      label: 'Moving',
      total: 2,
      run: async (ctx) => {
        signalReady();
        await new Promise((r) => setTimeout(r, 15));
        await ctx.waitIfPaused();
        ctx.reportProgress({ processed: 2, total: 2 });
      },
    });

    await ready;
    window.dispatchEvent(new Event('offline'));
    expect(engine.getSnapshot().status).toBe('paused');
    expect(engine.getSnapshot().pauseReason).toBe('offline');

    window.dispatchEvent(new Event('online'));
    expect(engine.getSnapshot().status).toBe('running');

    const finalSnap = await taskPromise;
    expect(finalSnap.status).toBe('completed');
    engine.detachLifecycleHooks();
  });

  it('supports waitUntilResumed() for pause/resume gates (e.g., captcha) and reports ETA', async () => {
    const db = createMemoryTaskDb(10);
    const engine = new TaskEngine({ taskDb: db });

    let readyToPause!: () => void;
    const pausedGate = new Promise<void>((r) => {
      readyToPause = r;
    });
    let resumedResult = false;

    const taskPromise = engine.runTask({
      type: 'move_selected',
      ownerId: 100001,
      label: 'Moving',
      total: 10,
      run: async (ctx) => {
        ctx.reportProgress({ processed: 5, total: 10 });
        readyToPause();
        await new Promise((r) => setTimeout(r, 10));
        resumedResult = await engine.waitUntilResumed();
        ctx.reportProgress({ processed: 10, total: 10 });
      },
    });

    await pausedGate;
    engine.pause('captcha');
    expect(engine.getSnapshot().pauseReason).toBe('captcha');
    expect(engine.getSnapshot().etaSeconds).toBeNull();

    engine.resume();
    const finalSnap = await taskPromise;
    expect(resumedResult).toBe(true);
    expect(finalSnap.status).toBe('completed');
  });
});
