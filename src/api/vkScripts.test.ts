import { describe, expect, it } from 'vitest';
import {
  buildMoveAllPhotosScript,
  buildMovePhotoListScript,
  buildReorderPhotoListScript,
} from './vkScripts';

describe('vkScripts', () => {
  it('builds movePhotoList script without VKScript cross-type comparisons and rejects invalid batches', () => {
    const script = buildMovePhotoListScript(-45558877, 201, [10, 11, 12]);
    expect(script).toContain('var oid=-45558877,tid=201,phl=[10,11,12]');
    expect(script).toContain('API.photos.move');
    expect(script).toContain('rsp.push({id:phl[i],ok:r});');
    expect(script).not.toContain('if(');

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

  it('builds moveAllPhotos script without VKScript cross-type comparisons', () => {
    const script = buildMoveAllPhotosScript(100001, 101, 102, 4);
    expect(script).toContain('var oid=100001,sid=101,tid=102,skp=4;');
    expect(script).toContain('rsp.push({id:items[i].id,ok:r});');
    expect(script).toContain('return {ph_cnt:items.length,results:rsp};');
    expect(script).toContain('count:24');
    expect(script).not.toContain('==false');
    expect(script).not.toContain('==null');
    expect(script).not.toContain('if(');
  });

  it('builds reorderPhotoList script chaining after photo ID with string-safe comparison', () => {
    const script = buildReorderPhotoListScript(100001, 500, [501, 502]);
    expect(script).toContain('var oid=100001,pida=500,phl=[501,502]');
    expect(script).toContain('API.photos.reorderPhotos');
    expect(script).toContain('if((""+r)!="1")');
  });
});
