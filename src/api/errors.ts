export const VK_API_ERROR_CODES = {
  UNKNOWN: 1,
  AUTH_FAILED: 5,
  TOO_MANY_REQUESTS: 6,
  INTERNAL_SERVER_ERROR: 10,
  CAPTCHA_NEEDED: 14,
  ACCESS_DENIED: 15,
  RATE_LIMIT_REACHED: 29,
  INVALID_PARAMS: 100,
  ALBUM_ACCESS_DENIED: 200,
  ALBUM_FULL: 300,
} as const;

export type VkErrorKind =
  | 'transient'
  | 'rate_limit'
  | 'auth_required'
  | 'captcha'
  | 'access_denied'
  | 'album_full'
  | 'aborted'
  | 'validation'
  | 'permanent';

export interface ExtractedVkError {
  code: number | null;
  message: string;
  captchaSid?: string;
  captchaImg?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function readNumber(obj: Record<string, unknown> | null, key: string): number | null {
  if (!obj) return null;
  const val = obj[key];
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && /^\d+$/.test(val)) return Number.parseInt(val, 10);
  return null;
}

function readString(obj: Record<string, unknown> | null, key: string): string | null {
  if (!obj) return null;
  const val = obj[key];
  return typeof val === 'string' && val.trim().length > 0 ? val : null;
}

/**
 * Safely extracts VK API / VK Bridge error code and description across all
 * known VK Bridge v2/v3 rejection shapes without throwing on malformed objects.
 */
export function extractVkErrorInfo(rawError: unknown): ExtractedVkError {
  if (rawError instanceof VkApiError) {
    return {
      code: rawError.code,
      message: rawError.message,
      captchaSid: rawError.captchaSid,
      captchaImg: rawError.captchaImg,
    };
  }

  if (typeof rawError === 'string') {
    return { code: null, message: rawError || 'Unknown VK API error' };
  }

  const root = asRecord(rawError);
  if (!root) {
    return { code: null, message: 'Unknown VK API error' };
  }

  const errorData = asRecord(root.error_data);
  const errorReasonObj = asRecord(errorData?.error_reason);
  const nestedError = asRecord(root.error);

  const code =
    readNumber(errorReasonObj, 'error_code') ??
    readNumber(errorData, 'error_code') ??
    readNumber(nestedError, 'error_code') ??
    readNumber(root, 'error_code');

  const captchaSid =
    readString(errorReasonObj, 'captcha_sid') ??
    readString(errorData, 'captcha_sid') ??
    readString(nestedError, 'captcha_sid') ??
    undefined;

  const captchaImg =
    readString(errorReasonObj, 'captcha_img') ??
    readString(errorData, 'captcha_img') ??
    readString(nestedError, 'captcha_img') ??
    undefined;

  const message =
    readString(errorReasonObj, 'error_msg') ??
    readString(errorData, 'error_msg') ??
    readString(errorData, 'error_reason') ??
    readString(errorData, 'error_description') ??
    readString(nestedError, 'error_msg') ??
    readString(root, 'error_msg') ??
    readString(root, 'message') ??
    'Unknown VK API error';

  return { code, message, captchaSid, captchaImg };
}

export function classifyVkErrorCode(code: number | null, message: string): VkErrorKind {
  if (code === VK_API_ERROR_CODES.TOO_MANY_REQUESTS || code === VK_API_ERROR_CODES.RATE_LIMIT_REACHED) {
    return 'rate_limit';
  }
  if (code === VK_API_ERROR_CODES.AUTH_FAILED) {
    return 'auth_required';
  }
  if (code === VK_API_ERROR_CODES.CAPTCHA_NEEDED) {
    return 'captcha';
  }
  if (code === VK_API_ERROR_CODES.ACCESS_DENIED || code === VK_API_ERROR_CODES.ALBUM_ACCESS_DENIED) {
    return 'access_denied';
  }
  if (code === VK_API_ERROR_CODES.ALBUM_FULL) {
    return 'album_full';
  }
  if (code === VK_API_ERROR_CODES.INTERNAL_SERVER_ERROR || code === VK_API_ERROR_CODES.UNKNOWN) {
    return 'transient';
  }
  if (code === null) {
    const lower = message.toLowerCase();
    if (
      lower.includes('timeout') ||
      lower.includes('network') ||
      lower.includes('failed to fetch') ||
      lower.includes('connection') ||
      lower.includes('offline')
    ) {
      return 'transient';
    }
  }
  return 'permanent';
}

export class VkApiError extends Error {
  readonly kind: VkErrorKind;
  readonly code: number | null;
  readonly method: string;
  readonly captchaSid?: string;
  readonly captchaImg?: string;
  readonly cause?: unknown;

  constructor(opts: {
    message: string;
    kind: VkErrorKind;
    code: number | null;
    method: string;
    captchaSid?: string;
    captchaImg?: string;
    cause?: unknown;
  }) {
    super(opts.message);
    this.name = 'VkApiError';
    this.kind = opts.kind;
    this.code = opts.code;
    this.method = opts.method;
    this.captchaSid = opts.captchaSid;
    this.captchaImg = opts.captchaImg;
    this.cause = opts.cause;
  }

  get isRetryable(): boolean {
    return (
      this.kind === 'transient' ||
      this.kind === 'rate_limit' ||
      this.kind === 'validation'
    );
  }
}
