import { SERVICE_ALBUM_IDS } from '../config/constants';
import type { AuthTokenResult, VkApiCallParams, VkBridgeAdapter, VkConfigUpdate } from './vkBridge';

const MOCK_STORAGE_PREFIX = 'mp4_mock_vk_storage:';

interface MockAlbum {
  id: number;
  owner_id: number;
  title: string;
  description: string;
  size: number;
}

interface MockGroup {
  id: number;
  name: string;
  screen_name: string;
}

interface MockPhoto {
  id: number;
  album_id: number;
  owner_id: number;
  date: number;
  text: string;
  sizes: Array<{ type: string; url: string; width: number; height: number }>;
  likes: { count: number };
  comments: { count: number };
  reposts: { count: number };
}

function makeSeedPhotos(ownerId: number, albumId: number, startId: number, count: number): MockPhoto[] {
  const baseDate = Math.floor(Date.UTC(2025, 0, 15, 12, 0, 0) / 1000);
  const items: MockPhoto[] = [];
  for (let i = 0; i < count; i++) {
    const id = startId + i;
    const hue = (id * 37) % 360;
    const svg = encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="hsl(${hue},55%,72%)"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#1c2333">Photo #${id}</text></svg>`,
    );
    const dataUrl = `data:image/svg+xml,${svg}`;
    items.push({
      id,
      album_id: albumId,
      owner_id: ownerId,
      date: baseDate + i * 86400,
      text: `Sample photo #${id}`,
      sizes: [
        { type: 's', url: dataUrl, width: 75, height: 56 },
        { type: 'm', url: dataUrl, width: 130, height: 97 },
        { type: 'p', url: dataUrl, width: 200, height: 150 },
        { type: 'x', url: dataUrl, width: 604, height: 453 },
        { type: 'y', url: dataUrl, width: 807, height: 605 },
      ],
      likes: { count: (i * 7) % 45 },
      comments: { count: i % 9 },
      reposts: { count: i % 4 },
    });
  }
  return items;
}

