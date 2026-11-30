import { APP_CONFIG } from '../config/constants';

function assertSafeInt(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Invalid VKScript parameter "${name}": expected safe integer, got ${String(value)}`);
  }
}

function assertPositiveInt(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Invalid VKScript parameter "${name}": expected positive integer, got ${String(value)}`);
  }
}

function assertNonNegativeInt(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid VKScript parameter "${name}": expected non-negative integer, got ${String(value)}`);
  }
}

/**
 * Builds a VKScript execute payload that moves up to 25 photos into targetAlbumId
 * and returns per-photo `{ id, ok, err }` objects for strict batch completeness verification.
 */
export function buildMovePhotoListScript(
  ownerId: number,
  targetAlbumId: number,
  photoIds: number[],
): string {
  assertSafeInt(ownerId, 'ownerId');
  assertSafeInt(targetAlbumId, 'targetAlbumId');

  if (photoIds.length === 0 || photoIds.length > APP_CONFIG.EXECUTE_MOVE_BATCH_SIZE) {
    throw new Error(
      `movePhotoList batch size must be between 1 and ${APP_CONFIG.EXECUTE_MOVE_BATCH_SIZE}, got ${photoIds.length}`,
    );
  }
  for (const id of photoIds) {
    assertPositiveInt(id, 'photoId');
  }

  return [
    `var oid=${ownerId},tid=${targetAlbumId},phl=[${photoIds.join(',')}],rsp=[],i=0,r;`,
    'while(i<phl.length){',
    'r=API.photos.move({owner_id:oid,target_album_id:tid,photo_id:phl[i]});',
    'if(r&&!r.error_code){rsp.push({id:phl[i],ok:1,err:0});}',
    'else{rsp.push({id:phl[i],ok:0,err:r.error_code||1});}',
    'i=i+1;',
    '}',
    'return rsp;',
  ].join('');
}

/**
 * Builds a VKScript execute payload that fetches up to 24 photos from srcAlbumId
 * and moves them into targetAlbumId (total 25 VK API calls per execute).
 * Returns `{ ph_cnt, moved_ids, err_cnt }` so Move All is fully Undoable.
 */
export function buildMoveAllPhotosScript(
  ownerId: number,
  srcAlbumId: number,
  targetAlbumId: number,
  skipCnt: number,
): string {
  assertSafeInt(ownerId, 'ownerId');
  assertSafeInt(srcAlbumId, 'srcAlbumId');
  assertSafeInt(targetAlbumId, 'targetAlbumId');
  assertNonNegativeInt(skipCnt, 'skipCnt');

  return [
    `var oid=${ownerId},sid=${srcAlbumId},tid=${targetAlbumId},skp=${skipCnt};`,
    'var phl,i=0,err_cnt=0,moved_ids=[],r;',
    `phl=API.photos.get({owner_id:oid,album_id:sid,offset:skp,count:${APP_CONFIG.EXECUTE_MOVE_ALL_BATCH_SIZE}});`,
    'if(!phl||phl.error_code){return {ph_cnt:0,moved_ids:[],err_cnt:0,error_code:phl.error_code||1};}',
    'while(i<phl.items.length){',
    'r=API.photos.move({owner_id:oid,target_album_id:tid,photo_id:phl.items[i].id});',
    'if(r&&!r.error_code){moved_ids.push(phl.items[i].id);}',
    'else{err_cnt=err_cnt+1;}',
    'i=i+1;',
    '}',
    'return {ph_cnt:phl.items.length,moved_ids:moved_ids,err_cnt:err_cnt};',
  ].join('');
}

/**
 * Builds a VKScript execute payload that reorders up to 25 photos sequentially
 * after `afterPhotoId`, returning `{ count, last_id }` or partial `{ count, last_id, error_code }`.
 */
export function buildReorderPhotoListScript(
  ownerId: number,
  afterPhotoId: number,
  photoIds: number[],
): string {
  assertSafeInt(ownerId, 'ownerId');
  assertPositiveInt(afterPhotoId, 'afterPhotoId');

  if (photoIds.length === 0 || photoIds.length > APP_CONFIG.EXECUTE_REORDER_BATCH_SIZE) {
    throw new Error(
      `reorderPhotoList batch size must be between 1 and ${APP_CONFIG.EXECUTE_REORDER_BATCH_SIZE}, got ${photoIds.length}`,
    );
  }
  for (const id of photoIds) {
    assertPositiveInt(id, 'photoId');
  }

  return [
    `var oid=${ownerId},pida=${afterPhotoId},phl=[${photoIds.join(',')}],i=0,r;`,
    'while(i<phl.length){',
    'r=API.photos.reorderPhotos({owner_id:oid,after:pida,photo_id:phl[i]});',
    'if(!r||r.error_code){return {count:i,last_id:pida,error_code:r.error_code||1};}',
    'pida=phl[i];',
    'i=i+1;',
    '}',
    'return {count:phl.length,last_id:pida};',
  ].join('');
}
