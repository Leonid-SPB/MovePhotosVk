import { describe, expect, it } from 'vitest';
import {
  PhotosGetResponseSchema,
  validateMoveAllPhotosResponse,
  validateMovePhotoListResponse,
  validateReorderPhotoListResponse,
  validateWithSchema,
} from './validators';

describe('VK API Zod validators', () => {
  it('validates photos.get and supplies safe defaults for non-extended records', () => {
    const raw = {
      count: 1,
      items: [
        {
          id: 5001,
          album_id: 101,
          owner_id: 100001,
          sizes: [{ type: 's', url: 'https://cdn.example/1.jpg' }],
        },
      ],
    };

    const res = validateWithSchema(PhotosGetResponseSchema, raw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.items[0]?.likes.count).toBe(0);
      expect(res.data.items[0]?.comments.count).toBe(0);
      expect(res.data.items[0]?.text).toBe('');
    }
  });

  it('rejects malformed or truncated photos.get payloads', () => {
    const res = validateWithSchema(PhotosGetResponseSchema, { count: 'bad', items: null });
    expect(res.ok).toBe(false);
  });

  it('validates movePhotoList batch completeness and photo ID alignment', () => {
    const okRes = validateMovePhotoListResponse(
      [
        { id: 10, ok: 1, err: 0 },
        { id: 11, ok: 0, err: 15 },
      ],
      [10, 11],
    );
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.data).toEqual([
        { id: 10, ok: true, errorCode: undefined },
        { id: 11, ok: false, errorCode: 15 },
      ]);
    }

    const truncated = validateMovePhotoListResponse([{ id: 10, ok: 1, err: 0 }], [10, 11]);
    expect(truncated.ok).toBe(false);

    const mismatched = validateMovePhotoListResponse(
      [
        { id: 10, ok: 1, err: 0 },
        { id: 99, ok: 1, err: 0 },
      ],
      [10, 11],
    );
    expect(mismatched.ok).toBe(false);
  });

  it('validates moveAllPhotos results array and legacy counts and detects inconsistencies', () => {
    const fromResults = validateMoveAllPhotosResponse({
      ph_cnt: 3,
      results: [
        { id: 1, ok: 1 },
        { id: 2, ok: false },
        { id: 3, ok: 1 },
      ],
    });
    expect(fromResults.ok).toBe(true);
    if (fromResults.ok) {
      expect(fromResults.data).toEqual({ phCnt: 3, movedIds: [1, 3], errCnt: 1 });
    }

    const mismatchedResults = validateMoveAllPhotosResponse({
      ph_cnt: 3,
      results: [{ id: 1, ok: 1 }],
    });
    expect(mismatchedResults.ok).toBe(false);

    const valid = validateMoveAllPhotosResponse({ ph_cnt: 3, moved_ids: [1, 2], err_cnt: 1 });
    expect(valid.ok).toBe(true);

    const inconsistent = validateMoveAllPhotosResponse({
      ph_cnt: 2,
      moved_ids: [1, 2, 3],
      err_cnt: 0,
    });
    expect(inconsistent.ok).toBe(false);
  });

  it('validates reorderPhotoList completeness', () => {
    const ok = validateReorderPhotoListResponse({ count: 3, last_id: 30 }, 3);
    expect(ok.ok).toBe(true);

    const incomplete = validateReorderPhotoListResponse({ count: 2, last_id: 20 }, 3);
    expect(incomplete.ok).toBe(false);
  });
});
