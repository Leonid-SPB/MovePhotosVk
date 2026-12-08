import { z } from 'zod';
import type {
  MoveAllBatchResult,
  MoveBatchItemResult,
  ReorderBatchResult,
  VkAlbum,
  VkGroup,
  VkPhoto,
} from '../domain/types';

export const VkGroupSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  screen_name: z.string().optional(),
  deactivated: z.string().optional(),
});

export const GroupsGetResponseSchema = z.object({
  count: z.number().int().nonnegative(),
  items: z.array(VkGroupSchema),
});

export const VkAlbumSchema = z.object({
  id: z.number().int(),
  owner_id: z.number().int(),
  title: z.string(),
  description: z.string().optional().default(''),
  size: z.number().int().nonnegative().optional().default(0),
});

export const PhotosGetAlbumsResponseSchema = z.object({
  count: z.number().int().nonnegative(),
  items: z.array(VkAlbumSchema),
});

export const VkPhotoSizeSchema = z.object({
  type: z.string().min(1),
  url: z.string().min(1),
  width: z.number().int().nonnegative().optional().default(0),
  height: z.number().int().nonnegative().optional().default(0),
});

const CounterSchema = z
  .object({ count: z.number().int().nonnegative() })
  .optional()
  .default({ count: 0 });

export const VkPhotoSchema = z.object({
  id: z.number().int().positive(),
  album_id: z.number().int(),
  owner_id: z.number().int(),
  date: z.number().int().nonnegative().optional().default(0),
  text: z.string().optional().default(''),
  sizes: z.array(VkPhotoSizeSchema).optional().default([]),
  likes: CounterSchema,
  comments: CounterSchema,
  reposts: CounterSchema,
});

export const PhotosGetResponseSchema = z.object({
  count: z.number().int().nonnegative(),
  items: z.array(VkPhotoSchema),
});

export const PhotosGetAllResponseSchema = z.object({
  count: z.number().int().nonnegative(),
  items: z.array(VkPhotoSchema),
});

export const PhotosGetByIdResponseSchema = z.array(VkPhotoSchema);

export const CreateAlbumResponseSchema = VkAlbumSchema;

const MovePhotoItemRawSchema = z.object({
  id: z.number().int().positive(),
  ok: z
    .union([z.boolean(), z.number(), z.null()])
    .transform((v) => v === true || v === 1),
  err: z.number().int().nonnegative().optional().default(0),
});

export const MovePhotoListRawSchema = z.array(MovePhotoItemRawSchema);

const MoveAllRawSchema = z.object({
  ph_cnt: z.number().int().nonnegative(),
  results: z.array(MovePhotoItemRawSchema).optional(),
  moved_ids: z.array(z.number().int().positive()).optional(),
  err_cnt: z.number().int().nonnegative().optional(),
  error_code: z.number().int().positive().optional(),
});

const ReorderRawSchema = z.object({
  count: z.number().int().nonnegative(),
  last_id: z.number().int().nonnegative().optional().default(0),
  error_code: z.number().int().positive().optional(),
});

export interface ValidationFailure {
  ok: false;
  reason: string;
}

export interface ValidationSuccess<T> {
  ok: true;
  data: T;
}

export type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure;

export function validateWithSchema<TOut, TDef extends z.ZodTypeDef = z.ZodTypeDef, TIn = unknown>(
  schema: z.ZodType<TOut, TDef, TIn>,
  raw: unknown,
): ValidationResult<TOut> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join('.') || 'root';
    return {
      ok: false,
      reason: `Malformed VK API payload at "${path}": ${issue?.message ?? 'invalid schema'}`,
    };
  }
  return { ok: true, data: parsed.data };
}

export function validateMovePhotoListResponse(
  raw: unknown,
  expectedPhotoIds: number[],
): ValidationResult<MoveBatchItemResult[]> {
  const parsed = validateWithSchema(MovePhotoListRawSchema, raw);
  if (!parsed.ok) return parsed;

  if (parsed.data.length !== expectedPhotoIds.length) {
    return {
      ok: false,
      reason: `Incomplete movePhotoList response: expected ${expectedPhotoIds.length} items, got ${parsed.data.length}`,
    };
  }

  for (let i = 0; i < expectedPhotoIds.length; i++) {
    const item = parsed.data[i];
    if (!item || item.id !== expectedPhotoIds[i]) {
      return {
        ok: false,
        reason: `Corrupted movePhotoList response at index ${i}: expected photo ID ${expectedPhotoIds[i]}, got ${item?.id}`,
      };
    }
  }

  return {
    ok: true,
    data: parsed.data.map((item) => ({
      id: item.id,
      ok: item.ok,
      errorCode: item.err > 0 ? item.err : undefined,
    })),
  };
}

export function validateMoveAllPhotosResponse(
  raw: unknown,
): ValidationResult<MoveAllBatchResult> {
  const parsed = validateWithSchema(MoveAllRawSchema, raw);
  if (!parsed.ok) return parsed;

  if (parsed.data.error_code) {
    return {
      ok: false,
      reason: `moveAllPhotos script returned VK error_code ${parsed.data.error_code}`,
    };
  }

  if (parsed.data.results) {
    if (parsed.data.results.length !== parsed.data.ph_cnt) {
      return {
        ok: false,
        reason: `Inconsistent moveAllPhotos results: results(${parsed.data.results.length}) != fetched(${parsed.data.ph_cnt})`,
      };
    }

    const movedIds: number[] = [];
    let errCnt = 0;
    for (const item of parsed.data.results) {
      if (item.ok) {
        movedIds.push(item.id);
      } else {
        errCnt++;
      }
    }

    return {
      ok: true,
      data: {
        phCnt: parsed.data.ph_cnt,
        movedIds,
        errCnt,
      },
    };
  }

  const movedIds = parsed.data.moved_ids ?? [];
  const errCnt = parsed.data.err_cnt ?? 0;

  if (movedIds.length + errCnt > parsed.data.ph_cnt) {
    return {
      ok: false,
      reason: `Inconsistent moveAllPhotos counts: moved(${movedIds.length}) + err(${errCnt}) > fetched(${parsed.data.ph_cnt})`,
    };
  }

  return {
    ok: true,
    data: {
      phCnt: parsed.data.ph_cnt,
      movedIds,
      errCnt,
    },
  };
}

export function validateReorderPhotoListResponse(
  raw: unknown,
  expectedCount: number,
): ValidationResult<ReorderBatchResult> {
  const parsed = validateWithSchema(ReorderRawSchema, raw);
  if (!parsed.ok) return parsed;

  if (parsed.data.error_code) {
    return {
      ok: true,
      data: {
        count: parsed.data.count,
        lastId: parsed.data.last_id,
        errorCode: parsed.data.error_code,
      },
    };
  }

  if (parsed.data.count !== expectedCount) {
    return {
      ok: false,
      reason: `Incomplete reorderPhotoList response: expected ${expectedCount}, got ${parsed.data.count}`,
    };
  }

  return {
    ok: true,
    data: {
      count: parsed.data.count,
      lastId: parsed.data.last_id,
    },
  };
}

export type ValidatedGroupsResponse = { count: number; items: VkGroup[] };
export type ValidatedAlbumsResponse = { count: number; items: VkAlbum[] };
export type ValidatedPhotosResponse = { count: number; items: VkPhoto[] };
