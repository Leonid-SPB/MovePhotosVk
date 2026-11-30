import { getMaxResolution } from './photos';
import type { DuplicateKeepRule, VkPhoto } from './types';

export interface DuplicateGroup {
  groupId: string;
  photos: VkPhoto[];
}

function resolutionArea(photo: VkPhoto): number {
  const { width, height } = getMaxResolution(photo);
  return width * height;
}

/**
 * Determines which single photo to KEEP inside a duplicate group according to the chosen rule.
 */
export function pickKeptPhotoId(photos: VkPhoto[], rule: DuplicateKeepRule): number | null {
  if (photos.length === 0) return null;
  if (rule === 'first') {
    return photos[0]?.id ?? null;
  }

  let best = photos[0]!;
  for (let i = 1; i < photos.length; i++) {
    const cand = photos[i]!;
    if (rule === 'highestRes') {
      const areaDiff = resolutionArea(cand) - resolutionArea(best);
      if (
        areaDiff > 0 ||
        (areaDiff === 0 && cand.likes.count > best.likes.count) ||
        (areaDiff === 0 && cand.likes.count === best.likes.count && cand.date < best.date)
      ) {
        best = cand;
      }
    } else if (rule === 'mostLikes') {
      const likesDiff = cand.likes.count - best.likes.count;
      if (
        likesDiff > 0 ||
        (likesDiff === 0 && resolutionArea(cand) > resolutionArea(best)) ||
        (likesDiff === 0 && resolutionArea(cand) === resolutionArea(best) && cand.date < best.date)
      ) {
        best = cand;
      }
    } else if (rule === 'oldest') {
      if (
        cand.date < best.date ||
        (cand.date === best.date && resolutionArea(cand) > resolutionArea(best))
      ) {
        best = cand;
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
  rule: DuplicateKeepRule,
): number[] {
  const toSelect: number[] = [];
  for (const group of groups) {
    if (group.photos.length < 2) continue;
    const keepId = pickKeptPhotoId(group.photos, rule);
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
