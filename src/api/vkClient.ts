import { APP_CONFIG } from '../config/constants';
import type { VkBridgeAdapter, VkApiCallParams } from '../platform/vkBridge';
import {
  classifyVkErrorCode,
  extractVkErrorInfo,
  VkApiError,
} from './errors';
import {
  defaultTimerAdapter,
  RateLimiter,
  type RequestPriority,
  type TimerAdapter,
} from './rateLimiter';
import type { ValidationResult } from './validators';

export interface ReliableVkApiClientOptions {
  bridge: VkBridgeAdapter;
  accessToken: string;
  apiVersion?: string;
  rateLimiter?: RateLimiter;
  timer?: TimerAdapter;
  baseTimeoutMs?: number;
  maxTimeoutMs?: number;
  maxRetries?: number;
  timeoutMultiplier?: number;
  rateLimitBackoffBaseMs?: number;
  randomFn?: () => number;
  onAuthRequired?: () => Promise<string | null>;
  /**
   * Optional captcha hook. If it returns a Promise resolving to `true` (e.g., after
   * the user resolves captcha and resumes a paused task), the request is retried once.
   */
  onCaptchaRequired?: (error: VkApiError) => void | Promise<boolean>;
}

export interface ApiCallOptions<T> {
  validator: (raw: unknown) => ValidationResult<T>;
  priority?: RequestPriority;
  signal?: AbortSignal;
  maxRetries?: number;
  timeoutMs?: number;
}

/**
 * Reliable VK API client wrapping VK Bridge `VKWebAppCallAPIMethod` with:
 * - Token-bucket rate limiting (<= 3 req/sec)
 * - Per-attempt timeouts with exponential backoff + jitter
 * - Monotonic attemptId suppression of duplicate/late responses
 * - Strict runtime response validation (Zod / batch completeness)
 * - Global rate-limit backoff on VK errors 6 & 29
 * - Automatic auth refresh hook on VK error 5
 */
export class ReliableVkApiClient {
  private readonly bridge: VkBridgeAdapter;
  private accessToken: string;
  private readonly apiVersion: string;
  readonly rateLimiter: RateLimiter;
  private timer: TimerAdapter;

  private readonly baseTimeoutMs: number;
  private readonly maxTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly timeoutMultiplier: number;
  private readonly rateLimitBackoffBaseMs: number;
  private readonly randomFn: () => number;
  private readonly onAuthRequired?: () => Promise<string | null>;
  private readonly onCaptchaRequired?: (error: VkApiError) => void | Promise<boolean>;

  private authRefreshPromise: Promise<string | null> | null = null;

  constructor(options: ReliableVkApiClientOptions) {
    this.bridge = options.bridge;
    this.accessToken = options.accessToken;
    this.apiVersion = options.apiVersion ?? APP_CONFIG.VK_API_VERSION;
    this.timer = options.timer ?? defaultTimerAdapter;
    this.rateLimiter =
      options.rateLimiter ?? new RateLimiter({ timer: this.timer });
    this.baseTimeoutMs = options.baseTimeoutMs ?? APP_CONFIG.API_CALL_TIMEOUT_MS;
    this.maxTimeoutMs = options.maxTimeoutMs ?? APP_CONFIG.API_CALL_MAX_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? APP_CONFIG.API_CALL_MAX_RETRIES;
    this.timeoutMultiplier =
      options.timeoutMultiplier ?? APP_CONFIG.API_TIMEOUT_MULTIPLIER;
    this.rateLimitBackoffBaseMs = options.rateLimitBackoffBaseMs ?? 1200;
    this.randomFn = options.randomFn ?? Math.random;
    this.onAuthRequired = options.onAuthRequired;
    this.onCaptchaRequired = options.onCaptchaRequired;
  }

  setAccessToken(token: string): void {
    this.accessToken = token;
  }

  setTimerAdapter(timer: TimerAdapter): void {
    this.timer = timer;
    this.rateLimiter.setTimerAdapter(timer);
  }

