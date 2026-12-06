import { getMaxResolution } from './photos';
import type {
  DuplicateDatePreference,
  DuplicateKeepCriterion,
  DuplicateKeepRule,
  VkPhoto,
} from './types';

export interface DuplicateGroup {
  groupId: string;
  photos: VkPhoto[];
}

export function reorderKeepRules(
  list: readonly DuplicateKeepCriterion[],
  fromIndex: number,
  toIndex: number,
): DuplicateKeepCriterion[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return [...list];
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  if (moved) {
    copy.splice(toIndex, 0, moved);
  }
  return copy;
}

function resolutionArea(photo: VkPhoto): number {
  const { width, height } = getMaxResolution(photo);
  return width * height;
}

/**
 * Compares two candidate photos on a single keep criterion.
 * Returns > 0 if `a` is strictly preferred over `b` to KEEP, < 0 if `b` is preferred, 0 if tied.
 */
function compareByCriterion(
  a: VkPhoto,
  b: VkPhoto,
  criterion: DuplicateKeepCriterion,
  datePreference: DuplicateDatePreference,
): number {
  switch (criterion) {
    case 'highestRes':
      return resolutionArea(a) - resolutionArea(b);
    case 'mostLikes': {
      const engagementDiff =
        a.likes.count + a.reposts.count - (b.likes.count + b.reposts.count);
      return engagementDiff !== 0 ? engagementDiff : a.likes.count - b.likes.count;
    }
    case 'mostComments':
      return a.comments.count - b.comments.count;
    case 'oldest':
      return datePreference === 'newer' ? a.date - b.date : b.date - a.date;
  }
}

function resolveRuleChain(
  ruleOrOrder: DuplicateKeepRule | readonly DuplicateKeepCriterion[],
): DuplicateKeepCriterion[] {
  if (Array.isArray(ruleOrOrder)) {
    return [...ruleOrOrder];
  }
  switch (ruleOrOrder) {
    case 'first':
      return [];
    case 'highestRes':
      return ['highestRes', 'mostLikes', 'mostComments', 'oldest'];
    case 'mostLikes':
      return ['mostLikes', 'mostComments', 'highestRes', 'oldest'];
    case 'mostComments':
      return ['mostComments', 'mostLikes', 'highestRes', 'oldest'];
    case 'oldest':
      return ['oldest', 'mostLikes', 'mostComments', 'highestRes'];
    default:
      return ['mostLikes', 'mostComments', 'highestRes', 'oldest'];
  }
}

/**
 * Determines which single photo to KEEP inside a duplicate group using a hierarchical rule chain.
 * Each rule breaks ties left-to-right; if all rules tie, the first photo in the group is kept.
 */
export function pickKeptPhotoId(
  photos: VkPhoto[],
  ruleOrOrder: DuplicateKeepRule | readonly DuplicateKeepCriterion[],
  datePreference: DuplicateDatePreference = 'older',
): number | null {
  if (photos.length === 0) return null;

  const chain = resolveRuleChain(ruleOrOrder);
  if (chain.length === 0) {
    return photos[0]?.id ?? null;
  }

  let best = photos[0]!;
  for (let i = 1; i < photos.length; i++) {
    const cand = photos[i]!;
    for (const criterion of chain) {
      const cmp = compareByCriterion(cand, best, criterion, datePreference);
      if (cmp > 0) {
        best = cand;
        break;
      }
      if (cmp < 0) {
        break;
      }
    }
  }

  return best.id;
}

/**
 * Returns IDs of all duplicate photos to SELECT for cleanup (all photos except the kept copy in each group).
 */
export function selectDuplicatesByRule(
  groups: DuplicateGroup[],
  ruleOrOrder: DuplicateKeepRule | readonly DuplicateKeepCriterion[],
  datePreference: DuplicateDatePreference = 'older',
): number[] {
  const toSelect: number[] = [];
  for (const group of groups) {
    if (group.photos.length < 2) continue;
    const keepId = pickKeptPhotoId(group.photos, ruleOrOrder, datePreference);
    for (const photo of group.photos) {
      if (photo.id !== keepId) {
        toSelect.push(photo.id);
      }
    }
  }
  return toSelect;
}

/**
 * Removes moved photo IDs from duplicate groups and drops any group left with fewer than 2 photos.
 */
export function pruneOrphanDuplicateGroups(
  groups: DuplicateGroup[],
  movedIds: Set<number>,
): DuplicateGroup[] {
  const next: DuplicateGroup[] = [];
  for (const group of groups) {
    const remaining = group.photos.filter((p) => !movedIds.has(p.id));
    if (remaining.length >= 2) {
      next.push({ ...group, photos: remaining });
    }
  }
  return next;
}

/**
 * Filters duplicate groups to only those touching a specific album ID.
 */
export function filterDuplicateGroupsByAlbum(
  groups: DuplicateGroup[],
  albumId: number | null,
): DuplicateGroup[] {
  if (albumId === null) {
    return groups;
  }
  return groups.filter((group) => group.photos.some((p) => p.album_id === albumId));
}

export function flattenDuplicateGroups(groups: DuplicateGroup[]): VkPhoto[] {
  const flat: VkPhoto[] = [];
  for (const g of groups) {
    flat.push(...g.photos);
  }
  return flat;
}

export const DUPLICATE_PAGE_MAX_PHOTOS = 100;

export interface DuplicateGroupPage {
  groups: DuplicateGroup[];
  groupIndexOffset: number;
  photoIndexOffset: number;
  photos: VkPhoto[];
}

/**
 * Packs whole duplicate groups into pages of up to `maxPhotosPerPage` photos
 * (never splitting a group across pages) so large duplicate lists render instantaneously.
 */
export function paginateDuplicateGroups(
  groups: DuplicateGroup[],
  maxPhotosPerPage: number = DUPLICATE_PAGE_MAX_PHOTOS,
): DuplicateGroupPage[] {
  if (groups.length === 0) return [];

  const pages: DuplicateGroupPage[] = [];
  let currentGroups: DuplicateGroup[] = [];
  let currentPhotos: VkPhoto[] = [];
  let groupOffset = 0;
  let photoOffset = 0;

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]!;
    if (currentGroups.length > 0 && currentPhotos.length + group.photos.length > maxPhotosPerPage) {
      pages.push({
        groups: currentGroups,
        groupIndexOffset: groupOffset,
        photoIndexOffset: photoOffset,
        photos: currentPhotos,
      });
      groupOffset = i;
      photoOffset += currentPhotos.length;
      currentGroups = [];
      currentPhotos = [];
    }
    currentGroups.push(group);
    currentPhotos.push(...group.photos);
  }

  if (currentGroups.length > 0) {
    pages.push({
      groups: currentGroups,
      groupIndexOffset: groupOffset,
      photoIndexOffset: photoOffset,
      photos: currentPhotos,
    });
  }

  return pages;
}
