import type { SourceAlbumSelection } from '../domain/albums';
import type { VkAlbum } from '../domain/types';

export const RECENT_DESTINATIONS_STORAGE_KEY = 'movephotos_vk_recent_dst_v1';
const MAX_RECENT_PER_OWNER = 5;

const memoryFallback = new Map<number, number[]>();

function readAllFromStorage(): Record<string, number[]> {
  try {
    const raw = localStorage.getItem(RECENT_DESTINATIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, number[]> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(val)) continue;
      const cleaned = val
        .filter((id): id is number => typeof id === 'number' && Number.isSafeInteger(id))
        .slice(0, MAX_RECENT_PER_OWNER);
      if (cleaned.length > 0) {
        result[key] = cleaned;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeAllToStorage(data: Record<string, number[]>): void {
  try {
    localStorage.setItem(RECENT_DESTINATIONS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore restricted/quota localStorage errors; memory fallback remains active
  }
}

export function readRecentDestinations(ownerId: number): number[] {
  const fromStorage = readAllFromStorage()[String(ownerId)];
  if (fromStorage && fromStorage.length > 0) {
    memoryFallback.set(ownerId, fromStorage);
    return fromStorage;
  }
  return memoryFallback.get(ownerId) ?? [];
}

export function recordRecentDestination(ownerId: number, albumId: number): number[] {
  if (!Number.isSafeInteger(albumId)) {
    return readRecentDestinations(ownerId);
  }
  const all = readAllFromStorage();
  const prev = all[String(ownerId)] ?? memoryFallback.get(ownerId) ?? [];
  const next = [albumId, ...prev.filter((id) => id !== albumId)].slice(0, MAX_RECENT_PER_OWNER);
  memoryFallback.set(ownerId, next);
  all[String(ownerId)] = next;
  writeAllToStorage(all);
  return next;
}

export function resetRecentDestinationsMemory(): void {
  memoryFallback.clear();
}

export function resolveRecentDestinationAlbums(
  recentIds: readonly number[],
  dstAlbums: readonly VkAlbum[],
  srcAlbum: SourceAlbumSelection,
): VkAlbum[] {
  if (recentIds.length === 0 || dstAlbums.length === 0) {
    return [];
  }
  const byId = new Map<number, VkAlbum>();
  for (const album of dstAlbums) {
    byId.set(album.id, album);
  }
  const resolved: VkAlbum[] = [];
  for (const id of recentIds) {
    if (typeof srcAlbum === 'number' && id === srcAlbum) {
      continue;
    }
    const album = byId.get(id);
    if (album) {
      resolved.push(album);
    }
  }
  return resolved;
}
