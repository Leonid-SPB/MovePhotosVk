import { APP_CONFIG, SERVICE_ALBUM_IDS } from '../config/constants';
import { decodeHtmlEntities } from '../domain/text';
import type {
  MoveAllBatchResult,
  MoveBatchItemResult,
  ReorderBatchResult,
  VkAlbum,
  VkGroup,
  VkPhoto,
} from '../domain/types';
import { VkApiError } from './errors';
import type { RequestPriority } from './rateLimiter';
import {
  CreateAlbumResponseSchema,
  GroupsGetResponseSchema,
  PhotosGetAlbumsResponseSchema,
  PhotosGetAllResponseSchema,
  PhotosGetByIdResponseSchema,
  PhotosGetResponseSchema,
  validateMoveAllPhotosResponse,
  validateMovePhotoListResponse,
  validateReorderPhotoListResponse,
  validateWithSchema,
} from './validators';
import type { ReliableVkApiClient } from './vkClient';
import {
  buildMoveAllPhotosScript,
  buildMovePhotoListScript,
  buildReorderPhotoListScript,
} from './vkScripts';

export interface EndpointOptions {
  signal?: AbortSignal;
  priority?: RequestPriority;
}

export interface PaginatedPhotosOptions extends EndpointOptions {
  noExtended?: boolean;
  onProgress?: (fetchedDelta: number, totalCount: number) => void;
}

function normalizePhoto(photo: VkPhoto): VkPhoto {
  return {
    ...photo,
    text: decodeHtmlEntities(photo.text),
  };
}

export class VkApiEndpoints {
  private readonly client: ReliableVkApiClient;

  constructor(client: ReliableVkApiClient) {
    this.client = client;
  }

