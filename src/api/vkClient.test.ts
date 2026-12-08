import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { VkBridgeAdapter } from '../platform/vkBridge';
import { createMockVkBridge } from '../platform/mockBridge';
import { VkApiError } from './errors';
import { RateLimiter } from './rateLimiter';
import { validateWithSchema } from './validators';
import { ReliableVkApiClient } from './vkClient';

const SimpleSchema = z.object({ value: z.string() });

describe('ReliableVkApiClient', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('retries on timeout and kills late duplicate response from timed-out attempt', async () => {
    let callCount = 0;
    let resolveFirstAttempt!: (value: unknown) => void;

    const base = createMockVkBridge(100001);
    const bridge: VkBridgeAdapter = {
      ...base,
      callApiMethod: vi.fn(() => {
        callCount++;
        if (callCount === 1) {
          return new Promise((resolve) => {
            resolveFirstAttempt = resolve;
          });
        }
        return Promise.resolve({ value: 'from-attempt-2' });
      }),
    };

    const client = new ReliableVkApiClient({
      bridge,
      accessToken: 'tok',
      baseTimeoutMs: 500,
      maxRetries: 2,
      rateLimiter: new RateLimiter({ maxCallsPerWindow: 10, windowMs: 1000, minSpacingMs: 10 }),
      randomFn: () => 0.5,
    });

    const promise = client.call(
      'test.method',
      {},
      { validator: (raw) => validateWithSchema(SimpleSchema, raw) },
    );

    // Let attempt 1 time out at 500ms and attempt 2 dispatch & succeed
    await vi.advanceTimersByTimeAsync(600);

    // Now resolve the stale attempt 1 with a conflicting payload — MUST be ignored
    resolveFirstAttempt({ value: 'stale-duplicate-attempt-1' });

    const result = await promise;
    expect(result).toEqual({ value: 'from-attempt-2' });
    expect(callCount).toBe(2);
  });

  it('retries malformed/corrupted responses until a valid response arrives', async () => {
    let attempt = 0;
    const base = createMockVkBridge(100001);
    const bridge: VkBridgeAdapter = {
      ...base,
      callApiMethod: vi.fn(() => {
        attempt++;
        if (attempt === 1) {
          return Promise.resolve({ corrupted: true });
        }
        return Promise.resolve({ value: 'clean' });
      }),
    };

    const client = new ReliableVkApiClient({
      bridge,
      accessToken: 'tok',
      maxRetries: 2,
      rateLimiter: new RateLimiter({ maxCallsPerWindow: 10, windowMs: 1000, minSpacingMs: 10 }),
      randomFn: () => 0.5,
    });

    const promise = client.call(
      'test.corrupt',
      {},
      { validator: (raw) => validateWithSchema(SimpleSchema, raw) },
    );

    await vi.advanceTimersByTimeAsync(1000);
    await expect(promise).resolves.toEqual({ value: 'clean' });
    expect(attempt).toBe(2);
  });

  it('triggers global rate-limiter backoff and retries on VK error 6', async () => {
    let attempt = 0;
    const base = createMockVkBridge(100001);
    const bridge: VkBridgeAdapter = {
      ...base,
      callApiMethod: vi.fn(() => {
        attempt++;
        if (attempt === 1) {
          return Promise.reject({
            error_type: 'client_error',
            error_data: {
              error_reason: { error_code: 6, error_msg: 'Too many requests per second' },
            },
          });
        }
        return Promise.resolve({ value: 'ok-after-backoff' });
      }),
    };

    const rateLimiter = new RateLimiter({
      maxCallsPerWindow: 3,
      windowMs: 1000,
      minSpacingMs: 10,
    });
    const backoffSpy = vi.spyOn(rateLimiter, 'backoff');

    const client = new ReliableVkApiClient({
      bridge,
      accessToken: 'tok',
      rateLimiter,
      rateLimitBackoffBaseMs: 500,
      randomFn: () => 0.5,
    });

    const promise = client.call(
      'test.ratelimit',
      {},
      { validator: (raw) => validateWithSchema(SimpleSchema, raw) },
    );

    await vi.advanceTimersByTimeAsync(1500);
    await expect(promise).resolves.toEqual({ value: 'ok-after-backoff' });
    expect(backoffSpy).toHaveBeenCalledTimes(1);
  });

  it('refreshes auth token once on VK error 5 and succeeds', async () => {
    const seenTokens: string[] = [];
    const base = createMockVkBridge(100001);
    const bridge: VkBridgeAdapter = {
      ...base,
      callApiMethod: vi.fn((_m, params) => {
        seenTokens.push(params.access_token);
        if (params.access_token === 'expired_tok') {
          return Promise.reject({
            error_data: { error_code: 5, error_msg: 'User authorization failed' },
          });
        }
        return Promise.resolve({ value: 'authed' });
      }),
    };

    const client = new ReliableVkApiClient({
      bridge,
      accessToken: 'expired_tok',
      rateLimiter: new RateLimiter({ maxCallsPerWindow: 10, windowMs: 1000, minSpacingMs: 10 }),
      onAuthRequired: vi.fn().mockResolvedValue('fresh_tok'),
    });

    const promise = client.call(
      'test.auth',
      {},
      { validator: (raw) => validateWithSchema(SimpleSchema, raw) },
    );

    await vi.advanceTimersByTimeAsync(500);
    await expect(promise).resolves.toEqual({ value: 'authed' });
    expect(seenTokens).toEqual(['expired_tok', 'fresh_tok']);
  });

  it('does not retry permanent access_denied (200) errors', async () => {
    const base = createMockVkBridge(100001);
    const callSpy = vi.fn().mockRejectedValue({
      error_data: { error_reason: { error_code: 200, error_msg: 'Access to album denied' } },
    });
    const bridge: VkBridgeAdapter = { ...base, callApiMethod: callSpy };

    const client = new ReliableVkApiClient({
      bridge,
      accessToken: 'tok',
      rateLimiter: new RateLimiter({ maxCallsPerWindow: 10, windowMs: 1000, minSpacingMs: 10 }),
    });

    await expect(
      client.call(
        'photos.get',
        {},
        { validator: (raw) => validateWithSchema(SimpleSchema, raw) },
      ),
    ).rejects.toThrow(VkApiError);

    expect(callSpy).toHaveBeenCalledTimes(1);
  });

  it('pauses and retries on VK error 14 (captcha) when onCaptchaRequired resolves true', async () => {
    let calls = 0;
    const base = createMockVkBridge(100001);
    const bridge: VkBridgeAdapter = {
      ...base,
      callApiMethod: vi.fn(() => {
        calls++;
        if (calls === 1) {
          return Promise.reject({
            error_data: {
              error_code: 14,
              error_msg: 'Captcha needed',
              captcha_sid: 'cap123',
            },
          });
        }
        return Promise.resolve({ value: 'after-captcha' });
      }),
    };

    const onCaptchaRequired = vi.fn().mockResolvedValue(true);
    const client = new ReliableVkApiClient({
      bridge,
      accessToken: 'tok',
      rateLimiter: new RateLimiter({ maxCallsPerWindow: 10, windowMs: 1000, minSpacingMs: 10 }),
      onCaptchaRequired,
    });

    const promise = client.call(
      'execute',
      { code: 'return 1;' },
      { validator: (raw) => validateWithSchema(SimpleSchema, raw) },
    );

    await vi.advanceTimersByTimeAsync(500);
    await expect(promise).resolves.toEqual({ value: 'after-captcha' });
    expect(onCaptchaRequired).toHaveBeenCalledTimes(1);
    expect(calls).toBe(2);
  });
});
