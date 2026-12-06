import { describe, expect, it } from 'vitest';
import {
  buildMoveAllPhotosScript,
  buildMovePhotoListScript,
  buildReorderPhotoListScript,
} from './vkScripts';

describe('vkScripts', () => {
  it('builds movePhotoList script for up to 25 IDs using strict VKScript booleans and rejects invalid batches', () => {
    const script = buildMovePhotoListScript(-45558877, 201, [10, 11, 12]);
    expect(script).toContain('var oid=-45558877,tid=201,phl=[10,11,12]');
    expect(script).toContain('API.photos.move');
    expect(script).toContain('if(r==1)');
    expect(script).not.toContain('if(r&&');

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

  it('builds moveAllPhotos script returning moved_ids with strict VKScript boolean checks', () => {
    const script = buildMoveAllPhotosScript(100001, 101, 102, 4);
    expect(script).toContain('var oid=100001,sid=101,tid=102,skp=4;');
    expect(script).toContain('if(phl==false||phl==null)');
    expect(script).toContain('if(r==1){moved_ids.push(phl.items[i].id);}');
    expect(script).toContain('count:24');
  });

  it('builds reorderPhotoList script chaining after photo ID with strict boolean check', () => {
    const script = buildReorderPhotoListScript(100001, 500, [501, 502]);
    expect(script).toContain('var oid=100001,pida=500,phl=[501,502]');
    expect(script).toContain('API.photos.reorderPhotos');
    expect(script).toContain('if(r!=1)');
  });
});
