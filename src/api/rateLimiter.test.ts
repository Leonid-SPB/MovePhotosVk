import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RateLimiter } from './rateLimiter';

describe('RateLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('enforces max 3 calls per second with minimum spacing', async () => {
    const limiter = new RateLimiter({ maxCallsPerWindow: 3, windowMs: 1000, minSpacingMs: 340 });
    const dispatchedAt: number[] = [];
    const start = Date.now();

    const tasks = [0, 1, 2, 3].map((i) =>
      limiter.schedule(() => {
        dispatchedAt.push(Date.now() - start);
        return i;
      }),
    );

    await vi.advanceTimersByTimeAsync(1500);
    const results = await Promise.all(tasks);

    expect(results).toEqual([0, 1, 2, 3]);
    expect(dispatchedAt[0]).toBe(0);
    expect(dispatchedAt[1]).toBeGreaterThanOrEqual(340);
    expect(dispatchedAt[2]).toBeGreaterThanOrEqual(680);
    expect(dispatchedAt[3]).toBeGreaterThanOrEqual(1000);
  });

  it('dispatches high priority requests ahead of queued normal requests', async () => {
    const limiter = new RateLimiter({ maxCallsPerWindow: 3, windowMs: 1000, minSpacingMs: 350 });
    const order: string[] = [];

    const p1 = limiter.schedule(() => order.push('normal-1'), { priority: 'normal' });
    const p2 = limiter.schedule(() => order.push('normal-2'), { priority: 'normal' });
    const p3 = limiter.schedule(() => order.push('high-1'), { priority: 'high' });

    await vi.advanceTimersByTimeAsync(1000);
    await Promise.all([p1, p2, p3]);

    // normal-1 ran immediately at t=0; high-1 jumped ahead of queued normal-2
    expect(order).toEqual(['normal-1', 'high-1', 'normal-2']);
  });

  it('pauses, resumes, and applies backoff cleanly', async () => {
    const limiter = new RateLimiter({ maxCallsPerWindow: 3, windowMs: 1000, minSpacingMs: 340 });
    let ran = false;

    limiter.pause();
    const p = limiter.schedule(() => {
      ran = true;
    });

    await vi.advanceTimersByTimeAsync(2000);
    expect(ran).toBe(false);

    limiter.backoff(500);
    limiter.resume();
    await vi.advanceTimersByTimeAsync(400);
    expect(ran).toBe(false);

    await vi.advanceTimersByTimeAsync(200);
    await p;
    expect(ran).toBe(true);
  });

  it('cancels queued requests via AbortSignal without consuming slots', async () => {
    const limiter = new RateLimiter({ maxCallsPerWindow: 3, windowMs: 1000, minSpacingMs: 340 });
    const controller = new AbortController();

    const p1 = limiter.schedule(() => 'first');
    const p2 = limiter.schedule(() => 'cancelled', { signal: controller.signal });
    const p3 = limiter.schedule(() => 'third');

    controller.abort();
    await expect(p2).rejects.toMatchObject({ name: 'AbortError' });

    await vi.advanceTimersByTimeAsync(400);
    await expect(p1).resolves.toBe('first');
    await expect(p3).resolves.toBe('third');
  });
});