  call<T>(
    method: string,
    params: Record<string, string | number>,
    options: ApiCallOptions<T>,
  ): Promise<T> {
    const priority = options.priority ?? 'normal';
    const signal = options.signal;
    const maxRetries = options.maxRetries ?? this.maxRetries;
    const initialTimeoutMs = options.timeoutMs ?? this.baseTimeoutMs;

    if (signal?.aborted) {
      return Promise.reject(
        new VkApiError({
          message: `VK API call "${method}" aborted`,
          kind: 'aborted',
          code: null,
          method,
        }),
      );
    }

    return new Promise<T>((resolve, reject) => {
      let settled = false;
      let activeAttemptId = 0;
      let retriesUsed = 0;
      let authRetried = false;
      let currentTimeoutMs = initialTimeoutMs;
      let activeTimeoutTimer: number | null = null;
      let retryDelayTimer: number | null = null;

      const cleanupTimers = () => {
        if (activeTimeoutTimer !== null) {
          this.timer.clearTimeout(activeTimeoutTimer);
          activeTimeoutTimer = null;
        }
        if (retryDelayTimer !== null) {
          this.timer.clearTimeout(retryDelayTimer);
          retryDelayTimer = null;
        }
      };

      const finishResolve = (value: T) => {
        if (settled) return;
        settled = true;
        cleanupTimers();
        signal?.removeEventListener('abort', onAbort);
        resolve(value);
      };

      const finishReject = (err: VkApiError) => {
        if (settled) return;
        settled = true;
        cleanupTimers();
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      };

      const onAbort = () => {
        activeAttemptId++;
        finishReject(
          new VkApiError({
            message: `VK API call "${method}" aborted`,
            kind: 'aborted',
            code: null,
            method,
          }),
        );
      };

      signal?.addEventListener('abort', onAbort, { once: true });

      const computeJitter = (baseMs: number): number => {
        const factor = 0.8 + this.randomFn() * 0.4; // +/- 20%
        return Math.round(baseMs * factor);
      };

      const scheduleRetry = (delayMs: number) => {
        if (settled) return;
        retriesUsed++;
        currentTimeoutMs = Math.min(
          this.maxTimeoutMs,
          Math.round(currentTimeoutMs * this.timeoutMultiplier),
        );
        if (delayMs <= 0) {
          dispatchAttempt();
          return;
        }
        retryDelayTimer = this.timer.setTimeout(() => {
          retryDelayTimer = null;
          dispatchAttempt();
        }, delayMs);
      };

      const handleError = (attemptId: number, err: VkApiError) => {
        // Discard stale / duplicate errors from superseded attempts
        if (settled || attemptId !== activeAttemptId) {
          return;
        }
        cleanupTimers();

        if (err.kind === 'captcha') {
          const captchaResult = this.onCaptchaRequired?.(err);
          if (captchaResult && typeof (captchaResult as Promise<boolean>).then === 'function') {
            (captchaResult as Promise<boolean>)
              .then((shouldRetry) => {
                if (settled || attemptId !== activeAttemptId) return;
                if (shouldRetry) {
                  dispatchAttempt();
                } else {
                  finishReject(err);
                }
              })
              .catch(() => {
                finishReject(err);
              });
            return;
          }
          finishReject(err);
          return;
        }

        if (err.kind === 'auth_required' && !authRetried && this.onAuthRequired) {
          authRetried = true;
          this.refreshAuthToken()
            .then((newToken) => {
              if (settled || attemptId !== activeAttemptId) return;
              if (newToken) {
                this.accessToken = newToken;
                dispatchAttempt();
              } else {
                finishReject(err);
              }
            })
            .catch(() => {
              finishReject(err);
            });
          return;
        }

        if (err.isRetryable && retriesUsed < maxRetries) {
          if (err.kind === 'rate_limit') {
            const backoffMs = computeJitter(
              this.rateLimitBackoffBaseMs * Math.pow(2, retriesUsed),
            );
            this.rateLimiter.backoff(backoffMs);
            scheduleRetry(0);
          } else {
            const delayMs = computeJitter(Math.min(5000, 300 * Math.pow(2, retriesUsed)));
            scheduleRetry(delayMs);
          }
          return;
        }

        finishReject(err);
      };

      const dispatchAttempt = () => {
        if (settled) return;
        const attemptId = ++activeAttemptId;

        this.rateLimiter
          .schedule(
            () => {
              if (settled || attemptId !== activeAttemptId) {
                return Promise.resolve();
              }

              const callParams: VkApiCallParams = {
                ...params,
                v: this.apiVersion,
                access_token: this.accessToken,
              };

              activeTimeoutTimer = this.timer.setTimeout(() => {
                activeTimeoutTimer = null;
                if (settled || attemptId !== activeAttemptId) return;

                // Advance activeAttemptId immediately so late response from this attempt is ignored
                activeAttemptId++;
                const timeoutErr = new VkApiError({
                  message: `VK API call "${method}" timed out after ${currentTimeoutMs}ms`,
                  kind: 'transient',
                  code: null,
                  method,
                });

                if (retriesUsed < maxRetries) {
                  scheduleRetry(0);
                } else {
                  finishReject(timeoutErr);
                }
              }, currentTimeoutMs);

              return this.bridge.callApiMethod(method, callParams).then(
                (rawResponse) => {
                  // Kill duplicate/late responses from superseded attempts
                  if (settled || attemptId !== activeAttemptId) {
                    return;
                  }
                  cleanupTimers();

                  const validated = options.validator(rawResponse);
                  if (!validated.ok) {
                    handleError(
                      attemptId,
                      new VkApiError({
                        message: validated.reason,
                        kind: 'validation',
                        code: null,
                        method,
                        cause: rawResponse,
                      }),
                    );
                    return;
                  }

                  finishResolve(validated.data);
                },
                (rawError: unknown) => {
                  if (settled || attemptId !== activeAttemptId) {
                    return;
                  }
                  const info = extractVkErrorInfo(rawError);
                  const kind = classifyVkErrorCode(info.code, info.message);
                  handleError(
                    attemptId,
                    new VkApiError({
                      message: info.message,
                      kind,
                      code: info.code,
                      method,
                      captchaSid: info.captchaSid,
                      captchaImg: info.captchaImg,
                      cause: rawError,
                    }),
                  );
                },
              );
            },
            { priority, signal },
          )
          .catch((queueErr: unknown) => {
            if (settled) return;
            if (queueErr instanceof Error && queueErr.name === 'AbortError') {
              onAbort();
              return;
            }
            const info = extractVkErrorInfo(queueErr);
            finishReject(
              new VkApiError({
                message: info.message,
                kind: 'permanent',
                code: info.code,
                method,
                cause: queueErr,
              }),
            );
          });
      };

      dispatchAttempt();
    });
  }

  private refreshAuthToken(): Promise<string | null> {
    if (!this.onAuthRequired) {
      return Promise.resolve(null);
    }
    if (!this.authRefreshPromise) {
      this.authRefreshPromise = this.onAuthRequired().finally(() => {
        this.authRefreshPromise = null;
      });
    }
    return this.authRefreshPromise;
  }
}
