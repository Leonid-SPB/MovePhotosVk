import { describe, expect, it } from 'vitest';
import { SERVICE_ALBUM_IDS, VIRTUAL_ALBUM_IDS } from '../config/constants';
import {
  checkAlbumOverflow,
  filterDestinationAlbums,
  filterSourceAlbums,
  getPrimaryActionMode,
  isIrreversibleServiceAlbum,
} from './albums';
import type { VkAlbum } from './types';

const sampleAlbums: VkAlbum[] = [
  { id: SERVICE_ALBUM_IDS.TAGGED, owner_id: 1, title: 'Tagged', description: '', size: 3 },
  { id: SERVICE_ALBUM_IDS.PROFILE, owner_id: 1, title: 'Profile', description: '', size: 4 },
  { id: SERVICE_ALBUM_IDS.SAVED, owner_id: 1, title: 'Saved', description: '', size: 10 },
  { id: SERVICE_ALBUM_IDS.WALL, owner_id: 1, title: 'Wall', description: '', size: 8 },
  { id: 20, owner_id: 1, title: 'Zebra', description: '', size: 2 },
  { id: 10, owner_id: 1, title: 'Alpha', description: '', size: 5 },
];

describe('albums domain rules', () => {
  it('filters source albums correctly for personal profiles vs communities', () => {
    const userSrc = filterSourceAlbums(sampleAlbums, 1);
    expect(userSrc.map((a) => a.id)).toEqual([
      SERVICE_ALBUM_IDS.SAVED,
      SERVICE_ALBUM_IDS.WALL,
      10,
      20,
    ]);

    const groupAlbums = sampleAlbums.map((a) => ({ ...a, owner_id: -55 }));
    const groupSrc = filterSourceAlbums(groupAlbums, -55);
    expect(groupSrc.map((a) => a.id)).toEqual([
      SERVICE_ALBUM_IDS.PROFILE,
      SERVICE_ALBUM_IDS.SAVED,
      SERVICE_ALBUM_IDS.WALL,
      10,
      20,
    ]);
  });

  it('filters destination albums allowing User Wall (-7) but excluding Saved/Profile/Tagged', () => {
    const userDst = filterDestinationAlbums(sampleAlbums, 1);
    expect(userDst.map((a) => a.id)).toEqual([SERVICE_ALBUM_IDS.WALL, 10, 20]);

    const groupDst = filterDestinationAlbums(sampleAlbums, -55);
    expect(groupDst.map((a) => a.id)).toEqual([10, 20]);
  });

  it('computes primary action mode and 10,000-photo album overflow', () => {
    expect(getPrimaryActionMode(10, VIRTUAL_ALBUM_IDS.NONE)).toBe('none');
    expect(getPrimaryActionMode(10, VIRTUAL_ALBUM_IDS.EXPORT)).toBe('export');
    expect(getPrimaryActionMode(10, 10)).toBe('reorder');
    expect(getPrimaryActionMode(SERVICE_ALBUM_IDS.WALL, SERVICE_ALBUM_IDS.WALL)).toBe('none');
    expect(getPrimaryActionMode(10, 20)).toBe('move');

    expect(checkAlbumOverflow(500, 9500).overflow).toBe(false);
    expect(checkAlbumOverflow(501, 9500).overflow).toBe(true);
  });

  it('identifies irreversible service albums for personal profiles vs communities', () => {
    expect(isIrreversibleServiceAlbum(10, 100001)).toBe(false);
    expect(isIrreversibleServiceAlbum(SERVICE_ALBUM_IDS.WALL, 100001)).toBe(false);
    expect(isIrreversibleServiceAlbum(SERVICE_ALBUM_IDS.SAVED, 100001)).toBe(true);
    expect(isIrreversibleServiceAlbum(SERVICE_ALBUM_IDS.PROFILE, -45558877)).toBe(true);
    expect(isIrreversibleServiceAlbum(SERVICE_ALBUM_IDS.WALL, -45558877)).toBe(true);
    expect(isIrreversibleServiceAlbum(SERVICE_ALBUM_IDS.TAGGED, 100001)).toBe(true);
  });
});
