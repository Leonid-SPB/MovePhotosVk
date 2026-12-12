import {
  APP_CONFIG,
  SERVICE_ALBUM_IDS,
  VIRTUAL_ALBUM_IDS,
} from '../config/constants';
import type { VkAlbum } from './types';

export type SourceAlbumSelection = number | typeof VIRTUAL_ALBUM_IDS.NONE | typeof VIRTUAL_ALBUM_IDS.DUPLICATES;
export type DestAlbumSelection = number | typeof VIRTUAL_ALBUM_IDS.NONE | typeof VIRTUAL_ALBUM_IDS.EXPORT;
export type PrimaryActionMode = 'none' | 'move' | 'reorder' | 'export';

const ALWAYS_IRREVERSIBLE_SERVICE_ALBUMS = new Set<number>([
  SERVICE_ALBUM_IDS.SAVED,
  SERVICE_ALBUM_IDS.PROFILE,
  SERVICE_ALBUM_IDS.TAGGED,
]);

/**
 * Returns true if VK API `photos.move` cannot move photos back into `albumId`
 * for the given owner:
 * - Always irreversible: Saved (-15), Profile (-6), Tagged (-9000)
 * - Community Wall (-7, ownerId < 0): irreversible (VK blocks target_album_id=-7 for communities)
 * - Personal Wall (-7, ownerId > 0) and regular albums (> 0): reversible
 */
export function isIrreversibleServiceAlbum(albumId: number, ownerId?: number): boolean {
  if (ALWAYS_IRREVERSIBLE_SERVICE_ALBUMS.has(albumId)) {
    return true;
  }
  if (albumId === SERVICE_ALBUM_IDS.WALL && ownerId !== undefined && ownerId < 0) {
    return true;
  }
  return false;
}

/**
 * Filters and orders albums for the Source ("Откуда") selector:
 * - Always hides Tagged photos (-9000)
 * - Hides Profile photos (-6) for personal profiles (allowed for communities)
 * - Places allowed service albums (< 0) before regular albums
 */
export function filterSourceAlbums(albums: VkAlbum[], ownerId: number): VkAlbum[] {
  const service: VkAlbum[] = [];
  const regular: VkAlbum[] = [];

  for (const album of albums) {
    if (album.id === SERVICE_ALBUM_IDS.TAGGED) continue;
    if (ownerId > 0 && album.id === SERVICE_ALBUM_IDS.PROFILE) continue;

    if (album.id < 0) {
      service.push(album);
    } else {
      regular.push(album);
    }
  }

  regular.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  return [...service, ...regular];
}

/**
 * Filters and orders albums for the Destination ("Куда") selector:
 * - Allows regular albums (> 0)
 * - Allows User Wall (-7) for personal profiles
 * - Excludes Saved (-15), Profile (-6), Tagged (-9000), and community service albums
 */
export function filterDestinationAlbums(albums: VkAlbum[], ownerId: number): VkAlbum[] {
  const service: VkAlbum[] = [];
  const regular: VkAlbum[] = [];

  for (const album of albums) {
    if (ownerId > 0 && album.id === SERVICE_ALBUM_IDS.WALL) {
      service.push(album);
    } else if (album.id > 0) {
      regular.push(album);
    }
  }

  regular.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  return [...service, ...regular];
}

export function getPrimaryActionMode(
  srcAlbum: SourceAlbumSelection,
  dstAlbum: DestAlbumSelection,
): PrimaryActionMode {
  if (dstAlbum === VIRTUAL_ALBUM_IDS.NONE) {
    return 'none';
  }
  if (dstAlbum === VIRTUAL_ALBUM_IDS.EXPORT) {
    return 'export';
  }
  if (typeof srcAlbum === 'number' && typeof dstAlbum === 'number' && srcAlbum === dstAlbum) {
    // VK API photos.reorderPhotos only supports regular albums (id > 0), not service albums like Wall (-7)
    return srcAlbum > 0 ? 'reorder' : 'none';
  }
  return 'move';
}

export function checkAlbumOverflow(
  toMoveCount: number,
  dstAlbumSize: number,
): { overflow: boolean; max: number; projected: number } {
  const projected = toMoveCount + dstAlbumSize;
  return {
    overflow: projected > APP_CONFIG.MAX_ALBUM_PHOTOS,
    max: APP_CONFIG.MAX_ALBUM_PHOTOS,
    projected,
  };
}

export function parseSourceSelection(raw: string): SourceAlbumSelection {
  if (raw === VIRTUAL_ALBUM_IDS.NONE) return VIRTUAL_ALBUM_IDS.NONE;
  if (raw === VIRTUAL_ALBUM_IDS.DUPLICATES) return VIRTUAL_ALBUM_IDS.DUPLICATES;
  const num = Number.parseInt(raw, 10);
  return Number.isSafeInteger(num) ? num : VIRTUAL_ALBUM_IDS.NONE;
}

export function parseDestSelection(raw: string): DestAlbumSelection {
  if (raw === VIRTUAL_ALBUM_IDS.NONE) return VIRTUAL_ALBUM_IDS.NONE;
  if (raw === VIRTUAL_ALBUM_IDS.EXPORT) return VIRTUAL_ALBUM_IDS.EXPORT;
  const num = Number.parseInt(raw, 10);
  return Number.isSafeInteger(num) ? num : VIRTUAL_ALBUM_IDS.NONE;
}