export function createMockVkBridge(userId: number): VkBridgeAdapter {
  const groups: MockGroup[] = [
    { id: 45558877, name: 'MovePhotos Support Community', screen_name: 'club45558877' },
    { id: 98765432, name: 'Photography Club &amp; Demo', screen_name: 'photo_club_demo' },
  ];

  const albumsByOwner = new Map<number, MockAlbum[]>([
    [
      userId,
      [
        { id: SERVICE_ALBUM_IDS.SAVED, owner_id: userId, title: 'Сохранённые фотографии', description: '', size: 12 },
        { id: SERVICE_ALBUM_IDS.WALL, owner_id: userId, title: 'Фотографии на стене', description: '', size: 8 },
        { id: 101, owner_id: userId, title: 'Travel 2025', description: 'Trips', size: 18 },
        { id: 102, owner_id: userId, title: 'Archive', description: '', size: 5 },
      ],
    ],
    [
      -45558877,
      [
        { id: SERVICE_ALBUM_IDS.WALL, owner_id: -45558877, title: 'Фотографии на стене', description: '', size: 6 },
        { id: 201, owner_id: -45558877, title: 'Screenshots', description: '', size: 10 },
      ],
    ],
    [
      -98765432,
      [
        { id: 301, owner_id: -98765432, title: 'Landscapes', description: '', size: 10 },
      ],
    ],
  ]);

  const photos: MockPhoto[] = [
    ...makeSeedPhotos(userId, SERVICE_ALBUM_IDS.SAVED, 1000, 12),
    ...makeSeedPhotos(userId, SERVICE_ALBUM_IDS.WALL, 1100, 8),
    ...makeSeedPhotos(userId, 101, 1200, 18),
    ...makeSeedPhotos(userId, 102, 1300, 5),
    ...makeSeedPhotos(-45558877, SERVICE_ALBUM_IDS.WALL, 2000, 6),
    ...makeSeedPhotos(-45558877, 201, 2100, 10),
    ...makeSeedPhotos(-98765432, 301, 3100, 10),
  ];

  let nextAlbumId = 500;
  const memoryStorage = new Map<string, string>();

  function syncAlbumSizes(ownerId: number): void {
    const ownerAlbums = albumsByOwner.get(ownerId);
    if (!ownerAlbums) return;
    for (const album of ownerAlbums) {
      album.size = photos.filter((p) => p.owner_id === ownerId && p.album_id === album.id).length;
    }
  }

  function readStorage(key: string): string {
    try {
      return localStorage.getItem(MOCK_STORAGE_PREFIX + key) ?? memoryStorage.get(key) ?? '';
    } catch {
      return memoryStorage.get(key) ?? '';
    }
  }

  function writeStorage(key: string, value: string): void {
    memoryStorage.set(key, value);
    try {
      localStorage.setItem(MOCK_STORAGE_PREFIX + key, value);
    } catch {
      // Ignore storage quota / disabled localStorage in tests
    }
  }

  function handleExecute(code: string): unknown {
    // 1. movePhotoList
    const moveListMatch = /^var oid=(-?\d+),tid=(-?\d+),phl=\[([\d,]+)\]/.exec(code);
    if (moveListMatch && code.includes('API.photos.move')) {
      const ownerId = Number(moveListMatch[1]);
      const targetId = Number(moveListMatch[2]);
      const ids = (moveListMatch[3] ?? '').split(',').map((s) => Number(s));
      const results = ids.map((id) => {
        const photo = photos.find((p) => p.owner_id === ownerId && p.id === id);
        if (!photo) {
          return { id, ok: 0, err: 100 };
        }
        photo.album_id = targetId;
        return { id, ok: 1, err: 0 };
      });
      syncAlbumSizes(ownerId);
      return results;
    }

    // 2. moveAllPhotos
    const moveAllMatch = /^var oid=(-?\d+),sid=(-?\d+),tid=(-?\d+),skp=(\d+);/.exec(code);
    if (moveAllMatch && code.includes('API.photos.get')) {
      const ownerId = Number(moveAllMatch[1]);
      const srcId = Number(moveAllMatch[2]);
      const targetId = Number(moveAllMatch[3]);
      const skip = Number(moveAllMatch[4]);
      const matching = photos
        .filter((p) => p.owner_id === ownerId && p.album_id === srcId)
        .slice(skip, skip + 24);
      const results: Array<{ id: number; ok: number }> = [];
      for (const p of matching) {
        p.album_id = targetId;
        results.push({ id: p.id, ok: 1 });
      }
      syncAlbumSizes(ownerId);
      return { ph_cnt: matching.length, results };
    }

    // 3. reorderPhotoList
    const reorderMatch = /^var oid=(-?\d+),pida=(\d+),phl=\[([\d,]+)\]/.exec(code);
    if (reorderMatch && code.includes('API.photos.reorderPhotos')) {
      const ownerId = Number(reorderMatch[1]);
      let afterId = Number(reorderMatch[2]);
      const ids = (reorderMatch[3] ?? '').split(',').map((s) => Number(s));
      for (const photoId of ids) {
        const movingIdx = photos.findIndex((p) => p.owner_id === ownerId && p.id === photoId);
        if (movingIdx === -1) {
          return { count: ids.indexOf(photoId), last_id: afterId, error_code: 100 };
        }
        const [moving] = photos.splice(movingIdx, 1);
        const afterIdx = photos.findIndex((p) => p.owner_id === ownerId && p.id === afterId);
        if (moving) {
          photos.splice(afterIdx + 1, 0, moving);
        }
        afterId = photoId;
      }
      return { count: ids.length, last_id: afterId };
    }

    throw new Error(`MockVkBridge: unsupported execute script: ${code.slice(0, 60)}`);
  }

  return {
    isMock: true,

    async init(): Promise<void> {
      return Promise.resolve();
    },

    async getAuthToken(_appId: number, scope: string): Promise<AuthTokenResult> {
      return {
        accessToken: 'mock_access_token_dev',
        scope,
      };
    },

    async callApiMethod(method: string, params: VkApiCallParams): Promise<unknown> {
      if (method === 'groups.get') {
        const offset = Number(params.offset ?? 0);
        const count = Number(params.count ?? 500);
        return { count: groups.length, items: groups.slice(offset, offset + count) };
      }

      if (method === 'photos.getAlbums') {
        const ownerId = Number(params.owner_id ?? userId);
        syncAlbumSizes(ownerId);
        const requestedIds = String(params.album_ids ?? '')
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n));
        const includeCommunityWall = requestedIds.includes(SERVICE_ALBUM_IDS.WALL);
        const list = (albumsByOwner.get(ownerId) ?? []).filter(
          (a) => !(ownerId < 0 && a.id === SERVICE_ALBUM_IDS.WALL && !includeCommunityWall),
        );
        return { count: list.length, items: list.map((a) => ({ ...a })) };
      }

      if (method === 'photos.get') {
        const ownerId = Number(params.owner_id ?? userId);
        const rawAlbum = params.album_id;
        const albumId =
          rawAlbum === 'saved'
            ? SERVICE_ALBUM_IDS.SAVED
            : rawAlbum === 'wall'
              ? SERVICE_ALBUM_IDS.WALL
              : rawAlbum === 'profile'
                ? SERVICE_ALBUM_IDS.PROFILE
                : Number(rawAlbum);
        const offset = Number(params.offset ?? 0);
        const count = Number(params.count ?? 200);
        const rev = Number(params.rev ?? 0) === 1;

        let filtered = photos.filter((p) => p.owner_id === ownerId && p.album_id === albumId);
        if (rev) {
          filtered = [...filtered].reverse();
        }
        return {
          count: filtered.length,
          items: count === 0 ? [] : filtered.slice(offset, offset + count).map((p) => ({ ...p })),
        };
      }

      if (method === 'photos.getAll') {
        const ownerId = Number(params.owner_id ?? userId);
        const offset = Number(params.offset ?? 0);
        const count = Number(params.count ?? 200);
        const noService = Number(params.no_service_albums ?? 0) === 1;
        const filtered = photos.filter(
          (p) => p.owner_id === ownerId && (!noService || p.album_id > 0),
        );
        return {
          count: filtered.length,
          items: count === 0 ? [] : filtered.slice(offset, offset + count).map((p) => ({ ...p })),
        };
      }

      if (method === 'photos.getById') {
        const rawIds = String(params.photos ?? '')
          .split(',')
          .filter(Boolean);
        const found: MockPhoto[] = [];
        for (const pair of rawIds) {
          const [oidStr, pidStr] = pair.split('_');
          const oid = Number(oidStr);
          const pid = Number(pidStr);
          const match = photos.find((p) => p.owner_id === oid && p.id === pid);
          if (match) {
            found.push({ ...match });
          }
        }
        return found;
      }

      if (method === 'photos.createAlbum') {
        const groupId = params.group_id ? Number(params.group_id) : 0;
        const ownerId = groupId > 0 ? -groupId : userId;
        const album: MockAlbum = {
          id: ++nextAlbumId,
          owner_id: ownerId,
          title: String(params.title ?? 'New Album'),
          description: String(params.description ?? ''),
          size: 0,
        };
        const existing = albumsByOwner.get(ownerId) ?? [];
        albumsByOwner.set(ownerId, [...existing, album]);
        return { ...album };
      }

      if (method === 'execute') {
        return handleExecute(String(params.code ?? ''));
      }

      throw new Error(`MockVkBridge: unimplemented method "${method}"`);
    },

    async storageGet(keys: string[]): Promise<Record<string, string>> {
      const result: Record<string, string> = {};
      for (const key of keys) {
        result[key] = readStorage(key);
      }
      return result;
    },

    async storageSet(key: string, value: string): Promise<void> {
      writeStorage(key, value);
    },

    async getConfig(): Promise<VkConfigUpdate | null> {
      return null;
    },

    subscribeConfig(listener: (cfg: VkConfigUpdate) => void): () => void {
      const prefersDark =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      listener({
        appearance: prefersDark ? 'dark' : 'light',
        viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1024,
        viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 768,
      });
      return () => undefined;
    },

    async supports(): Promise<boolean> {
      return true;
    },

    async resizeWindow(): Promise<void> {
      return Promise.resolve();
    },

    async addToFavorites(): Promise<boolean> {
      return true;
    },

    async recommend(): Promise<boolean> {
      return true;
    },

    async share(): Promise<boolean> {
      return true;
    },

    openLink(url: string): void {
      window.open(url, '_blank', 'noopener,noreferrer');
    },
  };
}
