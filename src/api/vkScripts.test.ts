import { describe, expect, it } from 'vitest';
import {
  buildMoveAllPhotosScript,
  buildMovePhotoListScript,
  buildReorderPhotoListScript,
} from './vkScripts';

describe('vkScripts', () => {
  it('builds movePhotoList script for up to 25 IDs and rejects invalid batches', () => {
    const script = buildMovePhotoListScript(-45558877, 201, [10, 11, 12]);
    expect(script).toContain('var oid=-45558877,tid=201,phl=[10,11,12]');
    expect(script).toContain('API.photos.move');

    expect(() => buildMovePhotoListScript(1, 2, [])).toThrow();
    expect(() =>
      buildMovePhotoListScript(
        1,
        2,
        Array.from({ length: 26 }, (_, i) => i + 1),
      ),
    ).toThrow();
    expect(() => buildMovePhotoListScript(1, 2, [0])).toThrow();
  });

  it('builds moveAllPhotos script returning moved_ids for Undo support', () => {
    const script = buildMoveAllPhotosScript(100001, 101, 102, 4);
    expect(script).toContain('var oid=100001,sid=101,tid=102,skp=4;');
    expect(script).toContain('moved_ids.push(phl.items[i].id)');
    expect(script).toContain('count:24');
  });

  it('builds reorderPhotoList script chaining after photo ID', () => {
    const script = buildReorderPhotoListScript(100001, 500, [501, 502]);
    expect(script).toContain('var oid=100001,pida=500,phl=[501,502]');
    expect(script).toContain('API.photos.reorderPhotos');
  });
});
