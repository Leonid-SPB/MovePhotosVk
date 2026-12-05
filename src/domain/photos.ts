import { APP_CONFIG } from '../config/constants';
import type { FilterCriteria, SortRule, VkPhoto } from './types';

const NO_PREVIEW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180"><rect width="240" height="180" fill="#e8eaee"/><rect x="88" y="58" width="64" height="48" rx="8" fill="none" stroke="#818c99" stroke-width="4"/><circle cx="106" cy="74" r="5" fill="#818c99"/><path d="M92 99l17-16 12 11 13-14 14 19" fill="none" stroke="#818c99" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const NO_PREVIEW_SVG_DATA_URL = `data:image/svg+xml,${encodeURIComponent(NO_PREVIEW_SVG)}`;

const THUMBNAIL_SIZE_ORDER = ['p', 'q', 'o', 'm', 'r', 'x', 's', 'y', 'z', 'w'];
const FULL_SIZE_ORDER = ['w', 'z', 'y', 'x', 'r', 'q', 'p', 'o', 'm', 's'];

function collectOrderedUrls(
  photo: VkPhoto,
  preferredTypes: string[],
  sortRemainingByWidthDesc: boolean = false,
): string[] {
  if (!photo.sizes.length) {
    return [];
  }
  const seen = new Set<string>();
  const urls: string[] = [];

  for (const type of preferredTypes) {
    for (const s of photo.sizes) {
      if (s.type === type && s.url && !seen.has(s.url)) {
        seen.add(s.url);
        urls.push(s.url);
      }
    }
  }

  const remaining = sortRemainingByWidthDesc
    ? [...photo.sizes].sort((a, b) => b.width - a.width)
    : photo.sizes;

  for (const s of remaining) {
    if (s.url && !seen.has(s.url)) {
      seen.add(s.url);
      urls.push(s.url);
    }
  }

  return urls;
}

export function getThumbnailCandidateUrls(photo: VkPhoto): string[] {
  return collectOrderedUrls(photo, THUMBNAIL_SIZE_ORDER, false);
}

export function getFullCandidateUrls(photo: VkPhoto): string[] {
  return collectOrderedUrls(photo, FULL_SIZE_ORDER, true);
}

export function getPreferredSizeUrl(photo: VkPhoto, preferredTypes: string[]): string {
  return collectOrderedUrls(photo, preferredTypes, false)[0] ?? '';
}

export function getThumbnailUrl(photo: VkPhoto): string {
  return getThumbnailCandidateUrls(photo)[0] ?? '';
}

export function getSmallHashUrl(photo: VkPhoto): string | null {
  if (!photo.sizes.length) return null;
  for (const type of ['s', 'm', 'o', 'p']) {
    const found = photo.sizes.find((s) => s.type === type && s.url);
    if (found) return found.url;
  }
  return photo.sizes[0]?.url || null;
}

export function getFullImageUrl(photo: VkPhoto): string {
  return getFullCandidateUrls(photo)[0] ?? '';
}

export function getMaxResolution(photo: VkPhoto): { width: number; height: number } {
  let bestW = 0;
  let bestH = 0;
  let bestArea = 0;
  for (const s of photo.sizes) {
    const area = s.width * s.height;
    if (area >= bestArea) {
      bestArea = area;
      bestW = s.width;
      bestH = s.height;
    }
  }
  return { width: bestW, height: bestH };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatPhotoDate(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function formatPhotoDay(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

function formatIsoDay(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function countActiveFilters(filters: FilterCriteria, isDuplicatesView: boolean = false): number {
  let count = 0;
  if (filters.textQuery.trim().length > 0) count++;
  if (filters.dateFrom) count++;
  if (filters.dateTo) count++;
  if (filters.minLikes !== null && filters.minLikes > 0) count++;
  if (filters.minComments !== null && filters.minComments > 0) count++;
  if (isDuplicatesView && filters.duplicateAlbumId !== null) count++;
  return count;
}

export function hasActiveFilters(filters: FilterCriteria, isDuplicatesView: boolean = false): boolean {
  return countActiveFilters(filters, isDuplicatesView) > 0;
}

export function applyPhotoFilters(
  photos: VkPhoto[],
  filters: FilterCriteria,
  isDuplicatesView: boolean = false,
): VkPhoto[] {
  if (!hasActiveFilters(filters, isDuplicatesView)) {
    return photos;
  }

  const query = filters.textQuery.trim().toLowerCase();
  const { dateFrom, dateTo, minLikes, minComments, duplicateAlbumId } = filters;

  return photos.filter((photo) => {
    if (query && !photo.text.toLowerCase().includes(query)) {
      return false;
    }
    if (minLikes !== null && minLikes > 0 && photo.likes.count < minLikes) {
      return false;
    }
    if (minComments !== null && minComments > 0 && photo.comments.count < minComments) {
      return false;
    }
    if (dateFrom || dateTo) {
      const isoDay = formatIsoDay(photo.date);
      if (dateFrom && isoDay < dateFrom) return false;
      if (dateTo && isoDay > dateTo) return false;
    }
    if (isDuplicatesView && duplicateAlbumId !== null && photo.album_id !== duplicateAlbumId) {
      return false;
    }
    return true;
  });
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export function applyPhotoSorting(
  photos: VkPhoto[],
  sortRule: SortRule,
  reverseOrder: boolean,
  shuffleSeed: number = 1,
): VkPhoto[] {
  const copy = [...photos];

  switch (sortRule) {
    case 'byDate':
      copy.sort((a, b) => a.date - b.date);
      break;
    case 'byLikes':
      copy.sort((a, b) => b.likes.count - a.likes.count || b.date - a.date);
      break;
    case 'byCommentsCnt':
      copy.sort((a, b) => b.comments.count - a.comments.count || b.date - a.date);
      break;
    case 'byRandom': {
      const rand = seededRandom(shuffleSeed);
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const tmp = copy[i];
        copy[i] = copy[j]!;
        copy[j] = tmp!;
      }
      break;
    }
    case 'byOrder':
    default:
      copy.sort((a, b) => (a.originalIndex ?? 0) - (b.originalIndex ?? 0));
      break;
  }

  if (reverseOrder) {
    copy.reverse();
  }

  return copy;
}

export interface PhotoDayGroup {
  day: string;
  photos: VkPhoto[];
}

export function groupPhotosByDay(photos: VkPhoto[]): PhotoDayGroup[] {
  const groups: PhotoDayGroup[] = [];
  for (const photo of photos) {
    const day = formatPhotoDay(photo.date);
    const last = groups[groups.length - 1];
    if (last && last.day === day) {
      last.photos.push(photo);
    } else {
      groups.push({ day, photos: [photo] });
    }
  }
  return groups;
}

export function computePagesCount(
  totalCount: number,
  pageSize: number = APP_CONFIG.PHOTOS_PER_PAGE,
): number {
  if (totalCount <= 0) return 0;
  return Math.ceil(totalCount / pageSize);
}

export function slicePhotoPage(
  photos: VkPhoto[],
  pageIndex: number,
  pageSize: number = APP_CONFIG.PHOTOS_PER_PAGE,
): VkPhoto[] {
  const start = Math.max(0, pageIndex) * pageSize;
  return photos.slice(start, start + pageSize);
}
