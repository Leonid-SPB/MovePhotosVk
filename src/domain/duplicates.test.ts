import { describe, expect, it } from 'vitest';
import {
  filterDuplicateGroupsByAlbum,
  paginateDuplicateGroups,
  pickKeptPhotoId,
  pruneOrphanDuplicateGroups,
  selectDuplicatesByRule,
  type DuplicateGroup,
} from './duplicates';
import type { VkPhoto } from './types';

function makePhoto(
  id: number,
  albumId: number,
  width: number,
  likes: number,
  date: number,
  reposts: number = 0,
  comments: number = 0,
): VkPhoto {
  return {
    id,
    album_id: albumId,
    owner_id: 1,
    date,
    text: '',
    sizes: [{ type: 'y', url: `https://cdn.vk.ru/${id}.jpg`, width, height: Math.round(width * 0.75) }],
    likes: { count: likes },
    comments: { count: comments },
    reposts: { count: reposts },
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

  it('applies hierarchical rule chains with tie-breaking and keeps first photo if all criteria tie', () => {
    // Same resolution (800), photo 202 has more likes+reposts (10+5=15 vs 12+1=13)
    const tieRes = [
      makePhoto(201, 101, 800, 12, 1000, 1, 2),
      makePhoto(202, 102, 800, 10, 2000, 5, 1),
    ];
    expect(
      pickKeptPhotoId(tieRes, ['highestRes', 'mostLikes', 'oldest', 'mostComments']),
    ).toBe(202);

    // Reordering 'oldest' ahead of 'mostLikes' flips the winner to photo 201 (older)
    expect(
      pickKeptPhotoId(tieRes, ['highestRes', 'oldest', 'mostLikes', 'mostComments'], 'older'),
    ).toBe(201);

    // Switching datePreference to 'newer' flips the winner to photo 202 (newer)
    expect(
      pickKeptPhotoId(tieRes, ['highestRes', 'oldest', 'mostLikes', 'mostComments'], 'newer'),
    ).toBe(202);

    // Complete tie across all criteria -> final rule keeps first in group (301)
    const allTied = [
      makePhoto(301, 101, 800, 5, 1000, 2, 1),
      makePhoto(302, 102, 800, 5, 1000, 2, 1),
    ];
    expect(
      pickKeptPhotoId(allTied, ['highestRes', 'mostLikes', 'oldest', 'mostComments']),
    ).toBe(301);
  });

  it('paginates duplicate groups without splitting groups across pages', () => {
    const groups: DuplicateGroup[] = [
      { groupId: 'g1', photos: [makePhoto(1, 101, 800, 1, 100), makePhoto(2, 102, 800, 1, 101), makePhoto(3, 103, 800, 1, 102)] },
      { groupId: 'g2', photos: [makePhoto(4, 101, 800, 1, 103), makePhoto(5, 102, 800, 1, 104)] },
      { groupId: 'g3', photos: [makePhoto(6, 101, 800, 1, 105), makePhoto(7, 102, 800, 1, 106), makePhoto(8, 103, 800, 1, 107)] },
    ];

    const pages = paginateDuplicateGroups(groups, 5);
    expect(pages.length).toBe(2);
    expect(pages[0]?.groups.map((g) => g.groupId)).toEqual(['g1', 'g2']);
    expect(pages[0]?.groupIndexOffset).toBe(0);
    expect(pages[0]?.photoIndexOffset).toBe(0);
    expect(pages[0]?.photos.length).toBe(5);

    expect(pages[1]?.groups.map((g) => g.groupId)).toEqual(['g3']);
    expect(pages[1]?.groupIndexOffset).toBe(2);
    expect(pages[1]?.photoIndexOffset).toBe(5);
    expect(pages[1]?.photos.length).toBe(3);
  });
});
