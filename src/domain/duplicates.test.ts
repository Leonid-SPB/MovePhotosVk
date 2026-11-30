import { describe, expect, it } from 'vitest';
import {
  filterDuplicateGroupsByAlbum,
  pickKeptPhotoId,
  pruneOrphanDuplicateGroups,
  selectDuplicatesByRule,
  type DuplicateGroup,
} from './duplicates';
import type { VkPhoto } from './types';

function makePhoto(id: number, albumId: number, width: number, likes: number, date: number): VkPhoto {
  return {
    id,
    album_id: albumId,
    owner_id: 1,
    date,
    text: '',
    sizes: [{ type: 'y', url: `https://cdn.vk.ru/${id}.jpg`, width, height: Math.round(width * 0.75) }],
    likes: { count: likes },
    comments: { count: 0 },
    reposts: { count: 0 },
  };
}

describe('duplicates domain rules', () => {
  const photos = [
    makePhoto(1, 101, 600, 10, 2000),
    makePhoto(2, 102, 1280, 5, 3000),
    makePhoto(3, 103, 800, 50, 1000),
  ];

  it('picks the kept photo accurately for all 4 smart-select rules', () => {
    expect(pickKeptPhotoId(photos, 'highestRes')).toBe(2);
    expect(pickKeptPhotoId(photos, 'mostLikes')).toBe(3);
    expect(pickKeptPhotoId(photos, 'oldest')).toBe(3);
    expect(pickKeptPhotoId(photos, 'first')).toBe(1);
  });

  it('selects all duplicates except the kept copy and prunes orphaned single-photo groups', () => {
    const groups: DuplicateGroup[] = [
      { groupId: 'dup_1', photos },
      { groupId: 'dup_2', photos: [makePhoto(10, 101, 400, 1, 100), makePhoto(11, 102, 800, 2, 200)] },
    ];

    expect(selectDuplicatesByRule(groups, 'highestRes')).toEqual([1, 3, 10]);

    // Moving photo 10 leaves only photo 11 in dup_2 -> dup_2 is pruned!
    const pruned = pruneOrphanDuplicateGroups(groups, new Set([10]));
    expect(pruned.length).toBe(1);
    expect(pruned[0]?.groupId).toBe('dup_1');

    // Album filter keeps only groups touching album 103
    const filtered = filterDuplicateGroupsByAlbum(groups, 103);
    expect(filtered.map((g) => g.groupId)).toEqual(['dup_1']);
  });
});