  /**
   * Fetches all communities where the user is admin, editor, or moderator.
   * Automatically paginates beyond 500 communities, filters deactivated groups,
   * decodes HTML entities safely, and sorts alphabetically.
   */
  async getUserGroups(userId: number, options: EndpointOptions = {}): Promise<VkGroup[]> {
    const pageSize = 500;
    let offset = 0;
    let totalCount = Infinity;
    const allGroups: VkGroup[] = [];

    while (offset < totalCount) {
      const resp = await this.client.call(
        'groups.get',
        {
          user_id: userId,
          offset,
          count: pageSize,
          extended: 1,
          filter: 'moder',
        },
        {
          validator: (raw) => validateWithSchema(GroupsGetResponseSchema, raw),
          priority: options.priority ?? 'high',
          signal: options.signal,
        },
      );

      totalCount = resp.count;
      if (resp.items.length === 0) break;

      for (const group of resp.items) {
        if (group.deactivated) continue;
        allGroups.push({
          ...group,
          name: decodeHtmlEntities(group.name),
        });
      }
      offset += resp.items.length;
    }

    return allGroups.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
    );
  }

  /**
   * Fetches user or community albums including system albums (`need_system: 1`).
   * For communities (`ownerId < 0`), VK API omits the Wall album (-7) unless
   * `album_ids: -7` is explicitly included alongside `need_system: 1`.
   */
  async getAlbums(ownerId: number, options: EndpointOptions = {}): Promise<VkAlbum[]> {
    const params: Record<string, string | number> = {
      owner_id: ownerId,
      need_system: 1,
    };
    if (ownerId < 0) {
      params.album_ids = SERVICE_ALBUM_IDS.WALL;
    }

    const resp = await this.client.call('photos.getAlbums', params, {
      validator: (raw) => validateWithSchema(PhotosGetAlbumsResponseSchema, raw),
      priority: options.priority ?? 'high',
      signal: options.signal,
    });

    return resp.items
      .map((album) => ({
        ...album,
        title: decodeHtmlEntities(album.title),
        description: decodeHtmlEntities(album.description),
      }))
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  }

  async getAlbumPhotoCount(
    ownerId: number,
    albumId: number | string,
    options: EndpointOptions = {},
  ): Promise<number> {
    try {
      const resp = await this.client.call(
        'photos.get',
        {
          owner_id: ownerId,
          album_id: albumId,
          offset: 0,
          count: 0,
        },
        {
          validator: (raw) => validateWithSchema(PhotosGetResponseSchema, raw),
          priority: options.priority ?? 'high',
          signal: options.signal,
        },
      );
      return resp.count;
    } catch (err) {
      if (err instanceof VkApiError && err.kind === 'access_denied') {
        return 0;
      }
      throw err;
    }
  }

  async getAlbumPhotosRange(
    ownerId: number,
    albumId: number | string,
    offset: number,
    maxCount: number,
    rev: boolean,
    options: PaginatedPhotosOptions = {},
  ): Promise<{ count: number; items: VkPhoto[] }> {
    const photos: VkPhoto[] = [];
    let currentOffset = offset;
    let remaining = maxCount;
    let totalCount = 0;

    while (remaining > 0) {
      const chunkCount = Math.min(remaining, APP_CONFIG.GET_PHOTOS_CHUNK_SIZE);
      let resp: { count: number; items: VkPhoto[] };

      try {
        resp = await this.client.call(
          'photos.get',
          {
            owner_id: ownerId,
            album_id: albumId,
            offset: currentOffset,
            count: chunkCount,
            rev: rev ? 1 : 0,
            extended: options.noExtended ? 0 : 1,
            photo_sizes: 1,
          },
          {
            validator: (raw) => validateWithSchema(PhotosGetResponseSchema, raw),
            priority: options.priority ?? 'high',
            signal: options.signal,
          },
        );
      } catch (err) {
        if (err instanceof VkApiError && err.kind === 'access_denied') {
          return { count: 0, items: [] };
        }
        throw err;
      }

      totalCount = resp.count;
      const normalized = resp.items.map(normalizePhoto);
      photos.push(...normalized);
      options.onProgress?.(normalized.length, totalCount);

      currentOffset += normalized.length;
      remaining -= normalized.length;

      if (normalized.length === 0 || currentOffset >= totalCount) {
        break;
      }
    }

    return { count: totalCount, items: photos };
  }

  async getAllPhotosRange(
    ownerId: number,
    offset: number,
    maxCount: number,
    options: PaginatedPhotosOptions = {},
  ): Promise<{ count: number; items: VkPhoto[] }> {
    const photos: VkPhoto[] = [];
    let currentOffset = offset;
    let remaining = maxCount;
    let totalCount = 0;

    while (remaining > 0) {
      const chunkCount = Math.min(remaining, APP_CONFIG.GET_PHOTOS_CHUNK_SIZE);
      const resp = await this.client.call(
        'photos.getAll',
        {
          owner_id: ownerId,
          offset: currentOffset,
          count: chunkCount,
          extended: options.noExtended ? 0 : 1,
          photo_sizes: 1,
          no_service_albums: 1,
        },
        {
          validator: (raw) => validateWithSchema(PhotosGetAllResponseSchema, raw),
          priority: options.priority ?? 'normal',
          signal: options.signal,
        },
      );

      totalCount = resp.count;
      const normalized = resp.items.map(normalizePhoto);
      photos.push(...normalized);
      options.onProgress?.(normalized.length, totalCount);

      currentOffset += normalized.length;
      remaining -= normalized.length;

      if (normalized.length === 0 || currentOffset >= totalCount) {
        break;
      }
    }

    return { count: totalCount, items: photos };
  }

  async getPhotosByIds(
    ownerId: number,
    photoIds: number[],
    options: PaginatedPhotosOptions = {},
  ): Promise<VkPhoto[]> {
    const results: VkPhoto[] = [];

    for (let i = 0; i < photoIds.length; i += APP_CONFIG.GET_PHOTOS_CHUNK_SIZE) {
      const chunkIds = photoIds.slice(i, i + APP_CONFIG.GET_PHOTOS_CHUNK_SIZE);
      const photosParam = chunkIds.map((id) => `${ownerId}_${id}`).join(',');

      let resp: VkPhoto[];
      try {
        resp = await this.client.call(
          'photos.getById',
          {
            photos: photosParam,
            extended: options.noExtended ? 0 : 1,
            photo_sizes: 1,
          },
          {
            validator: (raw) => validateWithSchema(PhotosGetByIdResponseSchema, raw),
            priority: options.priority ?? 'normal',
            signal: options.signal,
          },
        );
      } catch (err) {
        if (err instanceof VkApiError && err.kind === 'access_denied') {
          resp = [];
        } else {
          throw err;
        }
      }

      const normalized = resp.map(normalizePhoto);
      results.push(...normalized);
      options.onProgress?.(normalized.length, photoIds.length);
    }

    return results;
  }

  /**
   * Creates a new private album with an idempotent timeout guard:
   * if the creation request times out, checks existing albums first to avoid
   * creating a duplicate album if VK already processed the first request.
   */
  async createAlbum(
    ownerId: number,
    title: string,
    description: string,
    options: EndpointOptions = {},
  ): Promise<VkAlbum> {
    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    const params: Record<string, string | number> = {
      title: trimmedTitle,
      description: trimmedDescription,
      privacy_view: 'only_me',
      upload_by_admins_only: 1,
      comments_disabled: 1,
    };
    if (ownerId < 0) {
      params.group_id = -ownerId;
    }

    const executeCreate = () =>
      this.client.call('photos.createAlbum', params, {
        validator: (raw) => validateWithSchema(CreateAlbumResponseSchema, raw),
        priority: options.priority ?? 'high',
        signal: options.signal,
        maxRetries: 0,
      });

    try {
      const album = await executeCreate();
      return {
        ...album,
        title: decodeHtmlEntities(album.title),
        description: decodeHtmlEntities(album.description),
      };
    } catch (err) {
      if (err instanceof VkApiError && err.kind === 'transient') {
        // Verify whether the album was already created on VK before retrying
        const existing = await this.getAlbums(ownerId, {
          signal: options.signal,
          priority: 'high',
        });
        const match = existing.find(
          (a) => a.id > 0 && a.title === trimmedTitle && a.size === 0,
        );
        if (match) {
          return match;
        }
        const retryAlbum = await executeCreate();
        return {
          ...retryAlbum,
          title: decodeHtmlEntities(retryAlbum.title),
          description: decodeHtmlEntities(retryAlbum.description),
        };
      }
      throw err;
    }
  }

  async movePhotoList(
    ownerId: number,
    targetAlbumId: number,
    photoIds: number[],
    options: EndpointOptions = {},
  ): Promise<MoveBatchItemResult[]> {
    const code = buildMovePhotoListScript(ownerId, targetAlbumId, photoIds);
    return this.client.call(
      'execute',
      { code },
      {
        validator: (raw) => validateMovePhotoListResponse(raw, photoIds),
        priority: options.priority ?? 'normal',
        signal: options.signal,
      },
    );
  }

  async moveAllPhotosBatch(
    ownerId: number,
    srcAlbumId: number,
    targetAlbumId: number,
    skipCnt: number,
    options: EndpointOptions = {},
  ): Promise<MoveAllBatchResult> {
    const code = buildMoveAllPhotosScript(ownerId, srcAlbumId, targetAlbumId, skipCnt);
    return this.client.call(
      'execute',
      { code },
      {
        validator: validateMoveAllPhotosResponse,
        priority: options.priority ?? 'normal',
        signal: options.signal,
      },
    );
  }

  async reorderPhotoList(
    ownerId: number,
    afterPhotoId: number,
    photoIds: number[],
    options: EndpointOptions = {},
  ): Promise<ReorderBatchResult> {
    const code = buildReorderPhotoListScript(ownerId, afterPhotoId, photoIds);
    return this.client.call(
      'execute',
      { code },
      {
        validator: (raw) => validateReorderPhotoListResponse(raw, photoIds.length),
        priority: options.priority ?? 'normal',
        signal: options.signal,
      },
    );
  }
}
